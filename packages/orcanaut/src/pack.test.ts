// tasks spec, validate (with a tiny fixture repository: one good task, one whose tests already pass), push.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, chmodSync, existsSync, readdirSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import { gunzipSync } from "node:zlib";
import { Store } from "./config.js";
import { checkPackFiles, checkPluginPackFiles, yamlLimits, PACK_SCHEMA } from "./pack-format.js";
import { passed, repoUsesMtp, ruleBrokenProblem } from "./pack-check.js";
import { insideFolder } from "./pack-instructions.js";
import { FakeApi, runCli, tempDir } from "./test/fake-api.js";

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();

/**
 * A repo whose `add` is wrong, its test runner (every test/*.sh, or the ones given, one JUnit case per file, written to
 * the path in its first argument), and a pack: add-fix (valid: rule R1, NaN for a word, has its check; the rule-broken
 * answer only adds, the alternative adds in the other order), already-ok (its check passes without the change).
 */
function fixture() {
  const repo = tempDir();
  git(repo, "init", "-q", "-b", "main");
  writeFileSync(join(repo, "AGENTS.md"), "Run the tests with sh run-tests.sh <junit.xml>\n");
  mkdirSync(join(repo, "src"));
  mkdirSync(join(repo, "test"));
  writeFileSync(join(repo, "src", "lib.sh"), "add() { echo 0; }\nmul() { echo $(($1 * $2)); }\n");
  writeFileSync(join(repo, "run-tests.sh"), [
    "out=$1; shift", "files=\"$*\"; [ -n \"$files\" ] || files=$(ls test/*.sh)", "fail=0; cases=''",
    "for f in $files; do n=$(basename \"$f\" .sh); if sh \"$f\" >/dev/null 2>&1; then cases=\"$cases<testcase classname=\\\"t\\\" name=\\\"$n\\\"/>\"; else fail=1; cases=\"$cases<testcase classname=\\\"t\\\" name=\\\"$n\\\"><failure/></testcase>\"; fi; done",
    "mkdir -p \"$(dirname \"$out\")\"; echo \"<testsuite>$cases</testsuite>\" > \"$out\"; exit $fail", ""].join("\n"));
  writeFileSync(join(repo, "test", "mul_test.sh"), ". ./src/lib.sh\n[ \"$(mul 2 3)\" = 6 ]\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "start");
  const base = git(repo, "rev-parse", "HEAD");
  // a patch made with git diff at the starting commit, then the repo is back where it was
  const diff = (lib: string) => {
    writeFileSync(join(repo, "src", "lib.sh"), lib);
    const p = execFileSync("git", ["diff"], { cwd: repo, encoding: "utf8" });
    git(repo, "checkout", "--", "src/lib.sh");
    return p;
  };
  const mul = "mul() { echo $(($1 * $2)); }\n";
  const patch = diff(`add() { case "$1$2" in *[!0-9]*) echo NaN;; *) echo $(($1 + $2));; esac; }\n${mul}`);
  const broken = diff(`add() { echo $(($1 + $2)); }\n${mul}`);

  const pack = tempDir();
  writeFileSync(join(pack, "tasks.yaml"), `formatVersion: 1\nskill: shell-math\nrepo: acme/math\ncommit: ${base}\nsource: authored\n`);
  const task = (id: string, tests: Record<string, string>) => {
    mkdirSync(join(pack, id, "tests", "test"), { recursive: true });
    mkdirSync(join(pack, id, "rule-broken"));
    writeFileSync(join(pack, id, "task.yaml"), `id: ${id}\ntitle: ${id}\ndifficulty: easy\nbaseCommit: ${base}\ntestArgs: [${Object.keys(tests).map((f) => `test/${f}`).join(", ")}]\nrules: [{ id: R1, text: add says NaN for a word }]\n`);
    writeFileSync(join(pack, id, "instruction.md"), "# Add two numbers\n\nMake add add.\n");
    writeFileSync(join(pack, id, "solution.patch"), patch);
    writeFileSync(join(pack, id, "rule-broken", "R1.patch"), broken);
    mkdirSync(join(pack, id, "alternatives"));
    writeFileSync(join(pack, id, "alternatives", "other.patch"), patch.replace("$1 + $2", "$2 + $1"));
    for (const [f, body] of Object.entries(tests)) writeFileSync(join(pack, id, "tests", "test", f), body);
  };
  task("add-fix", { "Convention_R1_word_test.sh": ". ./src/lib.sh\n[ \"$(add x 3)\" = NaN ]\n" });
  task("already-ok", { "Convention_R1_mul_test.sh": ". ./src/lib.sh\n[ \"$(mul 2 2)\" = 4 ]\n" });
  return { repo, pack, base, patch };
}

const TEST = "sh run-tests.sh /logs/verifier/junit.xml";

function signedIn(url: string) {
  const dir = tempDir();
  const s = new Store(dir);
  s.saveCredentials({ token: "orc_u_secret", apiUrl: url });
  s.saveSettings({ org: "acme" });
  return dir;
}

test("tasks spec prints the layout and the schema; --json the schema alone, the same as the format the CLI checks with", async () => {
  const api = await new FakeApi().start();
  try {
    const r = await runCli(["tasks", "spec"], { api });
    assert.equal(r.code, 0);
    assert.match(r.out, /tasks\.yaml +manifest: formatVersion 1, skill, repo/);
    assert.match(r.out, /solution\.patch/);
    assert.match(r.out, /alternatives\/<id>\.patch[\s\S]*review\.json/);
    const j = await runCli(["tasks", "spec", "--json"], { api });
    assert.deepEqual(JSON.parse(j.out), JSON.parse(JSON.stringify(PACK_SCHEMA)));
    assert.equal(api.requests.length, 0);
    // the docs site publishes the same schema
    const published = join(import.meta.dirname, "../../../site/public/schemas/tasks-v1.json");
    assert.deepEqual(JSON.parse(readFileSync(published, "utf8")), JSON.parse(j.out));
  } finally { await api.stop(); }
});

test("tasks validate: the format first, every problem by file (exit 3)", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack } = fixture();
    writeFileSync(join(pack, "add-fix", "task.yaml"), "id: other\nbaseCommit: nope\n");
    const r = await runCli(["tasks", "validate", pack, "--no-run"], { api });
    assert.equal(r.code, 3);
    assert.match(r.out, /add-fix\/task\.yaml: baseCommit: "nope" does not match/);
    assert.match(r.out, /add-fix\/task\.yaml: id is other, but the folder is add-fix/);
    assert.equal(checkPackFiles(new Map([["tasks.yaml", "formatVersion: 1\n"]])).errors.some((e) => /skill: required/.test(e)), true);
  } finally { await api.stop(); }
});

test("tasks validate and push: instruction.md is a title, a description and optional criteria; a broken one is refused, one from before the form only warned about", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack } = fixture();
    const text = (id: string, t: string) => writeFileSync(join(pack, id, "instruction.md"), t);
    const validate = (...more: string[]) => runCli(["tasks", "validate", pack, "--no-run", "--no-rules-check", ...more], { api });
    for (const id of ["add-fix", "already-ok"]) text(id, "Make add add.\n");
    const old = await validate();
    assert.equal(old.code, 0, old.err);
    assert.match(old.err, /warning: add-fix\/instruction\.md, already-ok\/instruction\.md: has no title and is shown whole as the description/);
    assert.deepEqual((JSON.parse((await validate("--json", "--task", "add-fix")).out) as { warnings: string[] }).warnings.map((w) => w.split(":")[0]), ["add-fix/instruction.md"]);

    text("add-fix", "# Say NaN for a word\n\nMake add add.\n\n## Acceptance criteria\n\n- `add 2 3` is 5.\n");
    text("already-ok", "# Multiply\n\nMake mul multiply.\n");
    const good = await validate();
    assert.equal(good.code, 0, good.err);
    assert.doesNotMatch(good.err, /warning/);

    text("already-ok", "# Multiply\n\nMake mul multiply.\n\n## Acceptance criteria\n\nIt works.\n");
    const bad = await validate();
    assert.equal(bad.code, 3);
    assert.match(bad.out, /already-ok\/instruction\.md: "## Acceptance criteria" is not a list/);
    const push = await runCli(["tasks", "push", pack, "--skill", "shell-math"], { api, configDir: signedIn(api.url) });
    assert.equal(push.code, 3);
    assert.equal(api.requests.length, 0, "nothing uploaded");
  } finally { await api.stop(); }
});

