// pack generate --local: the instructions fetched from the API, a fake agent (a shell script) in place of Claude
// Code, a tiny repository whose test runner writes JUnit; the pack is checked here (V1, V2, V4, the leak judge) and a
// failing task goes back to the agent with the reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { Store } from "./config.js";
import { parseLeaks, readPlan, renderPrompt } from "./generate-local.js";
import { checkPackFolder } from "./pack-check.js";
import { FakeApi, runCli, tempDir } from "./test/fake-api.js";

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();
const TEST = "sh run-tests.sh /logs/verifier/junit.xml";

const INSTRUCTIONS = {
  version: "7", sha256: "a".repeat(64), status: "current", formatVersion: 1, retired: [],
  prompts: {
    plan: { text: "PLAN {{skillName}} {{skillDir}} {{head}} {{install}} {{test}} {{target}} {{packDir}}", sha256: "1".repeat(64), vars: ["skillName", "skillDir", "head", "install", "test", "target", "packDir"] },
    task: { text: "TASK {{skillName}} {{skillDir}} {{rules}} {{task}} {{head}} {{install}} {{test}} {{packDir}} {{taskId}}\n{{feedback}}", sha256: "2".repeat(64), vars: ["skillName", "skillDir", "rules", "task", "head", "install", "test", "packDir", "taskId", "feedback"] },
    leakJudge: { text: "JUDGE {{skillDir}}\n<instruction>{{instruction}}</instruction>", sha256: "3".repeat(64), vars: ["skillDir", "instruction"] },
  },
};

/**
 * A repo whose `add` is wrong (a skill in .claude/skills/shell-math: rule R1, add says NaN for a word), and task
 * templates the fake agent copies: add-fix (good), word-fix (good), and word-fix's first attempt, whose tests have no
 * rule test (check V4 fails), and leaky-fix, whose instruction gives the rule away (the judge says so every time).
 */
