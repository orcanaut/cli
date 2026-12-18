// A task pack on disk: its files (read and checked against the format), its tarball for `pack push`, and the local
// check of `pack validate`: for each task, in a temporary git worktree of the user's checkout (their working tree is
// never touched), the hidden tests must fail at the task's starting commit and pass, the whole suite, with the reference
// solution, with the project's test command. The same rule Orcanaut Cloud applies again in its sandbox after a push.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, createWriteStream, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { EXIT, ExitError } from "./errors.js";
import { checkPackFiles, type PackFileCheck } from "./pack-format.js";
import { MAX_COMPRESSED, MAX_UNPACKED, tarGz, type SkillFile } from "./skill.js";

/** Every regular file of a pack folder (paths relative, with /). Links and special files are refused; dot folders (.git) left out. */
export function readPackFolder(dir: string): SkillFile[] {
  let st;
  try { st = lstatSync(dir); } catch { throw new ExitError(EXIT.config, `${dir} does not exist`); }
  if (!st.isDirectory()) throw new ExitError(EXIT.config, `${dir} is not a folder; a pack is a folder with pack.yaml at the top`);
  const out: SkillFile[] = [];
  const walk = (abs: string, rel: string) => {
    for (const e of readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && e.name.startsWith(".")) continue; // .git, .DS_Store at the top
      if (e.name === ".DS_Store") continue;
      if (e.isSymbolicLink()) throw new ExitError(EXIT.config, `${r} is a symbolic link; a pack holds regular files and folders only`);
      if (e.isDirectory()) walk(join(abs, e.name), r);
      else if (e.isFile()) out.push({ path: r, data: readFileSync(join(abs, e.name)) });
      else throw new ExitError(EXIT.config, `${r} is not a regular file; a pack holds regular files and folders only`);
    }
  };
  walk(dir, "");
  const size = out.reduce((n, f) => n + f.data.length, 0);
  if (size > MAX_UNPACKED) throw new ExitError(EXIT.config, `The pack is ${(size / 1024 / 1024).toFixed(1)} MB; at most ${MAX_UNPACKED / 1024 / 1024} MB`);
  return out;
}

/** The pack's files checked against the format. */
export function checkPackFolder(dir: string, o: { skill?: string } = {}): PackFileCheck & { files: SkillFile[] } {
  const files = readPackFolder(dir);
  return { ...checkPackFiles(new Map(files.map((f) => [f.path, f.data])), o), files };
}

/** The tarball `pack push` uploads (at most 10 MB). */
export function packTarball(files: SkillFile[]): Buffer {
  const gz = tarGz(files);
  if (gz.length > MAX_COMPRESSED) throw new ExitError(EXIT.config, `The pack is ${(gz.length / 1024 / 1024).toFixed(1)} MB compressed; at most ${MAX_COMPRESSED / 1024 / 1024} MB`);
  return gz;
}

// ---- the local check

const git = (cwd: string, args: string[]) => spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
const gitOk = (cwd: string, args: string[]) => git(cwd, args).status === 0;

export interface TaskOutcome { id: string; status: "passed" | "failed"; reason?: string; seconds: number; logs: string }
export interface CheckOptions {
  /** the user's checkout of the project's repository */
  repo: string;
  test: string;
  install?: string;
  timeoutSec: number;
  /** where the logs go (one folder per task) */
  logDir: string;
  say: (line: string) => void;
  /** tasks to check (default all) */
  only?: string[];
}

/** A word for bash: single-quoted. */
export const shellQuote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;

/** The verifier's rule: with JUnit at least one test case and no failure, otherwise the exit code. */
export function passed(code: number, junit: string | null): boolean {
  if (junit === null) return code === 0;
  const tests = junit.match(/<testcase/g)?.length ?? 0;
  return tests > 0 && !/<(failure|error)[ />]/.test(junit);
}