test("tasks show --task: one task's title, description and acceptance criteria, found in a plugin's parts too; an older API's text whole", async () => {
  const api = await new FakeApi().start();
  try {
    const p = (id: string, task: string, part?: string) => ({ id, number: 1, project: "math", skill: "shell-math", source: "pushed", status: "ready", commit: null, sha256: null, taskCount: 1, createdAt: "2026-12-18T10:00:00Z", ...(part ? { part } : {}), tasks: [{ id: task, title: task }] });
    api.on("GET /v2/orgs/acme/skills/shell-math/tasks", { json: { project: "math", current: null, inProgress: null, failed: null,
      parts: [{ part: "one", current: p("p1", "add-fix", "one") }, { part: "two", current: p("p2", "mul", "two") }] } })
      .on("GET /v2/orgs/acme/task-sets/p2/tasks/mul", { json: { pack: { id: "p2" }, webUrl: "https://example.test/t",
        task: { id: "mul", title: "Multiply", difficulty: "easy", instruction: "# Multiply\n\nMake it.", description: "Make it.", acceptanceCriteria: ["2 by 3 is 6.", "0 stays 0."] } } })
      .on("GET /v2/orgs/acme/task-sets/p1/tasks/add-fix", { json: { task: { id: "add-fix", title: "add-fix", instruction: "Make add add." } } });
    const show = (...a: string[]) => runCli(["tasks", "show", "--skill", "shell-math", ...a], { api, configDir: signedIn(api.url) });
    const r = await show("--task", "mul");
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out.trim(), "Multiply\nmul, easy, task set 1 of shell-math, part two\n\nDescription\n\nMake it.\n\nAcceptance criteria\n\n- 2 by 3 is 6.\n- 0 stays 0.\n\nhttps://example.test/t");
    const older = await show("--task", "add-fix");
    assert.match(older.out, /Description\n\nMake add add\.$/m);
    assert.doesNotMatch(older.out, /Acceptance criteria/);
    assert.equal((JSON.parse((await show("--task", "mul", "--json")).out) as { task: { title: string } }).task.title, "Multiply");
    const none = await show("--task", "nope");
    assert.equal(none.code, 3);
    assert.match(none.err, /has no task nope; it has add-fix, mul/);
  } finally { await api.stop(); }
});

test("tasks validate runs every task in a temporary worktree: a good task passes, one whose checks pass without the solution fails (exit 1); the working tree is untouched", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    writeFileSync(join(repo, "notes.txt"), "uncommitted work\n");
    const before = execFileSync("git", ["status", "--porcelain"], { cwd: repo, encoding: "utf8" });
    const r = await runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", TEST], { api });
    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out, /Format: ok \(formatVersion 1, skill shell-math, 2 tasks\)/);
    assert.match(r.out, /PASS {2}add-fix .*fails without the solution, passes with it and with every other solution; each rule-broken answer fails its rule's checks \(R1: [\d.]+s\)/);
    assert.match(r.out, /Rule-broken answers \(check V4\): 1 rule of 1 task, [\d.]+s of the check's [\d.]+s \(on this machine: no credits\)/);
    assert.match(r.out, /FAIL {2}already-ok .*rule R1: its tests pass on the project without a solution/);
    assert.match(r.out, /1 of 2 tasks failed the check/);
    assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: repo, encoding: "utf8" }), before);
    assert.equal(readFileSync(join(repo, "src", "lib.sh"), "utf8").startsWith("add() { echo 0; }"), true);
    assert.equal(execFileSync("git", ["worktree", "list"], { cwd: repo, encoding: "utf8" }).trim().split("\n").length, 1);
    assert.equal(api.requests.length, 0);

    // only the good task, as JSON: exit 0
    const j = await runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", TEST, "--task", "add-fix", "--json"], { api });
    assert.equal(j.code, 0, j.out + j.err);
    const out = JSON.parse(j.out) as { ok: boolean; tasks: { id: string; status: string; ruleBroken?: { rules: string[] } }[]; ruleBroken: { tasks: number; rules: number } };
    assert.deepEqual(out.tasks.map((t) => [t.id, t.status, t.ruleBroken?.rules]), [["add-fix", "passed", ["R1"]]]);
    assert.deepEqual([out.ruleBroken.tasks, out.ruleBroken.rules], [1, 1]);
  } finally { await api.stop(); }
});

test("tasks validate --task: a task the pack does not have is exit 3 and names the ones it has; nothing runs", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    for (const args of [["--task", "add-fx"], ["--task", "add-fix", "add-fx"], ["--task", "add-fx", "--no-run"]]) {
      const r = await runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", TEST, ...args], { api });
      assert.equal(r.code, 3, r.out + r.err);
      assert.match(r.err, /--task add-fx: not in this folder; it has add-fix, already-ok/);
      assert.doesNotMatch(r.out, /pass the check|PASS/);
    }
    const j = await runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", TEST, "--task", "add-fx", "--json"], { api });
    assert.equal(j.code, 3);
    assert.deepEqual(JSON.parse(j.out), { ok: false, errors: ["--task add-fx: not in this folder; it has add-fix, already-ok"], tasks: [] });
    const t = await runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", TEST, "--timeout", "abc"], { api });
    assert.equal(t.code, 3);
    assert.match(t.err, /--timeout: a positive number/);
  } finally { await api.stop(); }
});

test("tasks validate --timeout ends a test command that hangs, with what it started", { skip: process.platform === "win32" }, async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    const mark = join(tempDir(), "pid");
    const t0 = Date.now();
    const r = await runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", `sh -c 'echo $$ > ${mark}; sleep 20; true'; true`, "--task", "add-fix", "--timeout", "0.01"], { api });
    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out, /timed out/);
    assert.ok(Date.now() - t0 < 10_000, `took ${Date.now() - t0} ms`);
    assert.throws(() => process.kill(Number(readFileSync(mark, "utf8")), 0), /ESRCH/); // the command's own child is gone
  } finally { await api.stop(); }
});

test("a downloaded file stays in its folder, on Windows too", () => {
  assert.equal(insideFolder("/tmp/skill", "/tmp/skill/scripts/a.sh"), true);
  for (const p of ["/tmp/skill", "/tmp/skill-2/a", "/tmp/a", "/etc/passwd"]) assert.equal(insideFolder("/tmp/skill", p), false, p);
  assert.equal(insideFolder("/tmp/skill", "/tmp/skill/..notes"), true);
  assert.equal(insideFolder("C:\\w\\skill", "C:\\w\\skill\\scripts\\a.sh", win32), true);
  for (const p of ["C:\\w\\a", "D:\\skill\\a", "C:\\w\\skill"]) assert.equal(insideFolder("C:\\w\\skill", p, win32), false, p);
});

test("tasks validate takes the test command from the project's settings; a commit without AGENTS.md or not in the repo is refused", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    api.on("POST /v2/orgs/acme/skills/shell-math/rules-check", { json: { tasks: {} } });
    api.on("GET /v2/orgs/acme/projects", { json: { items: [{ name: "math", repo: "acme/math" }], nextCursor: null } })
      .on("GET /v2/orgs/acme/projects/math/settings", { json: { version: 4, tests: { command: TEST } } });
    const r = await runCli(["tasks", "validate", pack, "--repo", repo, "--task", "add-fix", "--accept-commands"], { api, configDir: signedIn(api.url) });
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /Test command of project math \(settings v4\): sh run-tests\.sh \/logs\/verifier\/junit\.xml/);
    assert.equal(api.find("GET /v2/orgs/acme/projects")[0]!.query.get("repo"), "acme/math");

    writeFileSync(join(pack, "add-fix", "task.yaml"), `id: add-fix\nbaseCommit: ${"f".repeat(40)}\nrules: [{ id: R1 }]\n`);
    const missing = await runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", "true", "--task", "add-fix"], { api });
    assert.equal(missing.code, 3);
    assert.match(missing.out, /commit ffffffffff is not in/);
  } finally { await api.stop(); }
});

test("tasks validate asks before it runs a project's command for the first time and after a change; without a terminal it stops", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    const ran = join(tempDir(), "ran");
    const settings = (install: string) => api.on("GET /v2/orgs/acme/projects/math/settings", { json: { version: 4, tests: { command: TEST, install } } });
    api.on("POST /v2/orgs/acme/skills/shell-math/rules-check", { json: { tasks: {} } });
    api.on("GET /v2/orgs/acme/projects", { json: { items: [{ name: "math", repo: "acme/math" }], nextCursor: null } });
    settings(`echo one >> ${ran}`);
    const cfg = signedIn(api.url);
    const asked: string[] = [];
    const v = (answer: string | null, ...args: string[]) => runCli(["tasks", "validate", pack, "--repo", repo, "--task", "add-fix", ...args], { api, configDir: cfg,
      ...(answer === null ? {} : { deps: { interactive: true, ask: async (q: string) => { asked.push(q); return answer; } } }) });

    // no terminal (CI, an agent): nothing runs, the commands and the ways on are named
    const ci = await v(null);
    assert.equal(ci.code, 3, ci.out + ci.err);
    assert.match(ci.err, /not accepted on this computer yet[\s\S]*--accept-commands/);
    assert.match(ci.out + ci.err, /install: echo one/);
    // Enter and "n" are no
    for (const no of ["", "n"]) assert.equal((await v(no)).code, 3);
    assert.equal(existsSync(ran), false);
    assert.equal(asked.length, 2);

    // yes: runs, and does not ask again for the same commands, also without a terminal
    assert.equal((await v("y")).code, 0);
    assert.equal((await v(null)).code, 0);
    assert.equal(asked.length, 3);
    // a changed command asks again
    settings(`echo two >> ${ran}`);
    const changed = await v(null);
    assert.equal(changed.code, 3);
    assert.match(changed.err, /changed since you accepted them/);
    assert.equal(readFileSync(ran, "utf8"), "one\n".repeat(8)); // twice: the starting commit, then every answer
    // --accept-commands runs them once and remembers nothing
    assert.equal((await v(null, "--accept-commands")).code, 0);
    assert.equal((await v(null)).code, 3);
    // your own commands are not asked about
    assert.equal((await v(null, "--test-command", TEST)).code, 0);

    // characters a terminal would hide are shown
    settings("echo three\u001b[2K; true");
    assert.match((await v(null)).err, /\\u001b\[2K/);
  } finally { await api.stop(); }
});

