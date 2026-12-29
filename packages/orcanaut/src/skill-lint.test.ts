import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readFolder } from "./skill.js";
import { lintSkills, LintError } from "./skill-lint.js";
import { SPEC_CASES } from "./test/agent-skills/cases.js";
import { tempDir } from "./test/fake-api.js";

const readSkill = (dir: string, name?: string) => readFolder(dir, "skill", name);
const readPlugin = (dir: string, name?: string) => readFolder(dir, "plugin", name);

function folder(files: Record<string, string>, name = "demo") {
  const dir = join(tempDir(), name);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

interface Fixture {
  id: string; kind: string; files: Record<string, string>;
  checked: number; errors: string[]; warnings: string[];
}

// Public API examples. The server has no root folder name.
const fixtures: Fixture[] = JSON.parse(readFileSync(new URL("../src/test/lint-fixtures.json", import.meta.url), "utf8"));
for (const fixture of fixtures) test("push lint contract: " + fixture.id, () => {
  function run() {
    if (fixture.kind === "skill") {
      const files = new Map(Object.entries(fixture.files).map(([p, text]) => [p, Buffer.from(text)]));
      return lintSkills(files, ["SKILL.md"]).lint;
    }
    try { return readPlugin(folder(fixture.files)).lint; }
    catch (e) { if (e instanceof LintError) return e.lint; throw e; }
  }
  const lint = run();
  assert.equal(lint.checked, fixture.checked);
  for (const severity of ["error", "warning"] as const) {
    assert.deepEqual(lint.issues.filter(i => i.severity === severity).map(i => i.code), severity === "error" ? fixture.errors : fixture.warnings);
  }
});

const md = (body: string, name = "demo") => `---\nname: ${name}\ndescription: Convert lists to tables.\n---\n${body}`;

for (const c of SPEC_CASES) test("Agent Skills: " + c.id, () => {
  const files = new Map(Object.entries(c.files).map(([p, text]) => [p, Buffer.from(text)]));
  const { issues } = lintSkills(files, ["SKILL.md"], c.folder).lint;
  const codes = (severity: string) => issues.filter(i => i.severity === severity).map(i => i.code);
  assert.deepEqual({ errors: codes("error"), warnings: codes("warning") }, { errors: c.errors, warnings: c.warnings ?? [] });
});

test("push checks the skill's own folder, also with --name", () => {
  const dir = folder({ "SKILL.md": md("") }, "other");
  assert.throws(() => readSkill(dir), /folder_mismatch/);
  assert.throws(() => readSkill(dir, "alias"), /folder_mismatch/);
});

test("a name allows 64 characters, in the file and in Orcanaut", () => {
  const name = "x".repeat(64);
  const dir = folder({ "SKILL.md": md("", name) }, name);
  assert.equal(readSkill(dir).name, name);
  assert.throws(() => readSkill(dir, name + "a"), /--name .*64/);
  assert.deepEqual(readSkill(dir, "alias").lint.issues, []);
  assert.throws(() => readSkill(folder({ "SKILL.md": md("", name + "a") }), "alias"), /invalid_name/);
});

test("physical lines, links relative to the upload, ignored scripts and examples", () => {
  const dir = folder({
    "SKILL.md": md([
      "[local](guide%20one.md#start) [web](https://example.com/scripts/a) [dir](assets/)",
      "[script](scripts/ignored.sh)", "`bash ./scripts/ignored.sh`", "[other](../private-file.md)",
      "```markdown", "[missing](example.md)", "python scripts/example.py", "```",
      "~~~bash", "node scripts/run.js", "~~~", "`[example](absent)`",
    ].join("\r\n") + "\n".repeat(485)),
    "guide one.md": "", "scripts/ignored.sh": "", "scripts/run.js": "", "assets/a": "",
    ".orcanautignore": "scripts/ignored.sh",
  });
  const result = readSkill(dir, "demo");
  assert.deepEqual(result.lint.issues.map(i => [i.code, i.line]), [["missing_script", 6], ["missing_script", 7], ["missing_link", 8]]);
  assert.doesNotMatch(JSON.stringify(result.lint), /private-file/);
  writeFileSync(join(dir, "SKILL.md"), md("\n".repeat(497)));
  assert.equal(readSkill(dir).lint.issues[0].line, 501);
});

test("YAML type checks include keys, Unicode lengths, client extensions and block scalars", () => {
  const skill = (n: number) => folder({ "SKILL.md": `\uFEFF---\r\nname: demo\ndescription: |-\n  ${"🪸".repeat(n)}\ncompatibility: ${"a".repeat(n - 524)}\nmetadata: {"3": "false"}\nallowed-tools: Read Write\nclient: [true]\n---\n` });
  assert.deepEqual(readSkill(skill(1024)).lint.issues, []);
  assert.throws(() => readSkill(skill(1025)), /invalid_description[\s\S]*invalid_compatibility/);
  assert.throws(() => readSkill(folder({ "SKILL.md": md("").replace("name:", "metadata: {1: abc}\nname:") })), /invalid_metadata/);
});

test("a plugin error survives a hundred earlier warnings", () => {
  const files = { "plugin.json": '{"name":"demo","skills":"./tools/z"}',
    "skills/demo/SKILL.md": md("[guide](absent)\n".repeat(110)), "tools/z/SKILL.md": md("", "BAD") };
  assert.throws(() => readPlugin(folder(files)), (e: unknown) =>
    e instanceof LintError && e.lint.checked === 2 && e.lint.issues.length === 100 && e.lint.issues[0].path === "tools/z/SKILL.md");
});

test("script commands in prose handle punctuation and skip templates", () => {
  const skill = readSkill(folder({
    "SKILL.md": md("Run python scripts/run.py.\nRun bash scripts/step-*.sh\nRun node scripts/task-{id}.js"),
    "scripts/run.py": "",
  }));
  assert.deepEqual(skill.lint.issues, []);
});

test("syntax failures reveal no YAML snippets", () => {
  const dir = folder({ "SKILL.md": "---\nname: demo\ndescription: [PRIVATE_MARKER\n---\n" });
  assert.throws(() => readSkill(dir), (e: unknown) =>
    e instanceof LintError && e.lint.issues[0].code === "invalid_frontmatter" && !e.message.includes("PRIVATE_MARKER"));
});

test("frontmatter limit is 1 MiB in UTF-8 before parsing and excludes the body", () => {
  const prefix = "name: demo\ndescription: Check migrations\n# é";
  const source = prefix + "x".repeat(1024 * 1024 - Buffer.byteLength(prefix) - 1);
  const dir = (extra: string) => folder({ "SKILL.md": `---\n${source}${extra}\n---\nSome extra body text` });
  assert.deepEqual(readSkill(dir("")).lint.issues, []);
  assert.throws(() => readSkill(dir("x")), /invalid_frontmatter.*1 MiB/);
});

test("script commands in sentences distinguish existing and missing targets", () => {
  const skill = readSkill(folder({
    "SKILL.md": md("Run python3 scripts/ok.py.\nRun scripts/missing.sh"),
    "scripts/ok.py": "",
  }));
  assert.deepEqual(skill.lint.issues.map(i => [i.code, i.line]), [["missing_script", 6]]);
});
