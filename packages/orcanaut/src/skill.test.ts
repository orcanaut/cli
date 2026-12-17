import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hashFiles, listFiles, parseFrontmatter, readSkill, tarGz } from "./skill.js";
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

test("hash: the API's skill digest (sorted per level, path\\0bytes\\0)", () => {
  // Known digest for this folder, computed by hand with the API's algorithm.
  const files = [{ path: "b.txt", data: Buffer.from("B") }, { path: "a/x.md", data: Buffer.from("X") }];
  const expected = createHash("sha256").update("a/x.md\0").update("X").update("\0").update("b.txt\0").update("B").update("\0").digest("hex");
  assert.equal(hashFiles(files), expected);
  assert.equal(hashFiles([...files].reverse()), expected);
});

test("tar.gz: system tar unpacks the same files, long paths included", () => {
  const long = `${"d".repeat(120)}/${"e".repeat(90)}/file.md`;
  const dir = skillDir({ "SKILL.md": SKILL, "scripts/run.sh": "echo hi\n", [long]: "deep" });
  const files = listFiles(dir);
  const out = tempDir();
  const gz = join(tempDir(), "s.tar.gz");
  writeFileSync(gz, tarGz(files));
  const r = spawnSync("tar", ["-xzf", gz, "-C", out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(hashFiles(listFiles(out)), hashFiles(files));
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