test("tasks validate: the commands it runs do not get the API token", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    const seen = join(tempDir(), "env");
    const before = process.env.ORCANAUT_TOKEN;
    process.env.ORCANAUT_TOKEN = "orc_secret";
    try {
      const r = await runCli(["tasks", "validate", pack, "--repo", repo, "--task", "add-fix", "--test-command", TEST, "--install-command", `echo "[$ORCANAUT_TOKEN]" > ${seen}`], { api });
      assert.equal(r.code, 0, r.out + r.err);
    } finally { if (before === undefined) delete process.env.ORCANAUT_TOKEN; else process.env.ORCANAUT_TOKEN = before; }
    assert.equal(readFileSync(seen, "utf8"), "[]\n");
  } finally { await api.stop(); }
});

test("tasks push uploads the folder as a gzipped tar; --wait follows the verification and prints every task's outcome", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack } = fixture();
    const queued = { id: "pk7", number: 7, project: "math", skill: "shell-math", source: "pushed", origin: "pushed from the CLI", status: "queued", commit: "a".repeat(40), sha256: null, taskCount: 2,
      verification: { status: "unverified", tasks: null }, createdAt: "2026-12-18T10:00:00Z", webUrl: "https://cloud.example/acme/skills/shell-math" };
    const failed = { ...queued, status: "error", error: "1 of 2 task(s) failed verification",
      verification: { status: "failed", tasks: [{ id: "add-fix", status: "passed" }, { id: "already-ok", status: "failed", reason: "the tests pass without the change" }] } };
    api.on("POST /v2/orgs/acme/skills/shell-math/task-sets/push", { status: 202, json: queued })
      .on("GET /v2/orgs/acme/task-sets/pk7/events", (_r, res) => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(`id: 1\nevent: progress\ndata: ${JSON.stringify({ phase: "taskSet", step: "verifying", message: "Verifying pushed pack 7" })}\n\n`);
        res.end(`id: 2\nevent: done\ndata: ${JSON.stringify(failed)}\n\n`);
      })
      .on("GET /v2/orgs/acme/task-sets/pk7", { json: failed });
    const cfg = signedIn(api.url);
    const r = await runCli(["tasks", "push", pack, "--skill", "shell-math", "--confirm-validation"], { api, configDir: cfg });
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Task set 7 of shell-math pushed to project math: 2 tasks on commit aaaaaaa, unverified/);
    const req = api.find("POST /v2/orgs/acme/skills/shell-math/task-sets/push")[0]!;
    assert.equal(req.headers["content-type"], "application/gzip");
    const tar = gunzipSync(req.body).toString("latin1");
    for (const f of ["tasks.yaml", "add-fix/task.yaml", "add-fix/tests/test/Convention_R1_word_test.sh", "add-fix/rule-broken/R1.patch", "already-ok/solution.patch"]) assert.ok(tar.includes(f), f);

    const w = await runCli(["tasks", "push", pack, "--skill", "shell-math", "--confirm-validation", "--wait", "--calibrate"], { api, configDir: cfg });
    assert.equal(w.code, 1, w.err);
    assert.match(w.err, /Verifying pushed pack 7/);
    assert.equal(api.find("POST /v2/orgs/acme/skills/shell-math/task-sets/push")[1]!.query.get("calibrate"), "true");
    assert.match(w.out, /Task set 7 failed verification: 1 of 2 task\(s\) failed verification/);
    assert.match(w.out, /FAIL {2}already-ok {2}the tests pass without the change/);

    // verified: the line shows what the rule-broken answers (check V4) took of the sandbox cost
    const ready = { ...queued, status: "ready", sha256: "d".repeat(64), usage: { totalUsd: 0.12 },
      verification: { status: "verified", tasks: [], ruleBroken: { tasks: 2, rules: 3, seconds: 41.5, usd: 0.03 } } };
    api.on("GET /v2/orgs/acme/task-sets/pk7/events", (_r, res) => { res.writeHead(200, { "content-type": "text/event-stream" }); res.end(`id: 1\nevent: done\ndata: ${JSON.stringify(ready)}\n\n`); })
      .on("GET /v2/orgs/acme/task-sets/pk7", { json: ready });
    const ok = await runCli(["tasks", "push", pack, "--skill", "shell-math", "--confirm-validation", "--wait"], { api, configDir: cfg });
    assert.equal(ok.code, 0, ok.err);
    assert.match(ok.out, /Task set 7 is verified: 2 tasks, SHA-256 dddddddddddd, \$0\.12 of sandbox time \(rule-broken answers: 3 rules, 41\.5s, \$0\.03 of it\)/);

    // the wrong skill never reaches the API
    const bad = await runCli(["tasks", "push", pack, "--skill", "other"], { api, configDir: cfg });
    assert.equal(bad.code, 3);
    assert.match(bad.err, /skill is shell-math, but the tasks are pushed for skill other/);
    assert.equal(api.find("POST /v2/orgs/acme/skills/other/task-sets/push").length, 0);
  } finally { await api.stop(); }
});

test("tasks show: a pushed pack's origin and verification, one being verified, one whose check failed", async () => {
  const api = await new FakeApi().start();
  try {
    const base = { project: "math", skill: "shell-math", source: "pushed", commit: "b".repeat(40), sha256: "c".repeat(64), taskCount: 1, createdAt: "2026-12-18T10:00:00Z" };
    api.on("GET /v2/orgs/acme/skills/shell-math/tasks", { json: { project: "math",
      current: { ...base, id: "p1", number: 1, status: "ready", verification: { status: "verified" }, tasks: [{ id: "add-fix", title: "Fix add" }] },
      inProgress: { ...base, id: "p3", number: 3, status: "generating", verification: { status: "unverified" } },
      failed: { ...base, id: "p2", number: 2, status: "error", verification: { status: "failed", tasks: [{ id: "x", status: "failed", reason: "the reference solution does not apply" }] } } } });
    const r = await runCli(["tasks", "show", "--skill", "shell-math"], { api, configDir: signedIn(api.url) });
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Task set 1 of shell-math on project math: 1 task, pushed from the CLI on commit bbbbbbb, .*, verified/);
    assert.match(r.out, /Task set 3, pushed from the CLI on commit bbbbbbb, is unverified/);
    assert.match(r.out, /Task set 2, pushed from the CLI .*: verification failed; evals refuse it/);
    assert.match(r.out, /FAIL {2}x {2}the reference solution does not apply/);
    assert.ok(!existsSync(join(tempDir(), "nothing")));
  } finally { await api.stop(); }
});

test("tasks show: the first pushed pack, still being verified, is not called a missing pack", async () => {
  const api = await new FakeApi().start();
  try {
    api.on("GET /v2/orgs/acme/skills/shell-math/tasks", { json: { project: "math", current: null,
      inProgress: { id: "p1", number: 1, project: "math", skill: "shell-math", source: "pushed", status: "verifying", commit: "b".repeat(40), createdAt: "2026-12-18T10:00:00Z", verification: { status: "unverified" } } } });
    const r = await runCli(["tasks", "show", "--skill", "shell-math"], { api, configDir: signedIn(api.url) });
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /shell-math has no verified tasks on project math yet\./);
    assert.doesNotMatch(r.out, /first eval makes one/);
    assert.match(r.out, /Task set 1, pushed from the CLI on commit bbbbbbb, is unverified/);
  } finally { await api.stop(); }
});

test("tasks validate, check V4: a rule-broken answer the rule's checks cannot see, or one that breaks another rule too, fails the task", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack, patch } = fixture();
    const v = () => runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", TEST, "--task", "add-fix"], { api });
    // the same behaviour as the reference solution: the rule's test passes, so it cannot see the rule
    writeFileSync(join(pack, "add-fix", "rule-broken", "R1.patch"), patch.replace("esac; }", "esac; } # R1 kept"));
    const blind = await v();
    assert.equal(blind.code, 1, blind.out + blind.err);
    assert.match(blind.out, /FAIL {2}add-fix .*rule R1: its checks pass with the rule broken \(rule-broken\/R1\.patch\), so they cannot see the rule/);
    // breaks another rule too
    const yaml = join(pack, "add-fix", "task.yaml"), one = readFileSync(yaml, "utf8"), sum = join(pack, "add-fix", "tests", "test", "Convention_R2_sum_test.sh");
    writeFileSync(yaml, one.replace(/testArgs:.*\n/, "").replace("}]", "}, { id: R2, text: add adds }]"));
    writeFileSync(sum, ". ./src/lib.sh\n[ \"$(add 2 3)\" = 5 ]\n");
    writeFileSync(join(pack, "add-fix", "rule-broken", "R2.patch"), patch.replace("$1 + $2", "$1 - $2"));
    writeFileSync(join(pack, "add-fix", "rule-broken", "R1.patch"), patch.replace("echo NaN", "echo 0").replace("echo $(($1 + $2))", "echo 1"));
    const leaky = await v();
    assert.match(leaky.out, /rule R1: with the rule broken \(rule-broken\/R1\.patch\) checks of other rules fail too: t > Convention_R2_sum_test/);
    writeFileSync(yaml, one);
    rmSync(sum);
    rmSync(join(pack, "add-fix", "rule-broken", "R2.patch"));
    // a TRX report (dotnet test --logger trx) tells them apart as well: the runner's JUnit turned into TRX results
    writeFileSync(join(pack, "add-fix", "rule-broken", "R1.patch"), patch.replace("echo NaN", "echo 0"));
    const toTrx = `sed -e 's|<testcase classname="t" name="\\([^"]*\\)"/>|<UnitTestResult testName="t.\\1" outcome="Passed"/>|g' `
      + `-e 's|<testcase classname="t" name="\\([^"]*\\)"><failure/></testcase>|<UnitTestResult testName="t.\\1" outcome="Failed"/>|g'`;
    const trxCmd = `sh -c 'sh run-tests.sh /tmp/j-$$.xml "$@"; s=$?; ${toTrx.replace(/'/g, "'\\''")} /tmp/j-$$.xml > /logs/verifier/u_m_1.trx; exit $s' _`;
    const trx = await runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", trxCmd, "--task", "add-fix"], { api });
    assert.equal(trx.code, 0, trx.out + trx.err);
    assert.match(trx.out, /PASS {2}add-fix/);
    // a test command without a test report cannot tell the rule's tests apart: never decided on the exit code alone
    const nojunit = await runCli(["tasks", "validate", pack, "--repo", repo, "--test-command", "sh run-tests.sh /tmp/elsewhere-$$.xml", "--task", "add-fix"], { api });
    assert.match(nojunit.out, /the test command writes no test report \(JUnit junit\.xml or TRX \*\.trx in \/logs\/verifier\).*run dotnet test, pytest, vitest or node --test/);
    // format: a task without rules is refused before anything runs
    writeFileSync(join(pack, "add-fix", "task.yaml"), readFileSync(join(pack, "add-fix", "task.yaml"), "utf8").replace(/rules:.*\n/, ""));
    const none = await runCli(["tasks", "validate", pack, "--no-run"], { api });
    assert.equal(none.code, 3);
    assert.match(none.out, /add-fix\/task\.yaml: rules: required: copy the exact id and text/);
    assert.match(none.out, /add-fix\/rule-broken\/R1\.patch: no rule of task\.yaml's rules has this file/);
  } finally { await api.stop(); }
});

