// tasks pull: writes the current pack into the pack folder, never over local work and never outside the folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { Store } from "./config.js";
import { renameSync } from "node:fs";
import { badPath, replacePack } from "./pack-pull.js";
import { apiError, FakeApi, runCli, tempDir } from "./test/fake-api.js";

const C = "a".repeat(40);
const text = (path: string, content: string) => ({ path, encoding: "utf8" as const, content });
const DIFF = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n-a\n";
const FILES = [
  text("pack.yaml", `formatVersion: 1\nskill: retries\nkind: skill\nrepo: acme/shop\ncommit: ${C}\n`),
  text("retry-fetch/task.yaml", `id: retry-fetch\nbaseCommit: ${C}\nrules: [{ id: R1 }]\n`),
  text("retry-fetch/instruction.md", "Retry é.\r\n"),
  text("retry-fetch/solution.patch", `${DIFF}+b\n`),
  text("retry-fetch/rule-broken/R1.patch", `${DIFF}+c\n`),
  text("retry-fetch/alternatives/other.patch", `${DIFF}+d\n`),
  { path: "retry-fetch/tests/data.bin", encoding: "base64" as const, content: Buffer.from([0, 255, 1]).toString("base64") },
];
const answer = (o: object = {}) => ({ skill: "retries", kind: "skill", project: "shop", sha256: "f".repeat(64), packs: [{ id: "pk3", number: 3, part: null, source: "pushed", taskCount: 1, sha256: "e".repeat(64) }], files: FILES, ...o });
const ROUTE = "GET /v1/orgs/acme/skills/retries/pack/files";

function signedIn(url: string) {
  const dir = tempDir();
  const s = new Store(dir);
  s.saveCredentials({ token: "orc_u_secret", apiUrl: url });
  s.saveSettings({ org: "acme" });
  return dir;
}

async function setup(run: (x: { api: FakeApi; repo: string; dir: string; pull: (...args: string[]) => ReturnType<typeof runCli> }) => Promise<void>) {
  const api = await new FakeApi().start();
  try {
    api.on(ROUTE, { json: answer() });
    const repo = realpathSync(tempDir());
    execFileSync("git", ["init", "-q"], { cwd: repo });
    const configDir = signedIn(api.url);
        await run({ api, repo, dir: join(repo, ".orcanaut", "packs", "skill", "retries"), pull: (...args) => runCli(["tasks", "pull", "retries", ...args], { api, configDir, deps: { cwd: repo } }) });
  } finally { await api.stop(); }
}

test("tasks pull writes the pack to the checkout's pack folder; a second pull has nothing to write; tasks push sends the same files", () => setup(async ({ api, repo, dir, pull }) => {
  const r = await pull();
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^Task set 3 of retries, 1 task, is in .*\.orcanaut\/packs\/skill\/retries$/m);
  assert.match(r.out, /orcanaut tasks instructions retries --kind skill, then orcanaut tasks push \.orcanaut\/packs\/skill\/retries/);
  for (const f of FILES) assert.deepEqual(readFileSync(join(dir, f.path)), Buffer.from(f.content, f.encoding), f.path);
  assert.deepEqual(readdirSync(join(repo, ".orcanaut", "packs", "skill")), ["retries"]); // no temporary folder stays

  const again = await pull("--json");
  assert.equal(again.code, 0, again.err);
  assert.deepEqual({ ...JSON.parse(again.out), packs: undefined }, { skill: "retries", kind: "skill", project: "shop", packs: undefined, dir, files: FILES.length, tasks: 1, written: false });

  // the API keeps the pack when nothing changed: the push says so
  api.on("POST /v1/orgs/acme/skills/retries/packs/push", (req) => {
    const tar = gunzipSync(req.body);
    for (const f of FILES) assert.ok(tar.includes(Buffer.from(f.content, f.encoding)), f.path);
    return { status: 200, json: { id: "pk3", number: 3, project: "shop", status: "ready", source: "pushed", part: null, taskCount: 1, current: true } };
  });
  const configDir = signedIn(api.url);
    writeFileSync(join(dir, "retry-fetch", "tests", "a.test.ts"), "x");
  for (const wait of [[], ["--wait"]]) {
    const p = await runCli(["tasks", "push", dir, "--confirm-validation", ...wait], { api, configDir });
    assert.equal(p.code, 0, p.err);
    assert.match(p.out, /^Nothing changed since task set 3 of retries: it stays/);
  }
}));

