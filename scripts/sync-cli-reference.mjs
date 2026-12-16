// pnpm run docs:sync: writes the docs site's CLI reference (site/src/content/docs/reference/cli.md)
// from docs/cli.md, the one source. The docs test fails while the two differ.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
export const FRONTMATTER = `---
title: CLI reference
description: Every command, option, exit code and setting of the Orcanaut CLI.
---
`;

/** The site page for the text of docs/cli.md: its frontmatter instead of the `# CLI reference` heading. */
export const sitePage = (md) => FRONTMATTER + md.replace(/^# CLI reference\n/, "");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = sitePage(readFileSync(`${root}docs/cli.md`, "utf8"));
  writeFileSync(`${root}site/src/content/docs/reference/cli.md`, page);
  console.log("site/src/content/docs/reference/cli.md written from docs/cli.md");
}