// ---- tasks instructions: the document the developer's own agent follows; tasks validate's rules check; a plugin's pack

const INSTRUCTIONS = {
  version: "2", sha256: "e".repeat(64), status: "current",
  prompts: { agent: { text: "Pack for {{kind}} {{name}} v{{skillVersion}} in {{skillDir}}.\nSKILLS\n{{skills}}\nPARTS {{parts}}\nEXISTING\n{{existing}}\nrepo {{repo}} at {{head}}; tests {{test}}; install {{install}}; {{target}} tasks; into {{tasksDir}}\n", sha256: "f".repeat(64),
    vars: ["kind", "name", "skillVersion", "skillDir", "skills", "parts", "existing", "repo", "head", "install", "test", "target", "tasksDir"] } },
};

function skillApi(api: FakeApi, o: { fresh?: boolean; name?: string; project?: string; kind: "skill" | "plugin" }) {
  const name = o.name ?? (o.kind === "plugin" ? "toolbox" : "shell-math");
  const project = o.project ?? "math";
  const base = `/v2/orgs/acme/skills/${name}`;
  const version = o.fresh ? 1 : 2;
  const quickPlugin = o.kind === "plugin" && o.fresh;
  const files = quickPlugin ? { ".claude-plugin/plugin.json": JSON.stringify({ name }), "skills/db-migrations/SKILL.md": "# Migrations\nCheck the input.\n" } : o.kind === "plugin" ? { "plugin.json": "{}", "skills/adder/SKILL.md": "# Adder\nSay NaN_WORD for a word.\n", "skills/muler/SKILL.md": "# Muler\n" } : { "SKILL.md": "# Shell math\nSay NaN for a word.\n", "logo.png": null };
  api.on(`GET ${base}`, { json: { name, kind: o.kind, project, latestVersion: { skill: name, version } } })
    .on(`GET ${base}/versions/latest`, { json: { skill: name, version, sha256: "a".repeat(64), contents: o.kind === "plugin" ? { kind: "plugin", skills: quickPlugin ? [{ name: "db-migrations", path: "skills/db-migrations/SKILL.md" }] : [{ name: "adder", path: "skills/adder" }, { name: null, path: "skills/muler" }] } : null } })
    .on(`GET ${base}/versions/${version}/files`, { json: { skill: name, version, files: Object.entries(files).map(([path, c]) => ({ path, size: 10, binary: c === null })) } })
    .on(`GET ${base}/versions/${version}/file`, (r) => ({ json: { path: r.query.get("path"), content: (files as unknown as Record<string, string | null>)[r.query.get("path")!] ?? null, omitted: null } }))
    .on(`GET /v2/orgs/acme/projects/${project}/settings`, { json: { version: 4, tests: o.fresh ? {} : { command: TEST }, taskSets: { target: 3 } } })
    .on("GET /v2/generation-instructions", { json: INSTRUCTIONS });
  return name;
}

test("tasks instructions: checks the kind, downloads the version, writes tasks.yaml and prints the document for the agent; a second run lists what the pack holds", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, base } = fixture();
    skillApi(api, { kind: "skill" });
    const cfg = signedIn(api.url);
    const deps = { gitRepo: () => "acme/math" };
    const wrong = await runCli(["tasks", "instructions", "shell-math", "--kind", "plugin", "--repo", repo], { api, configDir: cfg, deps });
    assert.equal(wrong.code, 3);
    assert.match(wrong.err, /shell-math was uploaded as a skill, not a plugin/);
    const none = await runCli(["tasks", "instructions", "shell-math", "--repo", repo], { api, configDir: cfg, deps });
    assert.equal(none.code, 3);
    assert.match(none.err, /--kind <skill\|plugin> is required/);

    const r = await runCli(["tasks", "instructions", "shell-math", "--kind", "skill", "--repo", repo], { api, configDir: cfg, deps });
    assert.equal(r.code, 0, r.err);
    const tasksDir = join(realpathSync(repo), ".orcanaut", "tasks", "skill", "shell-math");
    assert.match(r.out, new RegExp(`Pack for skill shell-math v2 in .*orcanaut-acme-skill-shell-math-v2-[a-zA-Z0-9]+\\.`));
    assert.match(r.out, /PARTS The task set has one part: every task goes into `.*\/\.orcanaut\/tasks\/skill\/shell-math\/<task-id>\/`/);
    assert.match(r.out, /EXISTING\nNothing: there are no tasks yet/);
    assert.ok(r.out.endsWith(`repo acme/math at ${base}; tests sh run-tests.sh /logs/verifier/junit.xml; install none; 3 tasks; into ${tasksDir}`), r.out);
    assert.match(r.err, /left out: logo\.png \(binary\)/);
    const skillDir = /in (\S+orcanaut-acme-skill-shell-math-v2-[a-zA-Z0-9]+)\./.exec(r.out)![1]!;
    assert.match(readFileSync(join(skillDir, "SKILL.md"), "utf8"), /Say NaN for a word/);
    const manifest = readFileSync(join(tasksDir, "tasks.yaml"), "utf8");
    for (const l of ["skill: shell-math", "kind: skill", "skillVersion: 2", "repo: acme/math", `commit: ${base}`, "instructions: \"2\"", "where: local", "cli: 1.2.3"]) assert.ok(manifest.includes(l), l);
    // the developer's checkout is untouched apart from the pack folder
    assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: repo, encoding: "utf8" }).trim(), "?? .orcanaut/");

    // the agent wrote rules and a task: the next run shows them and keeps the rules
    writeFileSync(join(tasksDir, "tasks.yaml"), `${manifest}rules:\n  - { id: R1, text: NaN for a word, testable: "yes" }\n  - { id: R2, text: gone, removed: true }\n`);
    mkdirSync(join(tasksDir, "add-fix"));
    writeFileSync(join(tasksDir, "add-fix", "task.yaml"), "id: add-fix\nskillVersion: 1\nrules: [{ id: R1 }]\n");
    const again = await runCli(["tasks", "instructions", "shell-math", "--kind", "skill", "--repo", repo, "--json"], { api, configDir: cfg, deps });
    assert.equal(again.code, 0, again.err);
    assert.notEqual(JSON.parse(again.out).skillDir, skillDir);
    const doc = (JSON.parse(again.out) as { document: string }).document;
    assert.match(doc, /- R1: NaN for a word\n- R2 \[removed\]: gone/);
    assert.match(doc, /- add-fix: rules R1; written against version 1/);
    assert.match(readFileSync(join(tasksDir, "tasks.yaml"), "utf8"), /id: R2[\s\S]*removed: true/);
  } finally { await api.stop(); }
});

test("tasks instructions: what every task would fail on is said before the agent writes one: no AGENTS.md stops it, a test command without a report and an unpushed commit are warnings", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo } = fixture();
    skillApi(api, { kind: "skill" });
    const cfg = signedIn(api.url);
    const deps = { gitRepo: () => "acme/math" };
    const run = (...more: string[]) => runCli(["tasks", "instructions", "shell-math", "--kind", "skill", "--repo", repo, ...more], { api, configDir: cfg, deps });
    const quiet = await run();
    assert.equal(quiet.code, 0, quiet.err);
    assert.doesNotMatch(quiet.err, /test report/);
    assert.match(quiet.err, /warning: commit [0-9a-f]{10} is on no remote branch: push it to GitHub/);
    const script = await run("--test-command", "npm test", "--json");
    assert.equal(script.code, 0, script.err);
    assert.match(script.err, /warning: npm test may write no test report, and without one no task passes the check: it runs no test runner Orcanaut recognises .*; to fix: run dotnet test, pytest, vitest or node --test directly/);
    assert.equal((JSON.parse(script.out) as { warnings: string[] }).warnings.length, 2);
    rmSync(join(repo, ".orcanaut"), { recursive: true });
    git(repo, "rm", "-q", "AGENTS.md");
    git(repo, "commit", "-qm", "no AGENTS.md");
    const none = await run();
    assert.equal(none.code, 3);
    assert.match(none.err, /commit [0-9a-f]{10} has no AGENTS\.md or CLAUDE\.md at the top \(the agent reads it during an eval\)/);
    assert.equal(existsSync(join(repo, ".orcanaut")), false);
  } finally { await api.stop(); }
});

