import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { truncateSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readPackFolder } from "./pack-check.js";
import { uploadReader, collectFiles, hashFiles, parseFrontmatter, readPlugin, leftOutHeader, readSkill, tarGz } from "./skill.js";
import { tempDir } from "./test/fake-api.js";
import { ExitError } from "./errors.js";

const SKILL = "---\nname: db-migrations\ndescription: Writes safe database migrations\n---\n# Body\n";

function skillDir(files: Record<string, string>, name = "db-migrations") {
  const dir = join(tempDir(), name);
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(join(dir, p, ".."), { recursive: true });
    writeFileSync(join(dir, p), c);
  }
  return dir;
}

test("frontmatter: plain, quoted and folded values", () => {
  assert.deepEqual(parseFrontmatter(SKILL), { name: "db-migrations", description: "Writes safe database migrations" });
  assert.deepEqual(parseFrontmatter("---\nname: 'x'\ndescription: >\n  one\n  two\n---\n"), { name: "x", description: "one two" });
  assert.equal(parseFrontmatter("# no frontmatter"), null);
});

const filesOf = (o: Record<string, string>) => Object.entries(o).map(([path, x]) => ({ path, data: Buffer.from(x) }));

test("hash: the value the API's own test has for these files, whatever their order", () => {
  const files = filesOf({ "SKILL.md": "---\nname: retries\ndescription: Retry flaky calls\n---\n# Retries\n", "scripts/run.sh": "echo hi\n", "B/a.txt": "x", "a.md": "y" });
  for (const f of [files, [...files].reverse()]) assert.equal(hashFiles(f), "bedc9fb3fd7ecdaec3e0ddb1d2134cfa1693bcc3880c42f9210f46457289875a");
});

test("hash: other files, another hash", () => {
  assert.notEqual(hashFiles(filesOf({ a: "x\0b\0y" })), hashFiles(filesOf({ a: "x", b: "y" })));
  assert.notEqual(hashFiles(filesOf({ ab: "c" })), hashFiles(filesOf({ a: "bc" })));
});

test("hash: the same on a computer in Czech, which sorts ch after h", () => {
  const files = filesOf({ "checks.md": "x", "cleanup.md": "x", "examples.md": "x", "helpers.md": "x" });
  const here = hashFiles(files), real = String.prototype.localeCompare;
  assert.equal(files.map((f) => f.path).sort((a, b) => a.localeCompare(b, "cs")).at(-1), "checks.md");
  String.prototype.localeCompare = function (b: string) { return real.call(this, b, "cs"); };
  try { assert.equal(hashFiles(files), here); } finally { String.prototype.localeCompare = real; }
});