function fixture() {
  const repo = tempDir();
  git(repo, "init", "-q", "-b", "main");
  writeFileSync(join(repo, "AGENTS.md"), "Run the tests with sh run-tests.sh <junit.xml>\n");
  mkdirSync(join(repo, "src"));
  mkdirSync(join(repo, "test"));
  mkdirSync(join(repo, ".claude", "skills", "shell-math"), { recursive: true });
  writeFileSync(join(repo, ".claude", "skills", "shell-math", "SKILL.md"), "---\nname: shell-math\ndescription: Shell math rules\n---\nadd says NaN for a word.\n");
  writeFileSync(join(repo, "src", "lib.sh"), "add() { echo 0; }\nmul() { echo $(($1 * $2)); }\n");
  writeFileSync(join(repo, "run-tests.sh"), [
    "out=$1; shift", "files=\"$*\"; [ -n \"$files\" ] || files=$(ls test/*.sh)", "fail=0; cases=''",
    "for f in $files; do n=$(basename \"$f\" .sh); if sh \"$f\" >/dev/null 2>&1; then cases=\"$cases<testcase classname=\\\"t\\\" name=\\\"$n\\\"/>\"; else fail=1; cases=\"$cases<testcase classname=\\\"t\\\" name=\\\"$n\\\"><failure/></testcase>\"; fi; done",
    "mkdir -p \"$(dirname \"$out\")\"; echo \"<testsuite>$cases</testsuite>\" > \"$out\"; exit $fail", ""].join("\n"));
  writeFileSync(join(repo, "test", "mul_test.sh"), ". ./src/lib.sh\n[ \"$(mul 2 3)\" = 6 ]\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "start");
  const base = git(repo, "rev-parse", "HEAD");
  const diff = (lib: string) => {
    writeFileSync(join(repo, "src", "lib.sh"), lib);
    const p = execFileSync("git", ["diff"], { cwd: repo, encoding: "utf8" });
    git(repo, "checkout", "--", "src/lib.sh");
    return p;
  };
  const mul = "mul() { echo $(($1 * $2)); }\n";
  const patch = diff(`add() { case "$1$2" in *[!0-9]*) echo NaN;; *) echo $(($1 + $2));; esac; }\n${mul}`);
  const broken = diff(`add() { echo $(($1 + $2)); }\n${mul}`);
  const templates = tempDir();
  const task = (dir: string, id: string, tests: Record<string, string>, instruction = "Make add add two numbers and return the sum for every caller of the library.\n") => {
    const t = join(templates, dir);
    mkdirSync(join(t, "tests", "test"), { recursive: true });
    mkdirSync(join(t, "rule-broken"));
    writeFileSync(join(t, "task.yaml"), `id: ${id}\ntitle: ${id}\ndifficulty: easy\nsource: generated\nbaseCommit: ${base}\ntestArgs: [${Object.keys(tests).map((f) => `test/${f}`).join(", ")}]\nrules: [{ id: R1, text: add says NaN for a word }]\n`);
    writeFileSync(join(t, "instruction.md"), instruction);
    writeFileSync(join(t, "solution.patch"), patch);
    writeFileSync(join(t, "rule-broken", "R1.patch"), broken);
    for (const [f, body] of Object.entries(tests)) writeFileSync(join(t, "tests", "test", f), body);
  };
  const good = { "Task_add_test.sh": ". ./src/lib.sh\n[ \"$(add 2 3)\" = 5 ]\n", "Convention_R1_word_test.sh": ". ./src/lib.sh\n[ \"$(add x 3)\" = NaN ]\n" };
  task("add-fix", "add-fix", good);
  task("word-fix", "word-fix", good);
  task("word-fix.first", "word-fix", { "Task_add2_test.sh": ". ./src/lib.sh\n[ \"$(add 1 1)\" = 2 ]\n" });
  task("leaky-fix", "leaky-fix", good, "Make add add, and answer NaN when an argument is a word.\n");
  // the fake agent: plan, task (the first attempt of a task with a .first template, else its template), judge
  const agent = join(templates, "agent.sh");
  writeFileSync(agent, [
    "prompt=$(cat)",
    "case \"$ORCANAUT_GEN_STEP\" in",
    `plan) printf 'rules:\\n  - id: R1\\n    text: add says NaN for a word\\n    testable: "yes"\\n  - id: R2\\n    text: be kind\\n    testable: "no"\\n' > "$ORCANAUT_PACK_DIR/rules.yaml"`,
    `  printf 'tasks:\\n  - { id: add-fix, rules: [R1] }\\n  - { id: word-fix, rules: [R1] }\\n  - { id: leaky-fix, rules: [R1] }\\n  - { id: extra, rules: [R1] }\\n' > "$ORCANAUT_PACK_DIR/plan.yaml"`,
    `  echo "$prompt" > "$ORCANAUT_PACK_DIR/../plan-prompt-$$.txt" 2>/dev/null; touch src/agent-was-here ;;`,
    `task) src="${templates}/$ORCANAUT_GEN_TASK"`,
    `  if [ -d "$src.first" ] && ! echo "$prompt" | grep -q "previous attempt failed"; then src="$src.first"; fi`,
    `  mkdir -p "$ORCANAUT_PACK_DIR/$ORCANAUT_GEN_TASK" && cp -R "$src/." "$ORCANAUT_PACK_DIR/$ORCANAUT_GEN_TASK/"`,
    `  echo "$prompt" | grep -q "previous attempt failed" && echo retried >> "${templates}/retries-$ORCANAUT_GEN_TASK"; echo edit > src/lib.sh ;;`,
    `leakJudge) if echo "$prompt" | grep -q NaN; then echo '{"leaks": [{"rule": "NaN for a word", "quote": "answer NaN"}]}'; else echo 'Done. {"leaks": []}'; fi ;;`,
    "esac", ""].join("\n"));
  return { repo, base, templates, agent };
}

function signedIn(url: string) {
  const dir = tempDir();
  const s = new Store(dir);
  s.saveCredentials({ token: "orc_u_secret", apiUrl: url });
  s.saveSettings({ org: "acme" });
  return dir;
}

test("pack generate --local: plans, writes, checks; a failing task goes back with the reason; one that keeps failing is left out", async () => {
  const api = await new FakeApi().on("GET /v1/generation-instructions", { status: 200, json: INSTRUCTIONS }).start();
  try {
    const { repo, base, templates, agent } = fixture();
    const out = join(tempDir(), "pack");
    const r = await runCli(["pack", "generate", "--local", "--skill", "shell-math", "--repo", repo, "--test-command", TEST, "--target", "3", "--out", out,
      "--agent-command", `bash ${agent}`, "--rounds", "1"], { api, configDir: signedIn(api.url), deps: { gitRepo: () => "acme/math" } });
    // leaky-fix gives the rule away every time: left out after 2 rounds, so exit 1
    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out, /Generation instructions v7 \(SHA-256 aaaaaaaaaaaa\)/);
    assert.match(r.out, /2 rule\(s\), 1 testable; 3 task\(s\) planned/);
    assert.match(r.out, /word-fix.*rule R1: no test case of the rule ran/);
    assert.match(r.out, /left out leaky-fix: the instruction gives a rule away: NaN for a word \("answer NaN"\)/);
    assert.match(r.out, /Pack of shell-math written to .*: 2 tasks at /);
    // word-fix went back once, with the reason in the prompt; extra was beyond --target
    assert.equal(readFileSync(join(templates, "retries-word-fix"), "utf8"), "retried\n");
    assert.deepEqual(readdirSync(out).sort(), ["add-fix", "pack.yaml", "word-fix"]);
    const m = parse(readFileSync(join(out, "pack.yaml"), "utf8")) as Record<string, unknown>;
    assert.deepEqual({ ...m, generatedAt: undefined }, {
      formatVersion: 1, skill: "shell-math", repo: "acme/math", commit: base, name: "shell-math", source: "targeted", generatedAt: undefined, target: 3,
      generator: { instructions: "7", sha256: "a".repeat(64), where: "local", agent: "custom", cli: "1.2.3" },
      rules: [{ id: "R1", text: "add says NaN for a word", testable: "yes" }, { id: "R2", text: "be kind", testable: "no" }],
    });
    // the written pack passes the format; the user's checkout is untouched (the agent worked in a temporary worktree)
    assert.deepEqual(checkPackFolder(out, { skill: "shell-math" }).errors, []);
    assert.equal(git(repo, "status", "--porcelain"), "");
    assert.equal(git(repo, "worktree", "list").split("\n").length, 1);
    assert.ok(!existsSync(join(repo, "src", "agent-was-here")));
    assert.equal(api.find("GET /v1/generation-instructions").length, 1);
  } finally { await api.stop(); }
});