test("tasks instructions v3: the base version's stored rules go into previousRules, with the ids not to use again", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo } = fixture();
    skillApi(api, { kind: "skill" });
    const v3 = { ...INSTRUCTIONS, version: "3", prompts: { agent: { ...INSTRUCTIONS.prompts.agent, text: `${INSTRUCTIONS.prompts.agent.text}PREVIOUS\n{{previousRules}}\n`, vars: [...INSTRUCTIONS.prompts.agent.vars, "previousRules"] } } };
    api.on("GET /v2/generation-instructions", { json: v3 });
    const cfg = signedIn(api.url);
    const deps = { gitRepo: () => "acme/math" };
    // no base: every rule is new
    const first = await runCli(["tasks", "instructions", "shell-math", "--kind", "skill", "--repo", repo, "--json"], { api, configDir: cfg, deps });
    assert.equal(first.code, 0, first.err);
    assert.match((JSON.parse(first.out) as { document: string }).document, /PREVIOUS\nNo rule list available for v2 or its base/);
    // v2 is mapped onto v1's stored list
    api.on("GET /v2/orgs/acme/skills/shell-math/versions/latest", { json: { skill: "shell-math", version: 2, sha256: "a".repeat(64), contents: null, rules: { status: "missing", base: 1, topUp: true } } })
      .on("GET /v2/orgs/acme/skills/shell-math/versions/1/rules", { json: { skill: "shell-math", version: 1, status: "stored", base: null, topUp: false, storedAt: "2026-12-23T00:00:00Z",
        rules: [{ id: "R1", text: "NaN for a word", testable: "yes", change: "new" }, { id: "R3", text: "exit 2 on bad input", change: "changed", from: "R2" }], removed: [{ id: "R4" }] } });
    const r = await runCli(["tasks", "instructions", "shell-math", "--kind", "skill", "--repo", repo, "--json"], { api, configDir: cfg, deps });
    assert.equal(r.code, 0, r.err);
    const doc = (JSON.parse(r.out) as { document: string }).document;
    assert.match(doc, /Base version: v1 \(stored from its task set\)\. Its rules:\n- R1 \[testable: yes\]: NaN for a word\n- R3: exit 2 on bad input\nRemoved through v1 \(ids not to use again\): R4\nMap every rule of v2 onto these/);
  } finally { await api.stop(); }
});

test("tasks instructions uses the uploaded list on first extraction and keeps explicit files byte for byte", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    const name = skillApi(api, { kind: "skill" });
    const versions = `/v2/orgs/acme/skills/${name}/versions`;
    const status = { status: "stored", base: null, extracted: true, topUp: false };
    api.on(`GET ${versions}/latest`, { json: { version: 2, rules: status } })
      .on(`GET ${versions}/2/rules`, { json: { ...status, version: 2, rules: [{ id: "R78", text: "Keep {{head}} literal", change: "new" }] } })
      .on("GET /v2/generation-instructions", { json: { ...INSTRUCTIONS, prompts: { agent: { text: "{{previousRules}}\n{{existing}}", vars: ["previousRules", "existing"] } } } });
    const run = (out: string) => runCli(["tasks", "instructions", name, "--kind", "skill", "--repo", repo, "--out", out],
      { api, configDir: signedIn(api.url), deps: { gitRepo: () => "acme/math" } });
    const dir = tempDir(), first = await run(dir);
    assert.equal(first.code, 0, first.err);
    assert.match(first.out, /Current version: v2 \(extracted from the uploaded files\)/);
    assert.ok(first.out.includes("R78 [new]: Keep {{head}} literal"));
    assert.match(first.out, /Leave rules out of tasks.yaml/);
    assert.doesNotMatch(first.out, /number them|stored from its task set|Every rule is new/);
    assert.doesNotMatch(readFileSync(join(dir, "tasks.yaml"), "utf8"), /^rules:/m);
    const file = join(pack, "tasks.yaml"), task = join(pack, "add-fix", "task.yaml");
    const authored = readFileSync(file, "utf8") + "# reviewed\nrules: [{ id: R55, text: Custom }]\n";
    writeFileSync(file, authored);
    const before = readFileSync(task);
    const next = await run(pack);
    assert.equal(next.code, 0, next.err);
    assert.match(next.out, /Keep the author's explicit/);
    assert.match(next.out, /R55: Custom/);
    assert.match(next.out, /add-fix: rules R1 "add says NaN for a word"/);
    assert.match(next.out, /An id alone cannot establish a match/);
    assert.doesNotMatch(next.out, /Leave rules out/);
    assert.equal(readFileSync(file, "utf8"), authored);
    assert.deepEqual(readFileSync(task), before);
    // A missing list falls back to the base, including its provenance and retired ids.
    api.on(`GET ${versions}/latest`, { json: { version: 2, rules: { status: "missing", base: 1, topUp: true } } })
      .on(`GET ${versions}/1/rules`, { json: { ...status, version: 1, rules: [{ id: "R67", text: "Old rule" }], removed: [{ id: "R20" }] } });
    const fallback = await run(dir);
    assert.equal(fallback.code, 0, fallback.err);
    assert.match(fallback.out, /Base version: v1 \(extracted from the uploaded files\)/);
    assert.match(fallback.out, /R67: Old rule/);
    assert.match(fallback.out, /ids not to use again\): R20/);
  } finally { await api.stop(); }
});

test("tasks instructions preserves inherited extraction, scoped plugin ids and removed rules with an older template", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo } = fixture();
    const name = skillApi(api, { kind: "plugin" });
    const versions = `/v2/orgs/acme/skills/${name}/versions`;
    const status = { status: "inherited", base: 1, extracted: true, topUp: false };
    const contents = { skills: ["adder", "muler"].map((name) => ({ name, path: `skills/${name}` })) };
    api.on(`GET ${versions}/latest`, { json: { version: 2, rules: status, contents } })
      .on(`GET ${versions}/2/rules`, { json: { ...status, version: 2, inheritedFrom: 1,
        rules: contents.skills.map(({ name }) => ({ id: "R7", skill: name, text: name, change: "same" })), removed: [{ id: "R9", skill: "adder" }] } });
    const r = await runCli(["tasks", "instructions", name, "--kind", "plugin", "--repo", repo, "--json"],
      { api, configDir: signedIn(api.url), deps: { gitRepo: () => "acme/math" } });
    assert.equal(r.code, 0, r.err);
    const doc = JSON.parse(r.out).document;
    assert.match(doc, /inherited from v1, extracted/);
    assert.match(doc, /R7 \(adder\) \[same\]: adder\n- R7 \(muler\) \[same\]: muler/);
    assert.match(doc, /R9 \(adder\)/);
    assert.match(doc, /split tasks if ids collide/);
    assert.equal(api.find(`GET ${versions}/1/rules`).length, 0);
  } finally { await api.stop(); }
});

