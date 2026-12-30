// The docs against the real command tree: every command and option is in the docs site's CLI
// reference (site/src/content/docs/reference/cli.md, the one source; docs.orcanaut.com/reference/cli/),
// and every `orcanaut …` the docs mention exists.
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Command } from "commander";
import { tempDir } from "./test/fake-api.js";
import { program } from "./cli.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

const tree = program({ env: {}, cwd: ROOT, version: "0.0.0", io: { out: () => {}, err: () => {} } });

interface Leaf { path: string; usage: string; options: string[] }

/** The commands a user sees: a hidden one only says its new name, or that it was removed. */
const shown = (c: Command) => c.createHelp().visibleCommands(c).filter((s) => s.name() !== "help");

function leaves(c: Command, prefix: string[] = []): Leaf[] {
  return shown(c).flatMap((sub) => {
    const path = [...prefix, sub.name()];
    if (shown(sub).length) return leaves(sub, path);
    const args = sub.registeredArguments.map((a) => { const n = a.variadic ? `${a.name()}...` : a.name(); return a.required ? `<${n}>` : `[${n}]`; });
    const options = sub.options.filter((o) => !o.hidden).map((o) => o.long!).filter((l) => l !== "--org" && l !== "--json");
    return [{ path: path.join(" "), usage: ["orcanaut", ...path, ...args].join(" "), options }];
  });
}

const commands = leaves(tree);
const REFERENCE = "site/src/content/docs/reference/cli.md";
const commandsDir = "site/src/content/docs/reference/cli";
const cliMd = [read(REFERENCE), ...readdirSync(join(ROOT, commandsDir)).map(file => read(join(commandsDir, file)))].join("\n## End\n") + "\n## End\n";

