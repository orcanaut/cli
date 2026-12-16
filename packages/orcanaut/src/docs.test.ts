// The docs against the real command tree: every command and option is in docs/cli.md, the site's
// CLI reference is a copy of it, the README lists every command, and every `orcanaut …` the docs
// mention exists.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Command } from "commander";
import { program } from "./cli.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

const tree = program({ env: {}, cwd: ROOT, version: "0.0.0", io: { out: () => {}, err: () => {} } });

interface Leaf { path: string; usage: string; options: string[] }

function leaves(c: Command, prefix: string[] = []): Leaf[] {
  return c.commands.flatMap((sub) => {
    const path = [...prefix, sub.name()];
    if (sub.commands.length) return leaves(sub, path);
    const args = sub.registeredArguments.map((a) => (a.required ? `<${a.name()}>` : `[${a.name()}]`));
    const options = sub.options.map((o) => o.long!).filter((l) => l !== "--org" && l !== "--json");
    return [{ path: path.join(" "), usage: ["orcanaut", ...path, ...args].join(" "), options }];
  });
}

const commands = leaves(tree);
const cliMd = read("docs/cli.md");

/** The `### \`orcanaut …\`` sections of docs/cli.md: usage → text up to the next heading. */
const sections = new Map<string, string>();
for (const m of cliMd.matchAll(/^### `([^`]+)`\n([\s\S]*?)(?=^#{2,3} )/gm)) sections.set(m[1]!, m[2]!);

test("docs/cli.md has a section for every command, with every option", () => {
  assert.ok(commands.length >= 25, `only ${commands.length} commands found`);
  for (const c of commands) {
    const text = sections.get(c.usage);
    assert.ok(text !== undefined, `docs/cli.md: no section "### \`${c.usage}\`"`);
    for (const o of c.options) assert.match(text, new RegExp(`\`${o}[\` ]`), `docs/cli.md: ${c.usage} does not describe ${o}`);
  }
  const real = new Set(commands.map((c) => c.usage));
  for (const usage of sections.keys()) assert.ok(real.has(usage), `docs/cli.md: "${usage}" is not a command`);
});

test("the site's CLI reference is docs/cli.md (pnpm run docs:sync)", async () => {
  const { sitePage } = (await import(join(ROOT, "scripts/sync-cli-reference.mjs"))) as { sitePage: (md: string) => string };
  assert.equal(read("site/src/content/docs/reference/cli.md"), sitePage(cliMd), "run pnpm run docs:sync");
});

test("the README lists every command", () => {
  const readme = read("README.md");
  for (const c of commands) assert.ok(readme.includes(`\`${c.path}`), `README.md does not list ${c.path}`);
});

test("every `orcanaut <command>` in the docs exists", () => {
  const files = ["README.md", "CONTRIBUTING.md", ...readdirSync(join(ROOT, "docs")).map((f) => `docs/${f}`)];
  const walk = (dir: string) => {
    for (const name of readdirSync(join(ROOT, dir))) {
      const p = `${dir}/${name}`;
      if (statSync(join(ROOT, p)).isDirectory()) walk(p);
      else if (/\.mdx?$/.test(name)) files.push(p);
    }
  };
  walk("site/src/content/docs");
  const top = new Map(tree.commands.map((c) => [c.name(), c]));
  for (const f of files) {
    for (const m of read(f).matchAll(/\borcanaut ([a-z][a-z-]*)(?: ([a-z][a-z-]*))?/g)) {
      const c = top.get(m[1]!);
      assert.ok(c, `${f}: "orcanaut ${m[1]}" is not a command`);
      if (c.commands.length) {
        assert.ok(m[2] && c.commands.some((s) => s.name() === m[2]), `${f}: "${m[0]}" is not a command`);
      }
    }
  }
});
