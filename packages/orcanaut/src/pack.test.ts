// pack spec, validate (with a tiny fixture repository: one good task, one whose tests already pass), push.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { Store } from "./config.js";
import { checkPackFiles, PACK_SCHEMA } from "./pack-format.js";
import { FakeApi, runCli, tempDir } from "./test/fake-api.js";

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();

/**
 * A repo whose `add` is wrong, its test runner (every test/*.sh, or the ones given, one JUnit case per file, written to
 * the path in its first argument), and a pack: add-fix (valid: add adds, and rule R1, NaN for a word, has its own
 * test; the rule-broken answer only adds), already-ok (its tests pass without the change).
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
  writeFileSync(join(pack, "pack.yaml"), `formatVersion: 1\nskill: shell-math\nrepo: acme/math\ncommit: ${base}\nsource: authored\n`);
  const task = (id: string, tests: Record<string, string>) => {
    mkdirSync(join(pack, id, "tests", "test"), { recursive: true });
    mkdirSync(join(pack, id, "rule-broken"));
    writeFileSync(join(pack, id, "task.yaml"), `id: ${id}\ntitle: ${id}\ndifficulty: easy\nbaseCommit: ${base}\ntestArgs: [${Object.keys(tests).map((f) => `test/${f}`).join(", ")}]\nrules: [{ id: R1, text: add says NaN for a word }]\n`);
    writeFileSync(join(pack, id, "instruction.md"), "Make add add.\n");
    writeFileSync(join(pack, id, "solution.patch"), patch);
    writeFileSync(join(pack, id, "rule-broken", "R1.patch"), broken);
    for (const [f, body] of Object.entries(tests)) writeFileSync(join(pack, id, "tests", "test", f), body);
  };
  task("add-fix", { "Task_add_test.sh": ". ./src/lib.sh\n[ \"$(add 2 3)\" = 5 ]\n", "Convention_R1_word_test.sh": ". ./src/lib.sh\n[ \"$(add x 3)\" = NaN ]\n" });
  task("already-ok", { "mul2_test.sh": ". ./src/lib.sh\n[ \"$(mul 2 2)\" = 4 ]\n" });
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

test("pack spec prints the layout and the schema; --json the schema alone, the same as the format the CLI checks with", async () => {
  const api = await new FakeApi().start();
  try {
    const r = await runCli(["pack", "spec"], { api });
    assert.equal(r.code, 0);
    assert.match(r.out, /pack\.yaml +manifest: formatVersion 1, skill, repo/);
    assert.match(r.out, /solution\.patch/);
    const j = await runCli(["pack", "spec", "--json"], { api });
    assert.deepEqual(JSON.parse(j.out), JSON.parse(JSON.stringify(PACK_SCHEMA)));
    assert.equal(api.requests.length, 0);
    // the docs site publishes the same schema
    const published = join(import.meta.dirname, "../../../site/public/schemas/task-pack-v1.json");
    assert.deepEqual(JSON.parse(readFileSync(published, "utf8")), JSON.parse(j.out));
  } finally { await api.stop(); }
});

test("pack validate: the format first, every problem by file (exit 3)", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack } = fixture();
    writeFileSync(join(pack, "add-fix", "task.yaml"), "id: other\nbaseCommit: nope\n");
    const r = await runCli(["pack", "validate", pack, "--no-run"], { api });
    assert.equal(r.code, 3);
    assert.match(r.out, /add-fix\/task\.yaml: baseCommit: "nope" does not match/);
    assert.match(r.out, /add-fix\/task\.yaml: id is other, but the folder is add-fix/);
    assert.equal(checkPackFiles(new Map([["pack.yaml", "formatVersion: 1\n"]])).errors.some((e) => /skill: required/.test(e)), true);
  } finally { await api.stop(); }
});

test("pack validate runs every task in a temporary worktree: a good task passes, one whose tests pass without the solution fails (exit 1); the working tree is untouched", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    writeFileSync(join(repo, "notes.txt"), "uncommitted work\n");
    const before = execFileSync("git", ["status", "--porcelain"], { cwd: repo, encoding: "utf8" });
    const r = await runCli(["pack", "validate", pack, "--repo", repo, "--test-command", TEST], { api });
    assert.equal(r.code, 1, r.out + r.err);
    assert.match(r.out, /Format: ok \(formatVersion 1, skill shell-math, 2 tasks\)/);
    assert.match(r.out, /PASS {2}add-fix .*fails without the solution, passes with it; each rule-broken answer fails its rule's tests \(R1: [\d.]+s\)/);
    assert.match(r.out, /Rule-broken answers \(check V4\): 1 rule of 1 task, [\d.]+s of the check's [\d.]+s \(on this machine: no credits\)/);
    assert.match(r.out, /FAIL {2}already-ok .*the hidden tests pass without the solution/);
    assert.match(r.out, /1 of 2 tasks failed the check/);
    assert.equal(execFileSync("git", ["status", "--porcelain"], { cwd: repo, encoding: "utf8" }), before);
    assert.equal(readFileSync(join(repo, "src", "lib.sh"), "utf8").startsWith("add() { echo 0; }"), true);
    assert.equal(execFileSync("git", ["worktree", "list"], { cwd: repo, encoding: "utf8" }).trim().split("\n").length, 1);
    assert.equal(api.requests.length, 0);

    // only the good task, as JSON: exit 0
    const j = await runCli(["pack", "validate", pack, "--repo", repo, "--test-command", TEST, "--task", "add-fix", "--json"], { api });
    assert.equal(j.code, 0, j.out + j.err);
    const out = JSON.parse(j.out) as { ok: boolean; tasks: { id: string; status: string; ruleBroken?: { rules: string[] } }[]; ruleBroken: { tasks: number; rules: number } };
    assert.deepEqual(out.tasks.map((t) => [t.id, t.status, t.ruleBroken?.rules]), [["add-fix", "passed", ["R1"]]]);
    assert.deepEqual([out.ruleBroken.tasks, out.ruleBroken.rules], [1, 1]);
  } finally { await api.stop(); }
});

test("pack validate takes the test command from the project's settings; a commit without AGENTS.md or not in the repo is refused", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack } = fixture();
    api.on("GET /v1/orgs/acme/projects", { json: { items: [{ name: "math", repo: "acme/math" }], nextCursor: null } })
      .on("GET /v1/orgs/acme/projects/math/settings", { json: { version: 4, tests: { command: TEST } } });
    const r = await runCli(["pack", "validate", pack, "--repo", repo, "--task", "add-fix"], { api, configDir: signedIn(api.url) });
    assert.equal(r.code, 0, r.out + r.err);
    assert.match(r.out, /Test command of project math \(settings v4\): sh run-tests\.sh \/logs\/verifier\/junit\.xml/);
    assert.equal(api.find("GET /v1/orgs/acme/projects")[0]!.query.get("repo"), "acme/math");

    writeFileSync(join(pack, "add-fix", "task.yaml"), `id: add-fix\nbaseCommit: ${"f".repeat(40)}\nrules: [{ id: R1 }]\n`);
    const missing = await runCli(["pack", "validate", pack, "--repo", repo, "--test-command", "true", "--task", "add-fix"], { api });
    assert.equal(missing.code, 3);
    assert.match(missing.out, /commit ffffffffff is not in/);
  } finally { await api.stop(); }
});

test("pack push uploads the folder as a gzipped tar; --wait follows the verification and prints every task's outcome", async () => {
  const api = await new FakeApi().start();
  try {
    const { pack } = fixture();
    const queued = { id: "pk7", number: 7, project: "math", skill: "shell-math", source: "pushed", origin: "pushed from the CLI", status: "queued", commit: "a".repeat(40), sha256: null, taskCount: 2,
      verification: { status: "unverified", tasks: null }, createdAt: "2026-12-18T10:00:00Z", webUrl: "https://cloud.example/acme/skills/shell-math" };
    const failed = { ...queued, status: "error", error: "1 of 2 task(s) failed verification",
      verification: { status: "failed", tasks: [{ id: "add-fix", status: "passed" }, { id: "already-ok", status: "failed", reason: "the tests pass without the change" }] } };
    api.on("POST /v1/orgs/acme/skills/shell-math/packs/push", { status: 202, json: queued })
      .on("GET /v1/orgs/acme/packs/pk7/events", (_r, res) => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(`id: 1\nevent: progress\ndata: ${JSON.stringify({ phase: "pack", step: "verifying", message: "Verifying pushed pack 7" })}\n\n`);
        res.end(`id: 2\nevent: done\ndata: ${JSON.stringify(failed)}\n\n`);
      })
      .on("GET /v1/orgs/acme/packs/pk7", { json: failed });
    const cfg = signedIn(api.url);
    const r = await runCli(["pack", "push", pack, "--skill", "shell-math"], { api, configDir: cfg });
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Pack 7 of shell-math pushed to project math: 2 tasks on commit aaaaaaa, unverified/);
    const req = api.find("POST /v1/orgs/acme/skills/shell-math/packs/push")[0]!;
    assert.equal(req.headers["content-type"], "application/gzip");
    const tar = gunzipSync(req.body).toString("latin1");
    for (const f of ["pack.yaml", "add-fix/task.yaml", "add-fix/tests/test/Task_add_test.sh", "add-fix/rule-broken/R1.patch", "already-ok/solution.patch"]) assert.ok(tar.includes(f), f);

    const w = await runCli(["pack", "push", pack, "--skill", "shell-math", "--wait", "--calibrate"], { api, configDir: cfg });
    assert.equal(w.code, 1, w.err);
    assert.match(w.err, /Verifying pushed pack 7/);
    assert.equal(api.find("POST /v1/orgs/acme/skills/shell-math/packs/push")[1]!.query.get("calibrate"), "true");
    assert.match(w.out, /Pack 7 failed verification: 1 of 2 task\(s\) failed verification/);
    assert.match(w.out, /FAIL {2}already-ok {2}the tests pass without the change/);

    // verified: the line shows what the rule-broken answers (check V4) took of the sandbox cost
    const ready = { ...queued, status: "ready", sha256: "d".repeat(64), usage: { totalUsd: 0.12 },
      verification: { status: "verified", tasks: [], ruleBroken: { tasks: 2, rules: 3, seconds: 41.5, usd: 0.03 } } };
    api.on("GET /v1/orgs/acme/packs/pk7/events", (_r, res) => { res.writeHead(200, { "content-type": "text/event-stream" }); res.end(`id: 1\nevent: done\ndata: ${JSON.stringify(ready)}\n\n`); })
      .on("GET /v1/orgs/acme/packs/pk7", { json: ready });
    const ok = await runCli(["pack", "push", pack, "--skill", "shell-math", "--wait"], { api, configDir: cfg });
    assert.equal(ok.code, 0, ok.err);
    assert.match(ok.out, /Pack 7 is verified: 2 tasks, SHA-256 dddddddddddd, \$0\.12 of sandbox time \(rule-broken answers: 3 rules, 41\.5s, \$0\.03 of it\)/);

    // the wrong skill never reaches the API
    const bad = await runCli(["pack", "push", pack, "--skill", "other"], { api, configDir: cfg });
    assert.equal(bad.code, 3);
    assert.match(bad.err, /skill is shell-math, but the pack is pushed for skill other/);
    assert.equal(api.find("POST /v1/orgs/acme/skills/other/packs/push").length, 0);
  } finally { await api.stop(); }
});

test("pack show: a pushed pack's origin and verification, one being verified, one whose check failed", async () => {
  const api = await new FakeApi().start();
  try {
    const base = { project: "math", skill: "shell-math", source: "pushed", commit: "b".repeat(40), sha256: "c".repeat(64), taskCount: 1, createdAt: "2026-12-18T10:00:00Z" };
    api.on("GET /v1/orgs/acme/skills/shell-math/pack", { json: { project: "math",
      current: { ...base, id: "p1", number: 1, status: "ready", verification: { status: "verified" }, tasks: [{ id: "add-fix", title: "Fix add" }] },
      inProgress: { ...base, id: "p3", number: 3, status: "generating", verification: { status: "unverified" } },
      failed: { ...base, id: "p2", number: 2, status: "error", verification: { status: "failed", tasks: [{ id: "x", status: "failed", reason: "the reference solution does not apply" }] } } } });
    const r = await runCli(["pack", "show", "--skill", "shell-math"], { api, configDir: signedIn(api.url) });
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /Pack 1 of shell-math on project math: 1 task, pushed from the CLI on commit bbbbbbb, .*, verified/);
    assert.match(r.out, /Pack 3, pushed from the CLI on commit bbbbbbb, is unverified/);
    assert.match(r.out, /Pack 2, pushed from the CLI .*: verification failed; evals refuse it/);
    assert.match(r.out, /FAIL {2}x {2}the reference solution does not apply/);
    assert.ok(!existsSync(join(tempDir(), "nothing")));
  } finally { await api.stop(); }
});

test("pack show: the first pushed pack, still being verified, is not called a missing pack", async () => {
  const api = await new FakeApi().start();
  try {
    api.on("GET /v1/orgs/acme/skills/shell-math/pack", { json: { project: "math", current: null,
      inProgress: { id: "p1", number: 1, project: "math", skill: "shell-math", source: "pushed", status: "verifying", commit: "b".repeat(40), createdAt: "2026-12-18T10:00:00Z", verification: { status: "unverified" } } } });
    const r = await runCli(["pack", "show", "--skill", "shell-math"], { api, configDir: signedIn(api.url) });
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /shell-math has no verified pack on project math yet\./);
    assert.doesNotMatch(r.out, /first eval makes one/);
    assert.match(r.out, /Pack 1, pushed from the CLI on commit bbbbbbb, is unverified/);
  } finally { await api.stop(); }
});

test("pack validate, check V4: a rule-broken answer the rule's tests cannot see, or one that breaks the task's tests too, fails the task", async () => {
  const api = await new FakeApi().start();
  try {
    const { repo, pack, patch } = fixture();
    const v = () => runCli(["pack", "validate", pack, "--repo", repo, "--test-command", TEST, "--task", "add-fix"], { api });
    // the same behaviour as the reference solution: the rule's test passes, so it cannot see the rule
    writeFileSync(join(pack, "add-fix", "rule-broken", "R1.patch"), patch.replace("esac; }", "esac; } # R1 kept"));
    const blind = await v();
    assert.equal(blind.code, 1, blind.out + blind.err);
    assert.match(blind.out, /FAIL {2}add-fix .*rule R1: its tests pass with the rule broken \(rule-broken\/R1\.patch\), so they cannot see the rule/);
    // breaks the work too: the task's test fails with it
    writeFileSync(join(pack, "add-fix", "rule-broken", "R1.patch"), patch.replace("echo NaN", "echo 0").replace("echo $(($1 + $2))", "echo 1"));
    const leaky = await v();
    assert.match(leaky.out, /rule R1: with the rule broken \(rule-broken\/R1\.patch\) other tests fail too: t > Task_add_test/);
    // a test command without a JUnit report cannot tell the rule's tests apart
    writeFileSync(join(pack, "add-fix", "rule-broken", "R1.patch"), patch.replace("echo NaN", "echo 0"));
    const nojunit = await runCli(["pack", "validate", pack, "--repo", repo, "--test-command", "sh run-tests.sh /tmp/elsewhere-$$.xml", "--task", "add-fix"], { api });
    assert.match(nojunit.out, /rule R1: the test command wrote no JUnit report to \/logs\/verifier\/junit\.xml/);
    // format: a task without rules is refused before anything runs
    writeFileSync(join(pack, "add-fix", "task.yaml"), readFileSync(join(pack, "add-fix", "task.yaml"), "utf8").replace(/rules:.*\n/, ""));
    const none = await runCli(["pack", "validate", pack, "--no-run"], { api });
    assert.equal(none.code, 3);
    assert.match(none.out, /add-fix\/task\.yaml: rules: required/);
    assert.match(none.out, /add-fix\/rule-broken\/R1\.patch: no rule of task\.yaml's rules has this file/);
  } finally { await api.stop(); }
});