/** The `### \`orcanaut …\`` sections of the CLI reference: usage → text up to the next heading. */
const sections = new Map<string, string>();
for (const m of cliMd.matchAll(/^### `([^`]+)`\n([\s\S]*?)(?=^#{2,3} )/gm)) sections.set(m[1]!, m[2]!);

test("the CLI reference has a section for every command, with every option", () => {
  assert.ok(commands.length >= 18, `only ${commands.length} commands found`);
  for (const c of commands) {
    const text = sections.get(c.usage);
    assert.ok(text !== undefined, `${REFERENCE}: no section "### \`${c.usage}\`"`);
    for (const o of c.options) assert.match(text, new RegExp(`\`${o}[\` ]`), `${REFERENCE}: ${c.usage} does not describe ${o}`);
  }
  const real = new Set(commands.map((c) => c.usage));
  for (const usage of sections.keys()) assert.ok(real.has(usage), `${REFERENCE}: "${usage}" is not a command`);
});

test("every `orcanaut <command>` in the docs exists", () => {
  const files = ["README.md", "CONTRIBUTING.md", "packages/orcanaut/README.md", ...readdirSync(join(ROOT, "docs")).map((f) => `docs/${f}`)];
  const walk = (dir: string) => {
    for (const name of readdirSync(join(ROOT, dir))) {
      const p = `${dir}/${name}`;
      if (statSync(join(ROOT, p)).isDirectory()) walk(p);
      else if (/\.mdx?$/.test(name) && name !== "changelog.md") files.push(p); // the changelog names the commands of its time
    }
  };
  walk("site/src/content/docs");
  // the pages for tasks a user's own agent writes: reachable, not listed, about commands that are not listed either
  const unlisted = ["site/src/content/docs/guides/write-tasks-with-your-agent.md", "site/src/content/docs/guides/task-format.mdx"];
  const sidebar = read("site/astro.config.mjs");
  for (const f of unlisted) {
    assert.match(read(f), /^pagefind: false$/m, f);
    assert.ok(!sidebar.includes(f.replace(/^site\/src\/content\/docs\/|\.mdx?$/g, "")), f);
    for (const other of files) if (!unlisted.includes(other)) assert.ok(!read(other).includes(f.replace(/^site\/src\/content\/docs|\.mdx?$/g, "")), `${other} links to ${f}`);
  }
  const top = new Map(shown(tree).map((c) => [c.name(), c]));
  for (const f of files.filter((x) => !unlisted.includes(x))) {
    for (const m of read(f).matchAll(/\borcanaut ([a-z][a-z-]*)(?: ([a-z][a-z-]*))?/g)) {
      const c = top.get(m[1]!);
      assert.ok(c, `${f}: "orcanaut ${m[1]}" is not a command`);
      if (shown(c).length) {
        assert.ok(m[2] && shown(c).some((s) => s.name() === m[2]), `${f}: "${m[0]}" is not a command`);
      }
    }
  }
});

test("help and public guides explain credits without hard-coded prices", () => {
  const price = /\$\s*\d|\bUSD\s+\d|\d+(?:\.\d+)? (?:USD|dollars|cents)\b|(?:markup|cost plus)\s+\d+%|budget\s+\d/i;
  const checkHelp = (cmd: Command) => {
    assert.doesNotMatch(cmd.helpInformation(), price, cmd.name());
    for (const child of shown(cmd)) checkHelp(child);
  };
  checkHelp(tree);
  for (const file of ["README.md", "packages/orcanaut/README.md", "packages/orcanaut/CHANGELOG.md"]) {
    assert.doesNotMatch(read(file), price, file);
  }
  assert.doesNotMatch(cliMd, price);
  assert.match(read("site/src/content/docs/reference/project-settings.md"), /gate\.rulesScore\.maxDropPoints/);
  assert.match(cliMd, /without running project code/);
});

test("CI example propagates every exit code and selects only this completed eval", () => {
  const guide = read("site/src/content/docs/guides/ci.mdx");
  const script = guide.slice(guide.indexOf("set -o pipefail"), guide.indexOf("      - if: always()"));
  assert.match(guide, /report --eval "\$EVAL_ID"/);
  assert.doesNotMatch(guide, /continue-on-error|npx @orcanaut\/cli(?!@\d+\.\d+\.\d+)/);
  const mock = `npx() {
    if [ "$2" = push ]; then echo '{"preview":{"label":"same"}}'; return; fi
    echo "$RESULT"
    return "$CODE"
  }
  `;
  // a finished eval passes whatever its Gate says; the job fails only when the eval did not finish
  for (const [code, status, gate, expected] of [
    [0, "done", "pass", 0], [0, "done", "fail", 0], [0, "done", null, 0],
    [4, "paused", null, 4], [4, "cancelled", null, 4], [3, "", null, 3], [4, "", null, 4],
    [0, "paused", null, 1], [0, "", null, 1],
  ] as const) {
    const dir = tempDir();
    const output = join(dir, "output");
    writeFileSync(output, "");
    const run = spawnSync("bash", ["-e", "-c", mock + script], { encoding: "utf8", env: {
      ...process.env, RUNNER_TEMP: dir, GITHUB_OUTPUT: output, CODE: String(code), RESULT: status ? JSON.stringify({ status, id: "run" + code, result: { gate } }) : "",
    } });
    assert.equal(run.status, expected, run.stderr);
    assert.equal(readFileSync(output, "utf8").trim(), status === "done" ? "id=run" + code : "");
  }
});

test("percent has no space before it (20%) in the CLI's source, its docs and the settings schema (owner, 25 December 2026)", () => {
  const files = ["packages/orcanaut/src", "site/src/content/docs", "site/public/schemas", "site/public/openapi"].flatMap((d) =>
    readdirSync(join(ROOT, d), { recursive: true, encoding: "utf8" }).filter((f) => /\.(ts|mdx?|json|yaml)$/.test(f) && !f.endsWith("changelog.md") && !f.endsWith(".d.ts")).map((f) => `${d}/${f}`));
  assert.ok(files.length > 50);
  assert.deepEqual(files.flatMap((f) => read(f).split("\n").flatMap((line, i) => (/[0-9}][ \u00a0\u202f]%(?!\s*\d)/.test(line) ? [`${f}:${i + 1}`] : []))), []);
});

test("people read AI Skill Review and No task tests the rule, in the CLI, its docs, the settings schema and the API reference (owner, 28 and 30 December 2026)", () => {
  // the first published settings schema stays as it was
  const files = ["README.md", "packages/orcanaut/README.md", ...["packages/orcanaut/src", "site/src", "site/public/schemas", "site/public/openapi", "docs"].flatMap((d) =>
    readdirSync(join(ROOT, d), { recursive: true, encoding: "utf8" }).filter((f) => /\.(ts|astro|mdx?|json|yaml)$/.test(f) && !/\.test\.ts$/.test(f) && !f.endsWith("changelog.md") && f !== "project-settings-v1.json").map((f) => `${d}/${f}`))];
  assert.ok(files.length > 50);
  assert.deepEqual(files.flatMap((f) => read(f).split("\n").flatMap((line, i) => (/\bAI Review\b|\bA[Ii][- ]review(?!er)|\bai review|\bAi Review|[Nn]ot (checked|tested) in any run/.test(line) ? [`${f}:${i + 1}`] : []))), []);
});

test("Developer entry points agree on prerequisites and defaults", () => {
  for (const file of ["README.md", "packages/orcanaut/README.md", "site/src/content/docs/cli/index.md"]) {
    const text = read(file);
    for (const term of ["Node.js 22", "default", "ORCANAUT_ORG", "ORCANAUT_TOKEN", "get-started/quickstart/"]) assert.ok(text.includes(term), file + ": " + term);
    assert.doesNotMatch(text, /--project shop/);
  }
  const help = tree.commands.find(c => c.name() === "eval")!.helpInformation().replace(/\s+/g, " ");
  assert.match(help, /project budget.*plan budget.*Monthly credits/);
  assert.doesNotMatch(help, /skill's eval budget/);
});