test("tasks instructions --bootstrap prints a SKILL.md for Claude Code or an AGENTS.md section for Codex, offline", async () => {
  const api = await new FakeApi().start();
  try {
    const c = await runCli(["tasks", "instructions", "--bootstrap", "claude-code"], { api });
    assert.equal(c.code, 0, c.err);
    assert.match(c.out, /^---\nname: orcanaut-tasks\ndescription: /);
    assert.match(c.out, /Only the developer can approve.*--confirm-validation/);
    assert.match(c.out, /orcanaut tasks instructions <name> --kind <skill\|plugin>/);
    const x = await runCli(["tasks", "instructions", "--bootstrap", "codex"], { api });
    assert.match(x.out, /^## Orcanaut eval tasks/);
    const bad = await runCli(["tasks", "instructions", "--bootstrap", "cursor"], { api });
    assert.equal(bad.code, 3);
    for (const doc of [x.out, c.out]) {
      assert.match(doc, /Keep explicit rule lists/);
      assert.match(doc, /omit rules from tasks.yaml/);
    }
    assert.equal(api.requests.length, 0);
  } finally { await api.stop(); }
});

test("tasks validate: the rules check flags an instruction that gives a rule away, unless the repository has the text; skipped with a warning when offline", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    writeFileSync(join(pack, "add-fix", "instruction.md"), "Make add add, and answer NaN for a word.\n");
    api.on("POST /v2/orgs/acme/skills/shell-math/rules-check", (r) => {
      const body = r.json as { kind: string; instructions: Record<string, string> };
      assert.equal(body.kind, "skill");
      return { json: { skill: "shell-math", kind: "skill", version: 1, tasks: {
        "add-fix": [{ kind: "phrase", text: "answer NaN for a word", from: "SKILL.md" }],
        "already-ok": [{ kind: "token", text: "mul", from: "SKILL.md" }],
      }, warnings: {
        "already-ok": [{ kind: "example", text: "HouseNumber", from: "the skill's example code" }, { kind: "example", text: "mul", from: "the skill's example code" }],
      } } };
    });
    const r = await runCli(["tasks", "validate", pack, "--repo", repo, "--no-run", "--json"], { api, configDir: signedIn(api.url) });
    assert.equal(r.code, 1, r.out + r.err);
    const out = JSON.parse(r.out) as { ok: boolean; tasks: { id: string; reason: string }[]; rulesCheck: { status: string; warnings: Record<string, { text: string }[]> } };
    assert.equal(out.rulesCheck.status, "checked");
    // a name of the skill's example code only warns (never fails the task); one the repository has is dropped
    assert.deepEqual(Object.fromEntries(Object.entries(out.rulesCheck.warnings).map(([k, v]) => [k, v.map((h) => h.text)])), { "already-ok": ["HouseNumber"] });
    assert.match(r.err, /warning: already-ok: the instruction uses HouseNumber from the skill's example code/);
    // mul is in the repository at the starting commit: no leak
    assert.deepEqual(out.tasks.map((t) => t.id), ["add-fix"]);
    assert.match(out.tasks[0]!.reason, /gives a rule away: phrase "answer NaN for a word" \(SKILL\.md\)/);

    const off = await runCli(["tasks", "validate", pack, "--repo", repo, "--no-run"], { api });
    assert.equal(off.code, 0, off.out + off.err);
    assert.match(off.err, /warning: the rules check was skipped \(Not signed in/);
  } finally { await api.stop(); }
});

test("a plugin's pack: validated part by part, pushed as one upload; the answer lists the new and the unchanged parts", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack, base } = fixture();
    const plugin = tempDir();
    writeFileSync(join(plugin, "tasks.yaml"), `formatVersion: 1\nskill: toolbox\nkind: plugin\nparts: [adder, muler, boundary]\nrepo: acme/math\ncommit: ${base}\n`);
    mkdirSync(join(plugin, "skills", "adder"), { recursive: true });
    execFileSync("cp", ["-R", join(pack, "add-fix"), join(plugin, "skills", "adder", "add-fix")]);
    let r = await runCli(["tasks", "validate", plugin, "--repo", repo, "--test-command", TEST, "--no-rules-check"], { api });
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /Format: ok \(formatVersion 1, plugin toolbox, 1 part, 1 task\)/);
    assert.match(r.out, /Part adder \(skills\/adder\/\):/);
    assert.match(r.out, /All 1 task pass the check/);

    for (const task of ["add-fix", "skills/adder/add-fix"]) {
      const pick = await runCli(["tasks", "validate", plugin, "--repo", repo, "--task", task, "--test-command", TEST, "--no-rules-check", "--json"], { api });
      assert.equal(pick.code, 0, pick.err);
      assert.deepEqual(JSON.parse(pick.out).tasks.map((t: { id: string }) => t.id), ["skills/adder/add-fix"]);
    }

    // a boundary task's rules name their skill
    mkdirSync(join(plugin, "boundary"));
    execFileSync("cp", ["-R", join(pack, "add-fix"), join(plugin, "boundary", "add-fix")]);
    r = await runCli(["tasks", "validate", plugin, "--no-run", "--no-rules-check"], { api });
    assert.equal(r.code, 3);
    assert.match(r.out, /boundary\/add-fix\/task\.yaml: rules: R1 names no skill/);
    execFileSync("rm", ["-rf", join(plugin, "boundary")]);

    const pk = (n: number, part: string) => ({ id: `pk${n}`, number: n, project: "math", skill: "toolbox", part, source: "pushed", status: "queued", commit: base, taskCount: 1 });
    api.on("POST /v2/orgs/acme/skills/toolbox/task-sets/push", { status: 202, json: { kind: "plugin", taskSets: [pk(4, "adder")], unchanged: [{ ...pk(2, "muler"), status: "ready" }] } });
    const p = await runCli(["tasks", "push", plugin, "--confirm-validation"], { api, configDir: signedIn(api.url) });
    assert.equal(p.code, 0, p.err);
    assert.match(p.out, /Task set 4 of part adder of toolbox pushed to project math: 1 task/);
    assert.match(p.out, /Part muler of toolbox is unchanged: task set 2 stays/);
    const tar = gunzipSync(api.find("POST /v2/orgs/acme/skills/toolbox/task-sets/push")[0]!.body).toString("latin1");
    assert.ok(tar.includes("skills/adder/add-fix/task.yaml"));
  } finally { await api.stop(); }
});

test("tasks validate's check: a dotnet repository on Microsoft.Testing.Platform is found from global.json at the task's commit; skipped rule tests did not run", () => {
  const repo = tempDir();
  git(repo, "init", "-q", "-b", "main");
  writeFileSync(join(repo, "global.json"), '{ "sdk": { "version": "10.0.100" } }\n');
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "vstest");
  const vstest = git(repo, "rev-parse", "HEAD");
  writeFileSync(join(repo, "global.json"), '{ "sdk": { "version": "10.0.100" }, "test": { "runner": "Microsoft.Testing.Platform" } }\n');
  git(repo, "commit", "-qam", "mtp");
  assert.equal(repoUsesMtp(repo, vstest), false);
  assert.equal(repoUsesMtp(repo, git(repo, "rev-parse", "HEAD")), true);
  assert.match(ruleBrokenProblem({ id: "R1" }, [{ id: "R1" }], 0, `<testsuite><testcase name="Task_a"/><testcase name="Convention_R1_b"><skipped/></testcase></testsuite>`, "l")!, /no check of the rule ran/);
  assert.match(ruleBrokenProblem({ id: "R1" }, [{ id: "R1" }], 0, null, "l", "add --report-xunit-trx")!, /which the check of the rules reads: add --report-xunit-trx; see l/);
  // a report of passes with a failed exit (a test project that did not build) is no pass
  assert.equal(passed(1, `<testsuite><testcase name="a"/></testsuite>`), false);
  assert.equal(passed(0, `<testsuite><testcase name="a"/></testsuite>`), true);
});

test("tasks instructions leaves invalid and unreadable manifests untouched", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo } = fixture();
    const dir = tempDir(), file = join(dir, "tasks.yaml");
    const name = skillApi(api, { kind: "skill" });
    const run = () => runCli(["tasks", "instructions", name, "--kind", "skill", "--repo", repo, "--out", dir],
      { api, configDir: signedIn(api.url), deps: { gitRepo: () => "acme/math" } });
    for (const raw of ["skill: shell-math\nrules: [broken", "draft", "[]", "", "{}", "rules: pending"]) {
      const bytes = Buffer.from(raw);
      writeFileSync(file, bytes);
      const r = await run();
      assert.deepEqual(readFileSync(file), bytes);
      assert.equal(r.code, 3, r.err);
      assert.match(r.err, /tasks\.yaml/);
    }
    rmSync(file);
    assert.equal((await run()).code, 0);
    const valid = readFileSync(file, "utf8");
    for (const suffix of ["rules: pending", "rules: [null]", "rules:"]) {
      const bytes = Buffer.from(valid + suffix);
      writeFileSync(file, bytes);
      assert.equal((await run()).code, 3);
      assert.deepEqual(readFileSync(file), bytes);
    }
    writeFileSync(file, valid);
    if (process.platform !== "win32" && process.getuid?.() !== 0) {
      chmodSync(file, 0);
      try { assert.equal((await run()).code, 3); } finally { chmodSync(file, 0o600); }
      assert.equal(readFileSync(file, "utf8"), valid);
    }
    // A user edits the file while the CLI fetches the base rules.
    api.on("GET /v2/orgs/acme/skills/shell-math/versions/latest", { json: { version: 2, rules: { base: 1 } } })
      .on("GET /v2/orgs/acme/skills/shell-math/versions/1/rules", () => {
        writeFileSync(file, "editing");
        return { json: { rules: [] } };
      });
    for (const initial of [true, false]) {
      if (!initial) rmSync(file);
      assert.equal((await run()).code, 3);
      assert.equal(readFileSync(file, "utf8"), "editing");
      assert.deepEqual(readdirSync(dir), ["tasks.yaml"]);
    }
    rmSync(file);
    mkdirSync(file);
    writeFileSync(join(file, "keep"), "original");
    assert.equal((await run()).code, 3);
    assert.equal(readFileSync(join(file, "keep"), "utf8"), "original");
  } finally { await api.stop(); }
});

test("rules-check refusals fail validation, offline and explicit skips remain optional", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack } = fixture();
    const path = "POST /v2/orgs/acme/skills/shell-math/rules-check";
    const args = ["tasks", "validate", pack, "--no-run", "--json"];
    const opts = { api, configDir: signedIn(api.url) };
    for (const status of [404, 409, 422]) {
      api.on(path, { status, json: { error: { code: "invalid", message: "wrong pack" } } });
      const r = await runCli(args, opts);
      assert.equal(r.code, 3, r.err);
      assert.equal(JSON.parse(r.out).ok, false);
      assert.deepEqual(JSON.parse(r.out).errors, ["wrong pack"]);
    }
    assert.equal((await runCli([...args, "--no-rules-check"], opts)).code, 0);
    assert.equal(api.find(path).length, 3);
    const offline = await runCli(args, { ...opts, deps: { fetch: async () => { throw Error("offline"); } } });
    assert.equal(offline.code, 0, offline.err);
    assert.equal(JSON.parse(offline.out).rulesCheck.status, "skipped");
  } finally { await api.stop(); }
});

