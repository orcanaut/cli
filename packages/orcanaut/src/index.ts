#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { main } from "./cli.js";
import { askTerminal } from "./context.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

const code = await main(process.argv.slice(2), {
  env: process.env,
  cwd: process.cwd(),
  version: pkg.version,
  io: { out: (s) => process.stdout.write(s + "\n"), err: (s) => process.stderr.write(s + "\n") },
  tty: { out: Boolean(process.stdout.isTTY), err: Boolean(process.stderr.isTTY) },
  interactive: Boolean(process.stdin.isTTY && process.stderr.isTTY),
  ask: askTerminal,
});
process.exitCode = code;
