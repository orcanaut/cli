// A task pack on disk: its files (read and checked against the format), its tarball for `pack push`, and the local
// check of `pack validate`: for each task, in a temporary git worktree of the user's checkout (their working tree is
// never touched), the hidden tests must fail at the task's starting commit and pass, the whole suite, with the reference
// solution, with the project's test command; and (check V4) for each rule the task checks, with the rule-broken answer
// in place of the solution, one of the rule's tests must fail and every other hidden test pass. The same rules Orcanaut
// Cloud applies again in its sandbox after a push.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, createWriteStream, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { EXIT, ExitError } from "./errors.js";
import { yamlLimits, BOUNDARY_PART, checkPackFiles, checkPluginPackFiles, PACK_FILE, RULE_BROKEN_DIR, ruleTestMarks, taskRules, type PackFileCheck } from "./pack-format.js";
import { MAX_COMPRESSED, MAX_UNPACKED, tarGz, type SkillFile } from "./skill.js";
import { dotnetUsesMtp, isDotnetSetupFile, isReportFile, REPORT_HOW_TO, reportCases, reportPassed, reportPlan, testReport } from "./test-report.js";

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

/** One part of a pack on disk: the whole pack of a skill (part null), or one part of a plugin's pack (its folder). */
export interface LocalPart { part: string | null; prefix: string; dir: string; check: PackFileCheck }
export interface LocalPack { errors: string[]; manifest?: Record<string, unknown>; kind: "skill" | "plugin"; parts: LocalPart[]; files: SkillFile[] }

/**
 * A pack folder checked against the format, a skill's pack or a plugin's (kind: plugin in pack.yaml): a plugin's pack is
 * split into its parts (skills/<skill>/, boundary/), each checked as a pack. Here the plugin's skills are the parts
 * pack.yaml names; the API checks them against the uploaded version again.
 */
