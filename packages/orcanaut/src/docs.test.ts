// The docs against the real command tree: every command and option is in the docs site's CLI
// reference (site/src/content/docs/reference/cli.md, the one source; docs.orcanaut.com/reference/cli/),
// and every `orcanaut …` the docs mention exists.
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
const REFERENCE = "site/src/content/docs/reference/cli.md";
const cliMd = read(REFERENCE);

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