test("tar.gz: system tar unpacks the same files, long paths included", () => {
  const long = `${"d".repeat(120)}/${"e".repeat(90)}/file.md`;
  const dir = skillDir({ "SKILL.md": SKILL, "scripts/run.sh": "echo hi\n", [long]: "deep" });
  const files = collectFiles(dir).files;
  const out = tempDir();
  const gz = join(tempDir(), "s.tar.gz");
  writeFileSync(gz, tarGz(files));
  const r = spawnSync("tar", ["-xzf", gz, "-C", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(hashFiles(collectFiles(out).files), hashFiles(files));
});

test("readSkill checks SKILL.md, the name and links", () => {
  const ok = readSkill(skillDir({ "SKILL.md": SKILL }));
  assert.equal(ok.name, "db-migrations");
  assert.match(ok.sha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(ok.warnings, []);

  assert.throws(() => readSkill(skillDir({ "README.md": "x" })), /no SKILL\.md/);
  assert.throws(() => readSkill(skillDir({ "SKILL.md": "---\nname: Bad_Name\ndescription: d\n---\n" })), /not allowed/);
  assert.throws(() => readSkill(skillDir({ "SKILL.md": "---\nname: x\n---\n" })), /no description/);
  assert.equal(readSkill(skillDir({ "SKILL.md": SKILL }), "other-name").name, "other-name");
  assert.match(readSkill(skillDir({ "SKILL.md": SKILL }, "folder")).warnings[0]!, /folder name/);

  const dir = skillDir({ "SKILL.md": SKILL });
  symlinkSync("SKILL.md", join(dir, "link.md"));
  assert.throws(() => readSkill(dir), (e: unknown) => e instanceof ExitError && e.code === 3 && /symbolic link/.test(e.message));
});

test("push leaves out .git, node_modules, OS junk and secrets by default; SKILL.md always stays", () => {
  const dir = skillDir({
    "SKILL.md": SKILL, "scripts/run.sh": "echo hi\n", ".env": "SECRET=1", ".env.local": "X=1", ".env.example": "X=",
    ".git/config": "[core]", "node_modules/x/i.js": "x", ".DS_Store": "junk", "sub/.DS_Store": "junk",
    "keys/server.pem": "-----BEGIN", ".npmrc": "//registry/:_authToken=x", ".gitignore": "",
  });
  symlinkSync("../x", join(dir, "node_modules", "link")); // a symlink in an ignored folder is not refused
  const s = readSkill(dir);
  assert.deepEqual(s.files.map((f) => f.path).sort(), [".env.example", ".gitignore", "SKILL.md", "scripts/run.sh"]);
  assert.deepEqual(s.ignored.sort(), [".DS_Store", ".env", ".env.local", ".git/", ".npmrc", "keys/server.pem", "node_modules/", "sub/.DS_Store"]);
  assert.equal(s.sha256, hashFiles(s.files));
});

test("push respects .gitignore at any level and .orcanautignore, with negation", () => {
  const dir = skillDir({
    "SKILL.md": SKILL,
    ".gitignore": "# comment\n*.log\n/build/\ncache\n!keep.log\n",
    ".orcanautignore": "drafts/**\n!.env.example\nSKILL.md\n",
    "a.log": "x", "keep.log": "k", "build/out.js": "x", "src/build/kept.js": "y", "src/cache": "c",
    "drafts/one/two.md": "d", "docs/.gitignore": "secret.md\n/local.md\n", "docs/secret.md": "s", "docs/local.md": "l",
    "docs/deep/local.md": "kept", "docs/deep/secret.md": "s",
  });
  const s = readSkill(dir);
  assert.deepEqual(s.files.map((f) => f.path).sort(), [
    ".gitignore", ".orcanautignore", "SKILL.md", "docs/.gitignore", "docs/deep/local.md", "keep.log", "src/build/kept.js",
  ]);
  assert.ok(s.ignored.includes("build/"));
  assert.ok(s.ignored.includes("docs/deep/secret.md"));
});

const md = (name: string) => `---\nname: ${name}\ndescription: ${name} things\n---\n`;
const PLUGIN = {
  ".claude-plugin/plugin.json": JSON.stringify({ name: "acme-tools" }),
  "skills/migrations/SKILL.md": md("migrations"),
  "skills/schema-docs/SKILL.md": md("schema-docs"),
  "hooks/hooks.json": "{}",
};

test("readPlugin: a manifest, its name, and skills with descriptions; the manifest stays even when ignored", () => {
  const dir = skillDir({ ...PLUGIN, ".gitignore": ".claude-plugin/\n" }, "acme-tools");
  const p = readPlugin(dir);
  assert.equal(p.name, "acme-tools");
  assert.ok(p.files.some((f) => f.path === ".claude-plugin/plugin.json"));
  assert.equal(readPlugin(dir, "other").name, "other");
  assert.match(readPlugin(dir, "other").warnings[0]!, /differs from the name in \.claude-plugin\/plugin\.json/);
  // a root plugin.json and skill folders the manifest adds
  assert.equal(readPlugin(skillDir({ "plugin.json": JSON.stringify({ name: "x", skills: "./extra/" }), "extra/one/SKILL.md": md("one") })).name, "x");
});

test("readPlugin refuses what is not a plugin, with a message that says what to do", () => {
  assert.throws(() => readPlugin(skillDir({ "SKILL.md": md("solo") })), /declared a plugin, but has no plugin manifest \(\.claude-plugin\/plugin\.json\); to push a single skill, use --kind skill/);
  assert.throws(() => readPlugin(skillDir({ ".claude-plugin/plugin.json": "[1]", "skills/a/SKILL.md": md("a") })), /not a JSON object/);
  assert.throws(() => readPlugin(skillDir({ ".claude-plugin/plugin.json": "{\"name\":\"x\"}", "agents/a.md": "x" })), /no skills/);
  assert.throws(() => readPlugin(skillDir({ ".claude-plugin/plugin.json": "{\"name\":\"x\"}", "skills/a/SKILL.md": "---\nname: a\n---\n" })), /skills\/a\/SKILL\.md frontmatter has no description/);
  assert.throws(() => readPlugin(skillDir({ ".claude-plugin/plugin.json": "{}", "skills/a/SKILL.md": md("a") })), /has no name; add one or pass --name/);
  assert.throws(() => readPlugin(skillDir({ ".claude-plugin/plugin.json": "{\"name\":\"Bad_Name\"}", "skills/a/SKILL.md": md("a") })), /Plugin name "Bad_Name" is not allowed/);
});

test("readSkill on a plugin folder points to --kind plugin", () => {
  assert.throws(() => readSkill(skillDir(PLUGIN)), /no SKILL\.md at the top, but a plugin manifest \(\.claude-plugin\/plugin\.json\); to push a plugin, use --kind plugin/);
});

test("leftOutHeader: at most 50 names and 4 KB; nothing left out, no header", () => {
  assert.equal(leftOutHeader([]), undefined);
  const parse = (h?: string) => JSON.parse(decodeURIComponent(h!)) as { count: number; paths: string[] };
  const many = parse(leftOutHeader(Array.from({ length: 70 }, (_, i) => `f${i}`)));
  assert.equal(many.count, 70);
  assert.equal(many.paths.length, 50);
  const long = leftOutHeader(Array.from({ length: 40 }, (_, i) => `ž${i}`.repeat(40)))!;
  assert.ok(long.length <= 4096);
  assert.match(long, /^[\x21-\x7e]+$/);
  assert.equal(parse(long).count, 40);
});

test("skill, plugin and pack walks stop on the first file over either limit", () => {
  const dir = skillDir({ a: "é", "b/c": "b", z: "" });
  for (const walk of [
    (read: ReturnType<typeof uploadReader>) => collectFiles(dir, [], read).files,
    (read: ReturnType<typeof uploadReader>) => readPackFolder(dir, read),
  ]) {
    assert.equal(walk(uploadReader(3, 3)).length, 3);
    for (const [bytes, count] of [[2, 3], [3, 1]] as const) {
      const read = uploadReader(bytes, count);
      const attempted: string[] = [];
      assert.throws(() => walk(path => {
        attempted.push(path);
        return read(path);
      }), (e: unknown) => e instanceof ExitError && e.code === 3 && (count === 1 ? /1 files/ : /remaining 0 bytes/).test(e.message));
      assert.deepEqual(attempted, [join(dir, "a"), join(dir, "b/c")]);
    }
  }
});

test("oversized SKILL.md, plugin manifest and ignore files are rejected before parsing", () => {
  for (const file of ["SKILL.md", ".claude-plugin/plugin.json", ".gitignore"]) {
    const dir = skillDir({ "SKILL.md": SKILL, [file]: "" });
    truncateSync(join(dir, file), 50 * 1024 * 1024 + 1);
    assert.throws(() => file.endsWith(".json") ? readPlugin(dir) : readSkill(dir),
      (e: unknown) => e instanceof ExitError && e.code === 3 && /50 MiB/.test(e.message));
  }
});