export function checkLocalPack(dir: string, o: { skill?: string } = {}): LocalPack {
  const files = readPackFolder(dir);
  const map = new Map<string, Buffer | string>(files.map((f) => [f.path, f.data]));
  const errors = yamlLimits(map);
  if (errors.length) return { errors, kind: "skill", parts: [], files };
  const top = checkPackFiles(new Map([...map].filter(([p]) => p === PACK_FILE)), o);
  if (top.manifest?.kind === "plugin") {
    const listed = Array.isArray(top.manifest.parts) ? top.manifest.parts.map(String) : [];
    const r = checkPluginPackFiles(map, { ...o, skills: listed.filter((p) => p !== BOUNDARY_PART) });
    const parts = r.parts.map((p) => {
      const prefix = p.part === BOUNDARY_PART ? `${BOUNDARY_PART}/` : `skills/${p.part}/`;
      return { part: p.part, prefix, dir: join(dir, prefix), check: p.check };
    });
    return { errors: r.errors, ...(r.manifest ? { manifest: r.manifest } : {}), kind: "plugin", parts, files };
  }
  const check = checkPackFiles(map, o);
  return { errors: check.errors, ...(check.manifest ? { manifest: check.manifest } : {}), kind: "skill", parts: [{ part: null, prefix: "", dir, check }], files };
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

/** ruleBroken: check V4 passed for these rules, its test runs taking seconds (the rest of the task's time is V1 and V2) */
export interface TaskOutcome { id: string; status: "passed" | "failed"; reason?: string; seconds: number; logs: string; ruleBroken?: { rules: string[]; seconds: number } }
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

/**
 * Whether a run passed: the exit code is 0, and with a report at least one test ran (skipped ones do not count) and
 * none failed. The exit code counts with a report too: a .NET test project that does not build writes no TRX of its
 * own, so the others' reports show only passes.
 */
export const passed = (code: number, junit: string | null): boolean => code === 0 && reportPassed(code, junit);

/**
 * Check V4 for one rule, from the run with its rule-broken answer: at least one of the rule's test cases fails and every
 * other passes, read from the test report, JUnit or TRX as JUnit (Orcanaut Cloud's rule). null when it holds, else why not.
 */
export function ruleBrokenProblem(rule: { id: string; tests?: string[] }, code: number, junit: string | null, log: string, howTo = REPORT_HOW_TO): string | null {
  const file = `${RULE_BROKEN_DIR}/${rule.id}.patch`;
  if (code === 124) return `rule ${rule.id}: the tests with ${file} timed out, see ${log}`;
  if (junit === null) return `rule ${rule.id}: the test command wrote no test report to /logs/verifier (JUnit junit.xml or TRX *.trx), which the check needs to tell the rule's tests from the others: ${howTo}; see ${log}`;
  const marks = ruleTestMarks(rule).map((m) => m.toLowerCase());
  const cases = reportCases(junit);
  const mine = cases.filter((c) => c.ran && marks.some((m) => c.name.toLowerCase().includes(m)));
  if (!mine.length) return `rule ${rule.id}: no test case of the rule ran (a name containing ${ruleTestMarks(rule).join(" or ")}), see ${log}`;
  if (!mine.some((c) => c.failed)) return `rule ${rule.id}: its tests pass with the rule broken (${file}), so they cannot see the rule, see ${log}`;
  const others = cases.filter((c) => c.failed && !mine.includes(c)).map((c) => c.name);
  if (others.length) return `rule ${rule.id}: with the rule broken (${file}) other tests fail too: ${others.slice(0, 3).join(", ")}${others.length > 3 ? ` and ${others.length - 3} more` : ""}; only the rule's own tests may check it, see ${log}`;
  return null;
}

/** Whether dotnet test runs on Microsoft.Testing.Platform at a commit (global.json test.runner, dotnet.config). */
export function repoUsesMtp(repo: string, commit: string): boolean {
  const ls = git(repo, ["ls-tree", "-r", "--name-only", commit]);
  if (ls.status !== 0) return false;
  return dotnetUsesMtp(ls.stdout.split("\n").filter(isDotnetSetupFile).map((p) => ({ path: p, text: git(repo, ["show", `${commit}:${p}`]).stdout })));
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

/** Ends a command with every process it started. */
function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else {
    try { process.kill(-child.pid, "SIGKILL"); } catch { /* the group is gone already */ }
  }
}

/** Runs a command with bash in cwd, output appended to log; the exit code (124 on timeout, 127 when it cannot start). */
function sh(cmd: string, cwd: string, log: string, timeoutSec: number): Promise<number> {
  return new Promise((done) => {
    const out = createWriteStream(log, { flags: "a" });
    out.write(`$ ${cmd}\n`);
    // its own process group, so that a timeout ends everything the command started, not only the shell
    // without the API token: a project's tests need no access to Orcanaut
    const { ORCANAUT_TOKEN: _token, ...env } = process.env;
    const child = spawn("bash", ["-c", cmd], { cwd, env: { ...env, CI: "1" }, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
    // Ctrl-C no longer reaches that group by itself: pass it on, then end as before
    const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
    const onSignal = (s: NodeJS.Signals) => { killTree(child); unlisten(); process.kill(process.pid, s); };
    const unlisten = () => { for (const s of signals) process.off(s, onSignal); };
    for (const s of signals) process.on(s, onSignal);
    child.stdout.pipe(out, { end: false });
    child.stderr.pipe(out, { end: false });
    let timedOut = false;
    const timer = setTimeout(() => { 
      timedOut = true;
      killTree(child);
      // a process that left the group may still hold the output open: do not wait for it
      setTimeout(() => { child.stdout.destroy(); child.stderr.destroy(); }, 500).unref();
    }, timeoutSec * 1000);
    const finish = (code: number) => { clearTimeout(timer); unlisten(); out.end(`\n[exit ${code}]\n`, () => done(code)); };
    child.on("error", () => finish(127));
    child.on("close", (code) => finish(timedOut ? 124 : code ?? 1));
  });
}

/**
 * Checks every task in one temporary worktree (reused from task to task, so dependencies and build output stay):
 * install, the task's tests copied in, the test command (with testArgs) must fail; the solution applied, the whole
 * suite must pass; then per rule (check V4) the worktree is reset, the tests copied in again, the rule-broken answer
 * applied, and the test command (with testArgs) runs once more: its JUnit report must show one of the rule's tests
 * failed and no other. The report (junit.xml or *.trx) is read from where the command writes it (/logs/verifier is
 * replaced by a folder of the check); a recognised runner gets its reporter added (reportPlan).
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
      const done = (status: TaskOutcome["status"], reason?: string, ruleBroken?: TaskOutcome["ruleBroken"]) => {
        const r: TaskOutcome = { id, status, ...(reason ? { reason } : {}), seconds: (Date.now() - t0) / 1000, logs, ...(ruleBroken ? { ruleBroken } : {}) };
        results.push(r);
        const ok = `  fails without the solution, passes with it; each rule-broken answer fails its rule's tests (${ruleBroken?.rules.join(", ")}: ${ruleBroken?.seconds.toFixed(1)}s)`;
        o.say(`${status === "passed" ? "PASS" : "FAIL"}  ${id}  ${r.seconds.toFixed(1)}s${reason ? `  ${reason}` : ok}`);
      };
      // a clean copy of the starting commit; ignored files (dependencies, build output) stay for the next task
      const co = added ? git(wt, ["checkout", "-f", "--detach", base]) : git(o.repo, ["worktree", "add", "--detach", "--force", wt, base]);
      if (co.status !== 0) { done("failed", `cannot check out ${base.slice(0, 10)}: ${co.stderr.trim().split("\n").pop()}`); continue; }
      added = true;
      git(wt, ["clean", "-fdq"]);
      const run = async (step: "install" | "without" | "with" | `broken-${string}`, cmd: string) => {
        const junit = join(logs, "junit", step);
        rmSync(junit, { recursive: true, force: true });
        mkdirSync(junit, { recursive: true });
        const code = await sh(cmd.replaceAll("/logs/verifier", junit), wt, join(logs, `${step}.log`), o.timeoutSec);
        const xml = testReport(readdirSync(junit).filter(isReportFile).map((name) => ({ name, text: readFileSync(join(junit, name), "utf8") })));
        return { code, ok: passed(code, xml), xml };
      };
      if (o.install) {
        const i = await run("install", o.install);
        if (i.code === 127) { done("failed", `the install command cannot run here (see ${join(logs, "install.log")})`); continue; }
        if (!i.ok) { done("failed", `the install command fails at ${base.slice(0, 10)}, see ${join(logs, "install.log")}`); continue; }
      }
      cpSync(join(packDir, id, "tests"), wt, { recursive: true });
      // the reporter of a recognised runner (dotnet test → TRX, pytest, vitest, node --test → JUnit), before testArgs
      const plan = reportPlan(o.test, { dotnetMtp: /\bdotnet\b/.test(o.test) && repoUsesMtp(o.repo, base) });
      const test = plan.kind === "added" ? plan.command : o.test;
      const hidden = args.length ? `${test} ${args.map(shellQuote).join(" ")}` : test;
      const without = await run("without", hidden);
      if (without.code === 124) { done("failed", `the tests without the solution timed out after ${o.timeoutSec}s, see ${join(logs, "without.log")}`); continue; }
      if (without.code === 127) { done("failed", `the test command cannot run here (see ${join(logs, "without.log")})`); continue; }
      if (without.ok) { done("failed", `the hidden tests pass without the solution: they must fail at the starting commit, see ${join(logs, "without.log")}`); continue; }
      const apply = git(wt, ["apply", "--binary", "--whitespace=nowarn", resolve(packDir, id, "solution.patch")]);
      if (apply.status !== 0) { done("failed", `the reference solution does not apply at ${base.slice(0, 10)}: ${apply.stderr.trim().split("\n")[0]}`); continue; }
      const withSol = await run("with", test);
      if (withSol.code === 124) { done("failed", `the tests with the solution timed out after ${o.timeoutSec}s, see ${join(logs, "with.log")}`); continue; }
      if (!withSol.ok) { done("failed", `the test suite fails with the reference solution, see ${join(logs, "with.log")}`); continue; }
      // check V4: per rule, a clean copy of the commit with the hidden tests and the rule-broken answer in place of the solution
      const rules = taskRules(spec);
      if (!rules.length) { done("failed", "the task checks no rule: list the skill's rules it checks in task.yaml (rules), each with rule-broken/<id>.patch"); continue; }
      const v0 = Date.now();
      let problem: string | null = null;
      for (const rule of rules) {
        git(wt, ["checkout", "-f", "--detach", base]);
        git(wt, ["clean", "-fdq"]);
        cpSync(join(packDir, id, "tests"), wt, { recursive: true });
        const file = `${RULE_BROKEN_DIR}/${rule.id}.patch`;
        const ap = git(wt, ["apply", "--binary", "--whitespace=nowarn", resolve(packDir, id, file)]);
        if (ap.status !== 0) { problem = `rule ${rule.id}: ${file} does not apply at ${base.slice(0, 10)}: ${ap.stderr.trim().split("\n")[0]}`; break; }
        const step = `broken-${rule.id}` as const;
        const r = await run(step, hidden);
        problem = ruleBrokenProblem(rule, r.code, r.xml, join(logs, `${step}.log`), plan.kind === "none" ? `${plan.why}; to fix: ${plan.howTo}` : undefined);
        if (problem) break;
      }
      if (problem) { done("failed", problem); continue; }
      done("passed", undefined, { rules: rules.map((r) => r.id), seconds: (Date.now() - v0) / 1000 });
    }
  } finally {
    if (added) git(o.repo, ["worktree", "remove", "--force", wt]);
    rmSync(wt, { recursive: true, force: true });
    git(o.repo, ["worktree", "prune"]);
  }
  return results;
}
