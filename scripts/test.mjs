// Runs `node --test <args>` with its own temp folder and removes it afterwards: the tests create
// config folders and skill fixtures with mkdtemp and do not delete them one by one.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "orcanaut-test-"));
const r = spawnSync(process.execPath, ["--test", ...process.argv.slice(2)],
  { stdio: "inherit", env: { ...process.env, TMPDIR: root, TEMP: root, TMP: root } });
try { rmSync(root, { recursive: true, force: true, maxRetries: 3 }); }
catch (e) { console.warn(`could not remove ${root}: ${e.message}`); }
process.exit(r.status ?? 1);