test("YAML byte limits apply before parsing and across plugin parts", () => {
  const files = new Map<string, string>([["tasks.yaml", "é".repeat(128 * 1024)]]);
  const task = "a".repeat(64 * 1024);
  for (let i = 0; i < 28; i++) files.set("skills/s" + i + "/task/task.yaml", task);
  assert.deepEqual(yamlLimits(files), []);
  for (const file of ["tasks.yaml", "skills/s0/task/task.yaml"]) {
    const over = new Map(files).set(file, files.get(file)! + "a");
    const errors = checkPluginPackFiles(over, { skills: [] }).errors;
    assert.equal(errors.length, 2);
    assert.ok(errors[0]!.startsWith(file));
    assert.match(errors[1]!, /2 MB/);
  }
  for (const n of [200, 201]) {
    const parts = Array.from({ length: n }, (_, i) => "s" + i);
    const check = checkPluginPackFiles(new Map([["tasks.yaml", JSON.stringify({ kind: "plugin", parts })]]), { skills: parts });
    assert.equal(check.errors.some(e => e.includes("200 plugin parts")), n > 200);
  }
});

test("tasks instructions isolates overlapping checkouts and removes only a failed transfer", async () => {
  const api = await new FakeApi().start();
  try {
    skillApi(api, { kind: "skill" });
    const opts = { api, configDir: signedIn(api.url), deps: { gitRepo: () => "acme/math" } };
    const prepare = (repo: string) => runCli(["tasks", "instructions", "shell-math", "--kind", "skill", "--repo", repo, "--json"], opts);
    const repos = [fixture().repo, fixture().repo];
    const runs = await Promise.all(repos.map(prepare));
    const dirs = runs.map(r => {
      assert.equal(r.code, 0, r.err);
      return JSON.parse(r.out).skillDir as string;
    });
    assert.notEqual(dirs[0], dirs[1]);
    const copies = () => readdirSync(tmpdir()).filter(n => n.startsWith("orcanaut-acme-skill-shell-math-v2-")).sort();
    const before = copies();
    const path = "GET /v2/orgs/acme/skills/shell-math/versions/2/file";
    api.on(path + "s", { json: { files: [{ path: "SKILL.md" }, { path: "next" }] } })
      .on(path, r => r.query.get("path") === "next" ? { status: 503 } : { json: { content: "partial" } });
    const interrupted = await prepare(repos[0]!);
    assert.equal(interrupted.code, 4, interrupted.err);
    assert.deepEqual(copies(), before);
    for (const dir of dirs) assert.match(readFileSync(join(dir, "SKILL.md"), "utf8"), /Say NaN for a word/);
  } finally { await api.stop(); }
});

test("tasks validate JSON distinguishes selection errors, explicit skip, rule failures and executed tasks", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    const opts = { api, configDir: signedIn(api.url) };
    const validate = (...args: string[]) => runCli(["tasks", "validate", pack, "--repo", repo, "--json", ...args], opts);
    const bad = await validate("--task", "add-fix", "missing", "--no-run");
    assert.equal(bad.code, 3);
    assert.deepEqual(JSON.parse(bad.out), { ok: false, errors: ["--task missing: not in this folder; it has add-fix, already-ok"], tasks: [] });
    const skip = await validate("--no-rules-check", "--no-run");
    assert.equal(skip.code, 0);
    assert.deepEqual(JSON.parse(skip.out), { ok: true, errors: [], tasks: [],
      validation: ["add-fix", "already-ok"].map((id) => ({ id, status: "not_run", alternatives: [{ id: "other", status: "not_run" }], review: { source: "none", status: "not_run" } })),
      rulesCheck: { status: "skipped", reason: "--no-rules-check", leaks: {}, warnings: {} } });
    assert.doesNotMatch(skip.err, /warning:/);
    assert.equal(api.requests.length, 0);

    const leaks = { "already-ok": [{ kind: "phrase", text: "hidden rule" }] };
    api.on("POST /v2/orgs/acme/skills/shell-math/rules-check", { json: { tasks: leaks } });
    for (const run of [false, true]) {
      const result = await validate("--task", "already-ok", ...(run ? ["--test-command", TEST] : ["--no-run"]));
      assert.equal(result.code, 1, result.err);
      const output = JSON.parse(result.out);
      assert.deepEqual(Object.keys(output), run ? ["ok", "errors", "tasks", "ruleBroken", "rulesCheck", "logs"] : ["ok", "errors", "tasks", "validation", "rulesCheck"]);
      assert.deepEqual(output.rulesCheck, { status: "checked", leaks, warnings: {} });
      assert.equal(output.tasks.length, 1);
      const [task] = output.tasks;
      assert.equal(task.id, "already-ok");
      assert.equal(task.status, "failed");
      assert.match(task.reason, /instruction gives a rule away: phrase "hidden rule"/);
      assert.equal(task.reason.includes("its tests pass on the project without a solution"), run);
      assert.match(result.err, /FAIL  already-ok/);
    }
  } finally { await api.stop(); }
});

function extendedFixture() {
  const { pack, repo, patch } = fixture();
  const task = join(pack, "add-fix");
  rmSync(join(pack, "already-ok"), { recursive: true });
  const alternative = join(task, "alternatives", "other.patch"), other = readFileSync(alternative, "utf8");
  const file = join(task, "review.json");
  const review = { status: "passed", evidence: "Both orders work.", uncertainty: "Only positive integers.", fix: "Check zero." };
  return { pack, repo, task, patch, alternative, other, file, review };
}

test("tasks validate runs the same checks on every other solution and reports an independent review separately", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack, repo, task, alternative, patch, other, file, review } = extendedFixture();
    const run = (...args: string[]) => runCli(["tasks", "validate", pack, "--no-rules-check", "--repo", repo, "--test-command", TEST, "--json", ...args], { api });
    const skip = await run("--no-run");
    assert.deepEqual(JSON.parse(skip.out).validation[0].alternatives, [{ id: "other", status: "not_run" }]);
    const noReview = await run();
    assert.equal(noReview.code, 0, noReview.err);
    assert.equal(JSON.parse(noReview.out).tasks[0].validation.review.status, "not_run");
    writeFileSync(file, JSON.stringify(review));
    const valid = await run();
    assert.equal(valid.code, 0, valid.err);
    assert.deepEqual(JSON.parse(valid.out).tasks[0].validation, { id: "add-fix", status: "passed",
      alternatives: [{ id: "other", status: "passed" }], review: { ...review, source: "local" } });
    writeFileSync(alternative, patch.replace(/^index .*$/m, ""));
    const duplicate = await run();
    assert.equal(duplicate.code, 1, duplicate.err);
    assert.equal(JSON.parse(duplicate.out).tasks[0].validation.alternatives[0].status, "duplicate");
    // what a set from before still carries is not read: a case of no rule, and the files of earlier formats
    writeFileSync(alternative, other.replace("$2 + $1", "$2 * $1"));
    writeFileSync(join(task, "tests", "test", "Task_add_test.sh"), ". ./src/lib.sh\n[ \"$(add 2 3)\" = 5 ]\n");
    writeFileSync(join(task, "task.yaml"), readFileSync(join(task, "task.yaml"), "utf8").replace(/testArgs:.*\n/, ""));
    writeFileSync(join(task, "behavior-broken.patch"), "not a patch");
    const old = await run();
    assert.equal(old.code, 0, old.out + old.err);
    assert.equal(JSON.parse(old.out).tasks[0].validation.status, "passed");
    writeFileSync(file, JSON.stringify({ ...review, status: "uncertain" }));
    const uncertain = await run();
    assert.equal(uncertain.code, 0);
    assert.equal(JSON.parse(uncertain.out).tasks[0].validation.status, "uncertain");
    assert.equal(api.requests.length, 0);
    assert.equal(git(repo, "status", "--porcelain"), "");
  } finally { await api.stop(); }
});

test("tasks push rejects a missing, malformed or contradictory part and requires explicit consent", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack, file, review, alternative, patch, other } = extendedFixture();
    const opts = { api, configDir: signedIn(api.url) };
    const push = (...args: string[]) => runCli(["tasks", "push", pack, ...args], opts);
    const approved = () => push("--confirm-validation");
    assert.match((await push()).err, /reserves \$1.*--confirm-validation/);
    writeFileSync(file, JSON.stringify({ ...review, command: "untrusted" }));
    assert.match((await approved()).err, /review.json/);
    writeFileSync(file, JSON.stringify({ ...review, status: "contradiction" }));
    assert.match((await approved()).err, /contradiction/);
    const rejected = await runCli(["tasks", "validate", pack, "--no-run", "--no-rules-check"], opts);
    assert.equal(rejected.code, 1);
    assert.match(rejected.out, /contradiction/);
    writeFileSync(file, JSON.stringify(review));
    writeFileSync(alternative, patch);
    assert.match((await approved()).err, /duplicate/);
    writeFileSync(alternative, other.replace("b/src/lib.sh", "b/test/Convention_R1_word_test.sh"));
    assert.match((await approved()).err, /rule check/);
    rmSync(alternative);
    assert.match((await approved()).err, /alternatives\/: supply one to three patches/);
    writeFileSync(alternative, other);
    assert.equal(api.requests.length, 0);
    const path = "POST /v2/orgs/acme/skills/shell-math/task-sets/push";
    api.on(path, { json: { id: "p2", number: 2, status: "ready", meta: { validation: { tasks: [
      { id: "add-fix", status: "uncertain", alternatives: [], review: { ...review, status: "uncertain", source: "local" } },
    ] } } } });
    const ok = await approved();
    assert.equal(ok.code, 0, ok.err);
    assert.match(ok.out, /add-fix · uncertain.*Check zero/);
    assert.equal(api.requests[0]?.query.get("confirmValidation"), "true");
    assert.equal(api.requests[0]?.query.has("calibrate"), false);
    const untrusted = { ...review, evidence: "First\n::notice::forged\u001b[0m##[command]" };
    writeFileSync(file, JSON.stringify(untrusted));
    const local = await runCli(["tasks", "validate", pack, "--no-run", "--no-rules-check", "--json"], opts);
    assert.equal(JSON.parse(local.out).validation[0].review.evidence, untrusted.evidence);
    assert.doesNotMatch(local.err, /\n::notice|##\[|\u001b/);
  } finally { await api.stop(); }
});