/** The repository's problems before any task runs: not a git repo, starting commits it lacks or never pushed. */
export function repoProblems(repo: string, commits: string[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  if (!gitOk(repo, ["rev-parse", "--git-dir"])) return { errors: [`${repo} is not a git repository: run validate in your checkout of the project's repository, or pass --repo <path>`], warnings };
  for (const c of [...new Set(commits)]) {
    if (!gitOk(repo, ["cat-file", "-e", `${c}^{commit}`])) { errors.push(`commit ${c.slice(0, 10)} is not in ${repo} (fetch it, or fix baseCommit)`); continue; }
    const remote = git(repo, ["branch", "-r", "--contains", c]);
    if (remote.status === 0 && !remote.stdout.trim()) warnings.push(`commit ${c.slice(0, 10)} is on no remote branch: push it to GitHub, or Orcanaut cannot check out the task`);
    if (!["AGENTS.md", "CLAUDE.md"].some((f) => gitOk(repo, ["cat-file", "-e", `${c}:${f}`]))) errors.push(`commit ${c.slice(0, 10)} has no AGENTS.md or CLAUDE.md at the top (the agent reads it during an eval)`);
  }
  return { errors, warnings };
}

/** Runs a command with bash in cwd, output appended to log; the exit code (124 on timeout, 127 when it cannot start). */
function sh(cmd: string, cwd: string, log: string, timeoutSec: number): Promise<number> {
  return new Promise((done) => {
    const out = createWriteStream(log, { flags: "a" });
    out.write(`$ ${cmd}\n`);
    const child = spawn("bash", ["-c", cmd], { cwd, env: { ...process.env, CI: "1" }, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, timeoutSec * 1000);
    const finish = (code: number) => { clearTimeout(timer); out.end(`\n[exit ${code}]\n`, () => done(code)); };
    child.on("error", () => finish(127));
    child.on("close", (code) => finish(timedOut ? 124 : code ?? 1));
  });
}

/**
 * Checks every task in one temporary worktree (reused from task to task, so dependencies and build output stay):
 * install, the task's tests copied in, the test command (with testArgs) must fail; the solution applied, the whole
 * suite must pass. JUnit is read from where the command writes it (/logs/verifier is replaced by a folder of the check).
 */
export async function checkTasks(packDir: string, check: PackFileCheck, o: CheckOptions): Promise<TaskOutcome[]> {
  const ids = check.tasks.filter((t) => !o.only || o.only.includes(t));
  const wt = mkdtempSync(join(tmpdir(), "orcanaut-validate-"));
  const results: TaskOutcome[] = [];
  let added = false;
  try {
    for (const id of ids) {
      const t0 = Date.now();
      const spec = check.specs[id] ?? {};
      const base = String(spec.baseCommit);
      const args = Array.isArray(spec.testArgs) ? spec.testArgs.map(String) : [];
      const logs = join(o.logDir, id);
      mkdirSync(logs, { recursive: true });
      const done = (status: TaskOutcome["status"], reason?: string) => {
        const r: TaskOutcome = { id, status, ...(reason ? { reason } : {}), seconds: (Date.now() - t0) / 1000, logs };
        results.push(r);
        o.say(`${status === "passed" ? "PASS" : "FAIL"}  ${id}  ${r.seconds.toFixed(1)}s${reason ? `  ${reason}` : "  fails without the solution, passes with it"}`);
      };
      // a clean copy of the starting commit; ignored files (dependencies, build output) stay for the next task
      const co = added ? git(wt, ["checkout", "-f", "--detach", base]) : git(o.repo, ["worktree", "add", "--detach", "--force", wt, base]);
      if (co.status !== 0) { done("failed", `cannot check out ${base.slice(0, 10)}: ${co.stderr.trim().split("\n").pop()}`); continue; }
      added = true;
      git(wt, ["clean", "-fdq"]);
      const run = async (step: "install" | "without" | "with", cmd: string) => {
        const junit = join(logs, "junit", step);
        rmSync(junit, { recursive: true, force: true });
        mkdirSync(junit, { recursive: true });
        const code = await sh(cmd.replaceAll("/logs/verifier", junit), wt, join(logs, `${step}.log`), o.timeoutSec);
        const xml = existsSync(join(junit, "junit.xml")) ? readFileSync(join(junit, "junit.xml"), "utf8") : null;
        return { code, ok: passed(code, xml) };
      };
      if (o.install) {
        const i = await run("install", o.install);
        if (i.code === 127) { done("failed", `the install command cannot run here (see ${join(logs, "install.log")})`); continue; }
        if (!i.ok) { done("failed", `the install command fails at ${base.slice(0, 10)}, see ${join(logs, "install.log")}`); continue; }
      }
      cpSync(join(packDir, id, "tests"), wt, { recursive: true });
      const without = await run("without", args.length ? `${o.test} ${args.map(shellQuote).join(" ")}` : o.test);
      if (without.code === 124) { done("failed", `the tests without the solution timed out after ${o.timeoutSec}s, see ${join(logs, "without.log")}`); continue; }
      if (without.code === 127) { done("failed", `the test command cannot run here (see ${join(logs, "without.log")})`); continue; }
      if (without.ok) { done("failed", `the hidden tests pass without the solution: they must fail at the starting commit, see ${join(logs, "without.log")}`); continue; }
      const apply = git(wt, ["apply", "--binary", "--whitespace=nowarn", resolve(packDir, id, "solution.patch")]);
      if (apply.status !== 0) { done("failed", `the reference solution does not apply at ${base.slice(0, 10)}: ${apply.stderr.trim().split("\n")[0]}`); continue; }
      const withSol = await run("with", o.test);
      if (withSol.code === 124) { done("failed", `the tests with the solution timed out after ${o.timeoutSec}s, see ${join(logs, "with.log")}`); continue; }
      if (!withSol.ok) { done("failed", `the test suite fails with the reference solution, see ${join(logs, "with.log")}`); continue; }
      done("passed");
    }
  } finally {
    if (added) git(o.repo, ["worktree", "remove", "--force", wt]);
    rmSync(wt, { recursive: true, force: true });
    git(o.repo, ["worktree", "prune"]);
  }
  return results;
}
