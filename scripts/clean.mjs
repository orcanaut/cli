// node scripts/clean.mjs <dir>…: removes build output, so a build for the npm package never ships
// files (test builds, source maps) left over from an earlier `tsc`.
import { rmSync } from "node:fs";

for (const dir of process.argv.slice(2)) rmSync(dir, { recursive: true, force: true });
