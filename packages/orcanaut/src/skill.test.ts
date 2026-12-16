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
