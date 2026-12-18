// pnpm lint: checks what `npm pack` would put in the @orcanaut/cli tarball. Only the built CLI
// (dist/**/*.js), README.md, LICENSE and package.json may ship: no tests, source maps, type
// declarations, sources or config. LICENSE must be the repository's.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const dir = new URL("../packages/orcanaut/", import.meta.url);
const problems = [];

if (readFileSync(new URL("LICENSE", dir), "utf8") !== readFileSync(new URL("../LICENSE", import.meta.url), "utf8")) {
  problems.push("packages/orcanaut/LICENSE differs from LICENSE: copy it");
}

const [packed] = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"],
  { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }));
const files = packed.files.map((f) => f.path);
const allowed = (p) => ["package.json", "README.md", "LICENSE"].includes(p) ||
  (/^dist\/.+\.js$/.test(p) && !/\.test\.js$/.test(p) && !p.startsWith("dist/test/"));
for (const p of files) if (!allowed(p)) problems.push(`the tarball must not contain ${p}`);
for (const p of ["package.json", "README.md", "LICENSE", "dist/index.js"]) {
  if (!files.includes(p)) problems.push(`the tarball lacks ${p} (run pnpm build first)`);
}
if (packed.size > 200_000) problems.push(`the tarball is ${packed.size} bytes; over 200 kB is unexpected`);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`${packed.name}@${packed.version}: ${files.length} files, ${(packed.size / 1000).toFixed(1)} kB packed, ${(packed.unpackedSize / 1000).toFixed(1)} kB unpacked`);
