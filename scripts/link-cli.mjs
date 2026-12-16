// pnpm run link: writes an `orcanaut` launcher to ~/.local/bin (or the folder given as an argument)
// so `orcanaut …` works from anywhere. The launcher runs the built CLI in this repo.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const cli = resolve(fileURLToPath(new URL("../packages/orcanaut/dist/index.js", import.meta.url)));
if (!existsSync(cli)) {
  console.error("The CLI is not built: run pnpm build first");
  process.exit(1);
}
const bin = resolve(process.argv[2] ?? join(homedir(), ".local", "bin"));
mkdirSync(bin, { recursive: true });

if (process.platform === "win32") {
  writeFileSync(join(bin, "orcanaut.cmd"), `@node "${cli}" %*\r\n`);
} else {
  const sh = join(bin, "orcanaut");
  writeFileSync(sh, `#!/bin/sh\nexec node "${cli}" "$@"\n`);
  chmodSync(sh, 0o755);
}
console.log(`orcanaut → ${cli}\nThe launcher is in ${bin}; that folder must be on PATH.`);