test("pack generate --local needs no credits and no cloud pack: only the instructions are fetched; flags without --local are refused", async () => {
  const api = await new FakeApi().start();
  try {
    const r = await runCli(["pack", "generate", "--skill", "x", "--target", "3"], { api, configDir: signedIn(api.url) });
    assert.equal(r.code, 3);
    assert.match(r.err, /--target is for a pack generated on this machine: add --local/);
    assert.equal(api.requests.length, 0);
  } finally { await api.stop(); }
});

test("the prompts: every placeholder filled; one this CLI does not know is an error that says to update", () => {
  assert.equal(renderPrompt({ text: "a {{x}} b", vars: ["x"] }, { x: "1" }), "a 1 b");
  assert.throws(() => renderPrompt({ text: "{{y}}", vars: ["y"] }, {}), /update orcanaut/);
  assert.deepEqual(parseLeaks('ok\n{"leaks": []}\n'), []);
  assert.equal(parseLeaks("no json"), null);
  const d = tempDir();
  writeFileSync(join(d, "rules.yaml"), "rules: [{ id: R1 }]\n");
  writeFileSync(join(d, "plan.yaml"), "tasks: [{ id: a, rules: [R1] }, { id: b, rules: [R9] }, { id: 'bad id', rules: [R1] }]\n");
  const p = readPlan(d, 5);
  assert.deepEqual(p.tasks.map((t) => t.id), ["a"]);
  assert.equal(p.problems.length, 2);
});