test("tasks pull stops at local work; --replace takes a pack folder's place, and nothing else's", () => setup(async ({ repo, dir, pull }) => {
  mkdirSync(join(dir, "my-task"), { recursive: true });
  writeFileSync(join(dir, "pack.yaml"), "skill: retries\n");
  writeFileSync(join(dir, "my-task", "task.yaml"), "id: my-task\n");
  const stop = await pull();
  assert.equal(stop.code, 3);
  assert.match(stop.err, /has other content than task set 3 of retries: my-task\/task\.yaml, pack\.yaml, .* and 3 more\. Nothing was written\./);
  assert.match(stop.err, /--out <dir>.*--replace/);
  assert.equal(readFileSync(join(dir, "my-task", "task.yaml"), "utf8"), "id: my-task\n");
  assert.ok(!existsSync(join(dir, "retry-fetch")));

  const elsewhere = await pull("--out", "copy");
  assert.equal(elsewhere.code, 0, elsewhere.err);
  assert.ok(existsSync(join(repo, "copy", "retry-fetch", "task.yaml")));

  const replaced = await pull("--replace");
  assert.equal(replaced.code, 0, replaced.err);
  assert.deepEqual(readdirSync(dir).sort(), ["pack.yaml", "retry-fetch"]);

  // a folder that is not this skill's pack is never deleted
  mkdirSync(join(repo, "src"));
  writeFileSync(join(repo, "src", "a.ts"), "a");
  for (const out of ["src", "."]) {
    const no = await pull("--out", out, "--replace");
    assert.equal(no.code, 3, out);
    assert.match(no.err, /does not hold the tasks of retries, so --replace does not delete it/);
  }
  assert.equal(readFileSync(join(repo, "src", "a.ts"), "utf8"), "a");
}));

test("tasks pull writes only inside the pack folder: paths that lead out and links are refused", () => setup(async ({ api, repo, dir, pull }) => {
  for (const path of ["../evil", "a/../../evil", "/etc/evil", "a\\..\\evil", "C:/evil", "a//b", "./a", "", "t/.git/config", "t/.GIT/config", "a\0b"]) {
    assert.ok(badPath(path, dir), JSON.stringify(path));
    api.on(ROUTE, { json: answer({ files: [...FILES, text(path, "x")] }) });
    const r = await pull();
    assert.equal(r.code, 4, JSON.stringify(path));
    assert.match(r.err, /Nothing was written/);
  }
  assert.equal(badPath("retry-fetch/tests/..notes", dir), null);
  api.on(ROUTE, { json: answer({ skill: "../../../src" }) });
  assert.equal((await pull()).code, 4);
  assert.ok(!existsSync(join(repo, ".orcanaut")));

  // a link on the way to the folder, the folder itself a link, a link in it
  api.on(ROUTE, { json: answer() });
  const outside = realpathSync(tempDir());
  symlinkSync(outside, join(repo, ".orcanaut"));
  const link = await pull();
  assert.equal(link.code, 3);
  assert.match(link.err, /\.orcanaut is a symbolic link/);
  symlinkSync(outside, join(repo, "out"));
  assert.match((await pull("--out", "out")).err, /out is a symbolic link/);
  assert.deepEqual(readdirSync(outside), []);
  mkdirSync(join(repo, "copy"));
  symlinkSync(outside, join(repo, "copy", "x"));
  assert.match((await pull("--out", "copy", "--replace")).err, /x is a symbolic link/);
}));

test("tasks pull without tasks says how to write them", () => setup(async ({ api, pull }) => {
  api.on(ROUTE, apiError(404, "not_found", "retries has no tasks yet on project shop, so there is no pack to pull"));
  const r = await pull();
  assert.equal(r.code, 3);
  assert.match(r.err, /no pack to pull\. To write tasks: orcanaut tasks instructions retries --kind/);
}));

test("a failed install restores the original or reports and keeps its backup", () => {
  for (const failRestore of [false, true]) {
    const dir = tempDir(), next = tempDir(), old = tempDir();
    const bytes = Buffer.from([255, 0, 3]);
    writeFileSync(join(dir, "pack.yaml"), bytes);
    const backup = join(old, "pack");
    assert.throws(() => replacePack(dir, next, old, (from, to) => {
      if (from === next || (failRestore && from === backup)) throw Error("move failed");
      renameSync(from, to);
    }), (e: Error) => failRestore ? e.message.includes(backup) : e.message === "move failed");
    assert.deepEqual(readFileSync(join(failRestore ? backup : dir, "pack.yaml")), bytes);
    assert.equal(existsSync(old), failRestore);
  }
});