test("missing tools and invalid alternatives cannot verify a task", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack, repo, alternative, other } = extendedFixture();
    const run = async (test = TEST) => {
      const result = await runCli(["tasks", "validate", pack, "--no-rules-check", "--repo", repo, "--test-command", test, "--json"], { api });
      assert.equal(result.code, 1, result.err);
      return JSON.parse(result.out).tasks[0].validation;
    };
    assert.equal((await run("exit 127")).status, "infra_error");
    writeFileSync(alternative, other.replace("echo 0", "echo 12"));
    assert.equal((await run()).alternatives[0].status, "invalid_patch");
    assert.equal(api.requests.length, 0);
  } finally { await api.stop(); }
});

test("extended validation: a rule's test that refuses the second solution, or passes on the unsolved project, refuses the task", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack, repo, task } = extendedFixture();
    const run = async () => JSON.parse((await runCli(["tasks", "validate", pack, "--no-rules-check", "--repo", repo, "--test-command", TEST, "--json"], { api })).out).tasks[0];
    const rule = join(task, "tests", "test", "Convention_R1_word_test.sh"), good = readFileSync(rule, "utf8");
    writeFileSync(rule, `${good.trim()} && grep -q '$1 + $2' src/lib.sh\n`);
    assert.match((await run()).reason, /^rule R1: t > Convention_R1_word_test refuses alternatives\/other\.patch, a correct solution that keeps the rule another way/);
    writeFileSync(rule, "exit 0\n");
    assert.match((await run()).reason, /^rule R1: its tests pass on the project without a solution/);
    writeFileSync(rule, good);
    assert.equal((await run()).status, "passed");
  } finally { await api.stop(); }
});

test("a rule checked by the agent's steps: tasks validate tries its check on its own records", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack } = fixture();
    const file = join(pack, "tasks.yaml"), top = readFileSync(file, "utf8");
    const run = async (pattern: string) => {
      writeFileSync(file, `${top}rules:\n  - { id: R5, text: Run the tests after the last change, testable: trajectory, check: { kind: command, pattern: "${pattern}", afterLastEdit: true },\n      steps: { kept: [["edit a.ts", "run npm test"], ["edit b.ts", "run npx vitest run"]], broken: ["run npm test", "edit a.ts"] } }\n`);
      return runCli(["tasks", "validate", pack, "--no-run", "--no-rules-check"], { api });
    };
    assert.equal((await run("npm test|vitest")).code, 0);
    const one = await run("npm test");
    assert.equal(one.code, 3);
    assert.match(one.out, /tasks\.yaml: rules: R5: steps\.kept 2 comes out broken, not kept/);
  } finally { await api.stop(); }
});

for (const kind of ["skill", "plugin"] as const) test(`first ${kind} eval: run the documented Developer commands on the default project`, async (t) => {
  // Nested node --test must run as a standalone CLI invocation.
  const context = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  t.after(() => { if (context !== undefined) process.env.NODE_TEST_CONTEXT = context; });
  const api = await new FakeApi().start();
  try {
    const { repo, pack, base } = fixture();
    const configDir = tempDir();
    const plugin = kind === "plugin";
    const docs = readFileSync(join(import.meta.dirname, "../../../site/src/content/docs/get-started", plugin ? "plugin.mdx" : "quickstart.mdx"), "utf8");
    const me = { user: { githubLogin: "ana" }, orgs: [{ name: "acme", role: "admin" }] };
    const skill = plugin ? "review-kit" : "db-migrations";
    const checkout = plugin ? join(repo, "plugins", skill) : repo;
    if (plugin) {
      mkdirSync(join(checkout, ".claude-plugin"), { recursive: true });
      writeFileSync(join(checkout, ".claude-plugin/plugin.json"), JSON.stringify({ name: skill }));
    }
    const dir = join(checkout, "skills", "db-migrations");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), "---\nname: db-migrations\ndescription: Migrations\n---\nCheck the input.\n");
    const root = "/v2/orgs/acme";
    const path = root + "/skills/" + skill;
    const project = "default";
    const ready = { id: "pk", project, number: 1, skill, taskCount: 3, status: "ready", verification: { status: "verified", tasks: [] }, sha256: "a".repeat(64), commit: base };
    const done = { id: "ev", project, skill, candidate: { version: 1 }, baseline: { kind: "none" }, status: "done",
      verdict: { verdict: "pass", reasons: [], exitCode: 0 }, commit: base, budgetUsd: 9 };
    api.on("POST /v2/auth/device", { json: { deviceCode: "device", userCode: "CODE", verificationUri: "https://github.com/login/device", interval: 1, expiresIn: 900 } })
      .on("POST /v2/auth/device/token", { json: { token: "orc_u_fixture", user: me.user } })
      .on("GET /v2/me", { json: me })
      .on("GET " + root + "/projects", { json: { items: [{ name: project, repo: "acme/math" }] } })
      .on("POST " + path + "/versions", r => {
        assert.equal(r.headers["x-assign-project"], project);
        assert.ok(r.body.length);
        return { json: { status: "created", version: { skill, version: 1, sha256: ready.sha256 } } };
      })
      .on("POST " + path + "/rules-check", { json: { tasks: {} } })
      .on("POST " + path + "/task-sets/push", r => {
        assert.equal(r.query.get("confirmValidation"), "true");
        const queued = { ...ready, status: "queued" };
        return { json: plugin ? { kind, taskSets: [{ ...queued, part: "db-migrations" }], unchanged: [] } : queued };
      })
      .on("GET " + root + "/task-sets/pk/events", (_r, res) => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.end(`id: 1\nevent: done\ndata: ${JSON.stringify(ready)}\n\n`);
      })
      .on("GET " + root + "/task-sets/pk", { json: ready })
      .on("POST " + path + "/evals", r => {
        assert.equal(api.find("POST " + path + "/task-sets/push").length, 1);
        const body = r.json as { limit: number; runs?: number; dryRun?: boolean };
        assert.equal(body.limit, 3);
        assert.equal(body.runs ?? 3, 3);
        assert.equal(Boolean(body.dryRun), api.find("POST " + path + "/evals").length === 1);
        return { json: { ...done, id: body.dryRun ? "" : "ev" } };
      })
      .on("GET " + path + "/evals", { json: { items: [done] } })
      .on("GET " + root + "/evals/ev", { json: done })
      .on("GET " + root + "/evals/ev/report", { json: plugin ? { plugin: { skills: [{ skill: "db-migrations", name: "db-migrations" }] } } : done });
    skillApi(api, { kind, name: skill, project, fresh: true });
    const commands = [...docs.matchAll(/```sh\n([\s\S]*?)\n```/g)].flatMap(m => m[1]!.replace(/\\\n +/g, " ").split("\n"));
    assert.equal(commands.shift(), "npm install -g @orcanaut/cli");
    let folder = "";
    for (const command of commands) {
      if (command.startsWith("tasks=")) {
        folder = command.slice(6);
        assert.equal(folder, `.orcanaut/tasks/${kind}/${skill}`);
        const target = plugin ? join(repo, folder, "skills/db-migrations") : join(repo, folder);
        // Stand in for the author's three local tasks using the tested patch fixture.
        for (const id of ["one", "two", "three"]) {
          cpSync(join(pack, "add-fix"), join(target, id), { recursive: true });
          const file = join(target, id, "task.yaml");
          writeFileSync(file, readFileSync(file, "utf8").replaceAll("add-fix", id).replace("word_test.sh", "word.test.cjs"));
          const checks = join(target, id, "tests", "test");
          rmSync(join(checks, "Convention_R1_word_test.sh"));
          writeFileSync(join(checks, "Convention_R1_word.test.cjs"), `
            const { execFileSync } = require("node:child_process");
            require("node:test")("Convention_R1_word", () => {
              execFileSync("sh", ["-c", '. ./src/lib.sh && [ "$(add x 3)" = NaN ]']);
            });
          `);
        }
        continue;
      }
      const [bin, ...args] = command.replace('"$tasks"', folder).replace('"$EVAL_ID"', "ev").split(/ +/);
      if (args.at(-2) === '"node') {
        assert.equal(args.splice(-2).join(" "), '"node --test"');
        args.push("node --test");
      }
      assert.equal(bin, "orcanaut");
      const result = await runCli(args, { api, configDir, deps: {
        cwd: repo, gitRepo: () => "acme/math", interactive: true, ask: async () => "yes",
      } });
      assert.equal(result.code, 0, command + "\n" + result.err + result.out);
    }
    assert.equal(api.find("POST " + path + "/evals").length, 2);
    assert.ok(api.find("GET " + root + "/evals/ev/report").length);
  } finally { await api.stop(); }
});
