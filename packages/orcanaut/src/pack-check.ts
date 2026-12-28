// A task pack on disk: its files (read and checked against the format), its tarball for `tasks push`, and the local
// check of `tasks validate`: for each task, in a temporary git worktree of the user's checkout (their working tree is
// never touched), the rule checks must fail at the task's starting commit and pass, with the whole suite, with the reference
// solution, with the project's test command; every other correct solution (alternatives/) must pass them too; and for each
// rule the task checks, with the rule-broken answer in place of the solution, one of the rule's checks must fail and those
// of the other rules pass. Test cases of no rule are not read. The same rules Orcanaut
// Cloud applies again in its sandbox after a push.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, cpSync, createWriteStream, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { alternativeProblem, chosenNames, sharedNames, unsolvedProblem } from "./answer-check.js";
import { sameCases, type Validation } from "./validation.js";
import { EXIT, ExitError } from "./errors.js";
import { yamlLimits, BOUNDARY_PART, checkPackFiles, checkPluginPackFiles, PACK_FILE, RULE_BROKEN_DIR, taskRules, type PackFileCheck } from "./pack-format.js";
import { MAX_COMPRESSED, uploadReader, tarGz, type SkillFile } from "./skill.js";
import { stepRuleProblems } from "./step-rules.js";
import { casesByRule, dotnetUsesMtp, isDotnetSetupFile, isReportFile, REPORT_HOW_TO, reportCases, reportPassed, reportPlan, ruleTestMarks, testReport } from "./test-report.js";

/** Every regular file of a pack folder (paths relative, with /). Links and special files are refused; dot folders (.git) left out. */
export function readPackFolder(dir: string, read = uploadReader()): SkillFile[] {
  let st;
  try { st = lstatSync(dir); } catch { throw new ExitError(EXIT.config, `${dir} does not exist`); }
  if (!st.isDirectory()) throw new ExitError(EXIT.config, `${dir} is not a folder; eval tasks are a folder with tasks.yaml at the top`);
  // Refuse ambiguous directories before reading any task files, including on pull --replace.
  if (lstatSync(join(dir, "pack.yaml"), { throwIfNoEntry: false })) {
    throw new ExitError(EXIT.config, "Supply only one root manifest (tasks.yaml). Nothing was written.");
  }
  const out: SkillFile[] = [];
  const walk = (abs: string, rel: string) => {
    for (const e of readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && e.name.startsWith(".")) continue; // .git, .DS_Store at the top
      if (e.name === ".DS_Store") continue;
      if (e.isSymbolicLink()) throw new ExitError(EXIT.config, `${r} is a symbolic link; a folder of eval tasks holds regular files and folders only`);
      if (e.isDirectory()) walk(join(abs, e.name), r);
      else if (e.isFile()) out.push({ path: r, data: read(join(abs, e.name)) });
      else throw new ExitError(EXIT.config, `${r} is not a regular file; a folder of eval tasks holds regular files and folders only`);
    }
  };
  walk(dir, "");
  return out;
}

/** One part of a pack on disk: the whole pack of a skill (part null), or one part of a plugin's pack (its folder). */
interface LocalPart { part: string | null; prefix: string; dir: string; check: PackFileCheck }
export interface LocalPack { errors: string[]; manifest?: Record<string, unknown>; kind: "skill" | "plugin"; parts: LocalPart[]; files: SkillFile[] }

/**
 * A pack folder checked against the format, a skill's pack or a plugin's (kind: plugin in tasks.yaml): a plugin's pack is
 * split into its parts (skills/<skill>/, boundary/), each checked as a pack. Here the plugin's skills are the parts
 * tasks.yaml names; the API checks them against the uploaded version again.
 */
export function checkLocalPack(dir: string, o: { skill?: string } = {}): LocalPack {
  const pack = readLocalPack(dir, o);
  // the author's own patterns, tried on their own records
  const rules = pack.manifest?.rules;
  if (!pack.errors.length && Array.isArray(rules)) pack.errors.push(...rules.flatMap((r) => (r && typeof r === "object" ? stepRuleProblems(r as Record<string, unknown>) : [])).map((p) => `${PACK_FILE}: ${p}`));
  return pack;
}

function readLocalPack(dir: string, o: { skill?: string }): LocalPack {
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

/** The tarball `tasks push` uploads (at most 10 MB). */
export function packTarball(files: SkillFile[]): Buffer {
  const gz = tarGz(files);
  if (gz.length > MAX_COMPRESSED) throw new ExitError(EXIT.config, `The tasks are ${(gz.length / 1024 / 1024).toFixed(1)} MB compressed; at most ${MAX_COMPRESSED / 1024 / 1024} MB`);
  return gz;
}

// ---- the local check

const git = (cwd: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
  spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: "0" } });
const gitOk = (cwd: string, args: string[]) => git(cwd, args).status === 0;

/** ruleBroken: check V4 passed for these rules, its test runs taking seconds (the rest of the task's time is V1 and V2) */
export interface TaskOutcome { id: string; validation?: Validation; status: "passed" | "failed"; reason?: string; seconds: number; logs: string; ruleBroken?: { rules: string[]; seconds: number } }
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


/**
 * Whether a run passed: the exit code is 0, and with a report at least one test ran (skipped ones do not count) and
 * none failed. The exit code counts with a report too: a .NET test project that does not build writes no TRX of its
 * own, so the others' reports show only passes.
 */
export const passed = (code: number, junit: string | null): boolean => code === 0 && reportPassed(code, junit);

const listed = (names: string[]) => `${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;
type Rule = { id: string; tests?: string[] };

/**
 * Check V4 for one rule, from the run with its rule-broken answer: at least one of the rule's checks fails and those of
 * the task's other rules pass, read from the test report, JUnit or TRX as JUnit (Orcanaut Cloud's rule). Cases of no rule
 * are not read. null when it holds, else why not.
 */
export function ruleBrokenProblem(rule: Rule, rules: readonly Rule[], code: number, junit: string | null, log: string, howTo = REPORT_HOW_TO): string | null {
  const file = `${RULE_BROKEN_DIR}/${rule.id}.patch`;
  if (code === 124) return `rule ${rule.id}: the tests with ${file} timed out, see ${log}`;
  if (junit === null) return `rule ${rule.id}: the test command wrote no test report to /logs/verifier (JUnit junit.xml or TRX *.trx), which the check of the rules reads: ${howTo}; see ${log}`;
  const cases = reportCases(junit);
  const mine = casesByRule(cases.filter((c) => c.ran), [rule]).rules.get(rule.id) ?? [];
  if (!mine.length) return `rule ${rule.id}: no check of the rule ran (a test case whose name contains ${ruleTestMarks(rule).join(" or ")}), see ${log}`;
  if (!mine.some((c) => c.failed && !c.nothing)) return mine.some((c) => c.nothing)
    ? `rule ${rule.id}: its checks find nothing to check with the rule broken (${file}): the answer must do the work and break the rule, see ${log}`
    : `rule ${rule.id}: its checks pass with the rule broken (${file}), so they cannot see the rule, see ${log}`;
  const others = [...new Set([...casesByRule(cases, rules).rules.values()].flat().filter((c) => c.failed && !mine.includes(c)).map((c) => c.name))];
  if (others.length) return `rule ${rule.id}: with the rule broken (${file}) checks of other rules fail too: ${listed(others)}; break this rule only, see ${log}`;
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

const filesUnder = (dir: string, rel = ""): string[] => readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => {
  const p = rel ? `${rel}/${e.name}` : e.name;
  return e.isDirectory() ? filesUnder(dir, p) : [p];
});

/** Use Git's view of paths and changes without adding pack contents to the developer's object database. */
function checkAnswer(wt: string, base: string, patch: string, tests: string, seen: Set<string>): string | null {
  const temp = mkdtempSync(join(tmpdir(), "orcanaut-answer-"));
  try {
    const objects = join(temp, "objects");
    mkdirSync(objects);
    const original = git(wt, ["rev-parse", "--path-format=absolute", "--git-path", "objects"]);
    if (original.status !== 0) return "cannot locate the Git object database";
    const env = { GIT_INDEX_FILE: join(temp, "index"), GIT_OBJECT_DIRECTORY: objects, GIT_ALTERNATE_OBJECT_DIRECTORIES: original.stdout.trim() };
    if (git(wt, ["read-tree", base], env).status !== 0 || git(wt, ["apply", "--cached", "--whitespace=nowarn", patch], env).status !== 0) {
      return "does not apply at " + base.slice(0, 10);
    }
    const args = ["diff", "--cached", "--no-ext-diff", "--no-textconv", "--no-renames"];
    const changed = git(wt, [...args, "--name-only", "-z", base], env);
    const diff = git(wt, [...args, "-w", "--ignore-blank-lines", base], env);
    if (changed.status !== 0 || diff.status !== 0) return "cannot be compared with the starting commit";
    for (const p of changed.stdout.split("\0").filter(Boolean)) {
      if (existsSync(join(tests, p))) return "touches the rule checks";
    }
    if (/^(?:new file mode|new mode) (?:120000|160000)|^Binary files/m.test(diff.stdout)) return "contains a link, submodule or binary";
    if (!diff.stdout.trim()) return "has no changes";
    if (seen.has(diff.stdout)) return "duplicates another answer";
    seen.add(diff.stdout);
    return null;
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

/**
 * Checks every task in one temporary worktree (reused from task to task): install, the rule checks copied in, the test
 * command must fail and no rule read as kept; the solution applied, the whole suite must pass; then each rule-broken
 * answer (check V4) and each other correct solution runs on a clean copy of the commit. Every run is the full test
 * command, as an eval runs it. The report (junit.xml or *.trx) is read from where the command writes it (/logs/verifier is
 * replaced by a folder of the check); a recognised runner gets its reporter added (reportPlan).
 */
export async function checkTasks(tasksDir: string, check: PackFileCheck, o: CheckOptions): Promise<TaskOutcome[]> {
  const ids = check.tasks.filter((t) => !o.only || o.only.includes(t));
  const wt = mkdtempSync(join(tmpdir(), "orcanaut-validate-"));
  const results: TaskOutcome[] = [];
  let added = false;
  try {
    for (const id of ids) {
      const t0 = Date.now();
      const spec = check.specs[id] ?? {};
      const base = String(spec.baseCommit);
      const validation: Validation = structuredClone(check.validation?.[id]) ?? { id, status: "not_run", alternatives: [], review: { source: "none", status: "not_run" } };
      const logs = join(o.logDir, id);
      mkdirSync(logs, { recursive: true });
      // a missing module is the environment's only with the reference solution, which has every file: elsewhere it is the answer's own
      const infrastructure = (step: string, code: number) => [124, 126, 127].includes(code) || (step === "with"
        ? /(?:command not found|could not be found|cannot find module|ModuleNotFoundError|error NU\d+|NETSDK10\d+|missing dependency|no such file or directory)/i
        : /(?:command not found|error NU\d+|NETSDK10\d+|could not resolve dependencies)/i).test(readFileSync(join(logs, step + ".log"), "utf8"));
      const done = (status: TaskOutcome["status"], reason?: string, ruleBroken?: TaskOutcome["ruleBroken"]) => {
        if (status === "failed") {
          if (validation.status !== "infra_error") validation.status = "failed";
          validation.reason = reason;
        }
        const r: TaskOutcome = { id, status, validation, ...(reason ? { reason } : {}), seconds: (Date.now() - t0) / 1000, logs, ...(ruleBroken ? { ruleBroken } : {}) };
        results.push(r);
        const ok = `  fails without the solution, passes with it and with every other solution; each rule-broken answer fails its rule's checks (${ruleBroken?.rules.join(", ")}: ${ruleBroken?.seconds.toFixed(1)}s)`;
        o.say(`${status === "passed" ? "PASS" : "FAIL"}  ${id}  ${r.seconds.toFixed(1)}s${reason ? `  ${reason}` : ok}`);
      };
      // a clean copy of the starting commit; ignored files (dependencies, build output) stay for the next task
      const co = added ? git(wt, ["checkout", "-f", "--detach", base]) : git(o.repo, ["worktree", "add", "--detach", "--force", wt, base]);
      if (co.status !== 0) { done("failed", `cannot check out ${base.slice(0, 10)}: ${co.stderr.trim().split("\n").pop()}`); continue; }
      added = true;
      if (!gitOk(wt, ["clean", "-ffdxq"])) { done("failed", "Cannot clean the validation worktree"); continue; }
      const run = async (step: string, cmd: string) => {
        const junit = join(logs, "junit", step);
        rmSync(junit, { recursive: true, force: true });
        mkdirSync(junit, { recursive: true });
        const code = await sh(cmd.replaceAll("/logs/verifier", junit), wt, join(logs, `${step}.log`), o.timeoutSec);
        const xml = testReport(readdirSync(junit).filter(isReportFile).map((name) => ({ name, text: readFileSync(join(junit, name), "utf8") })));
        return { code, ok: passed(code, xml), xml };
      };
      if (o.install) {
        const i = await run("install", o.install);
        if (!i.ok) validation.status = "infra_error";
        if (i.code === 127) { done("failed", `the install command cannot run here (see ${join(logs, "install.log")})`); continue; }
        if (!i.ok) { done("failed", `the install command fails at ${base.slice(0, 10)}, see ${join(logs, "install.log")}`); continue; }
      }
      cpSync(join(tasksDir, id, "tests"), wt, { recursive: true });
      // the reporter of a recognised runner (dotnet test → TRX, pytest, vitest, node --test → JUnit), before testArgs
      const plan = reportPlan(o.test, { dotnetMtp: /\bdotnet\b/.test(o.test) && repoUsesMtp(o.repo, base) });
      const test = plan.kind === "added" ? plan.command : o.test;
      const without = await run("without", test);
      const limit = without.code === 124 ? `the tests without the solution timed out after ${o.timeoutSec}s, see ${join(logs, "without.log")}`
        : without.code === 127 ? `the test command cannot run here (see ${join(logs, "without.log")})`
        : !without.xml && infrastructure("without", without.code) ? "Cannot run tests on the starting commit. Check the runtime and the dependencies in without.log" : null;
      if (limit) {
        validation.status = "infra_error";
        done("failed", limit);
        continue;
      }
      const checked = taskRules(spec);
      const kept = unsolvedProblem(reportCases(without.xml), checked);
      if (kept) { done("failed", kept); continue; }
      if (without.ok) { done("failed", `the rule checks pass without the solution: they must fail at the starting commit, see ${join(logs, "without.log")}`); continue; }
      const fingerprints = new Set<string>();
      const prepare = async (file: string, step: string): Promise<string | null> => {
        if (!gitOk(wt, ["checkout", "-f", "--detach", base]) || !gitOk(wt, ["clean", "-ffdxq"])) return "Cannot reset the worktree";
        if (o.install && !(await run(step + "-install", o.install)).ok) {
          validation.status = "infra_error";
          return "The install command failed for " + file;
        }
        const patch = resolve(tasksDir, id, file);
        const invalid = checkAnswer(wt, base, patch, join(tasksDir, id, "tests"), fingerprints);
        if (invalid) return file + " " + invalid;
        const result = git(wt, ["apply", "--binary", "--whitespace=nowarn", patch]);
        if (result.status !== 0) return file + " does not apply at " + base.slice(0, 10) + ": " + result.stderr.trim().split("\n")[0];
        cpSync(join(tasksDir, id, "tests"), wt, { recursive: true });
        return null;
      };
      const unapplied = await prepare("solution.patch", "with");
      if (unapplied) { done("failed", unapplied); continue; }
      const withSol = await run("with", test);
      if (!withSol.ok && infrastructure("with", withSol.code)) validation.status = "infra_error";
      if (withSol.code === 124) { done("failed", `the tests with the solution timed out after ${o.timeoutSec}s, see ${join(logs, "with.log")}`); continue; }
      if (!withSol.ok) { done("failed", `the test suite fails with the reference solution, see ${join(logs, "with.log")}`); continue; }
      // check V4: per rule, a clean copy of the commit with the rule checks and the rule-broken answer in place of the solution
      const rules = checked;
      if (!rules.length) { done("failed", "the task checks no rule: list the skill's rules it checks in task.yaml (rules), each with rule-broken/<id>.patch"); continue; }
      const reference = reportCases(withSol.xml);
      if (withSol.xml === null) { done("failed", `the test command writes no test report (JUnit junit.xml or TRX *.trx in /logs/verifier), so the rule checks cannot be read: ${plan.kind === "none" ? `${plan.why}; to fix: ${plan.howTo}` : REPORT_HOW_TO}`); continue; }
      const ran = casesByRule(reference.filter((c) => c.ran), rules).rules;
      const missing = rules.find((r) => !ran.get(r.id)?.length);
      if (missing) { done("failed", `rule ${missing.id}: no check of the rule ran with the reference solution (a test case whose name contains ${ruleTestMarks(missing).join(" or ")}), see ${join(logs, "with.log")}`); continue; }
      const v0 = Date.now();
      let problem: string | null = null;
      for (const rule of rules) {
        const file = `${RULE_BROKEN_DIR}/${rule.id}.patch`;
        problem = await prepare(file, "broken-" + rule.id);
        if (problem) break;
        const step = `broken-${rule.id}` as const;
        const r = await run(step, test);
        if ([124, 126, 127].includes(r.code) || !sameCases(reference, reportCases(r.xml), rules)) {
          problem = `rule ${rule.id}: other rule checks ran with ${file} than with the reference solution, see ${join(logs, `${step}.log`)}`;
          if (infrastructure(step, r.code)) validation.status = "infra_error";
          break;
        }
        problem = ruleBrokenProblem(rule, rules, r.code, r.xml, join(logs, `${step}.log`), plan.kind === "none" ? `${plan.why}; to fix: ${plan.howTo}` : undefined);
        if (problem) break;
      }
      if (problem) { done("failed", problem); continue; }
      const timing = { rules: rules.map((r) => r.id), seconds: (Date.now() - v0) / 1000 };
      const text = (file: string) => readFileSync(join(tasksDir, id, file), "utf8");
      const chosen = chosenNames({ solution: text("solution.patch"), tests: filesUnder(join(tasksDir, id, "tests")).map((f) => `${f}\n${text(`tests/${f}`)}`).join("\n"), instruction: text("instruction.md"),
        inProject: (name) => gitOk(o.repo, ["grep", "-q", "-w", "-F", "-e", name, base]) || git(o.repo, ["ls-tree", "-r", "--name-only", base]).stdout.split(/[\n/]/).includes(name) });
      let shared = chosen;
      for (const alt of validation.alternatives) {
        const file = `alternatives/${alt.id}.patch`, step = `alternative-${alt.id}`, log = join(logs, `${step}.log`);
        problem = await prepare(file, step);
        if (problem) {
          alt.status = validation.status === "infra_error" ? "infra_error" : problem.includes("duplicates") ? "duplicate" : "invalid_patch";
          break;
        }
        const r = await run(step, test);
        if (infrastructure(step, r.code) && !r.ok) {
          validation.status = alt.status = "infra_error";
          problem = `${file}: a tool or a dependency is missing, or the tests timed out, see ${log}`;
          break;
        }
        const cases = reportCases(r.xml), uses = sharedNames(chosen, text(file));
        problem = alternativeProblem({ file, ok: r.ok, cases, sameCases: sameCases(reference, cases, rules), rules, missing: chosen.filter((n) => !uses.includes(n)), log });
        alt.status = problem ? "failed" : "passed";
        if (problem) break;
        shared = shared.filter((n) => uses.includes(n));
      }
      if (!problem && validation.review.status === "contradiction") problem = "Independent review reports a contradiction. Resolve it and review again.";
      if (problem) { done("failed", problem, timing); continue; }
      if (shared.length) validation.names = shared.slice(0, 10);
      validation.status = validation.review.status === "not_run" ? "not_run" : validation.review.status === "uncertain" ? "uncertain" : "passed";
      done("passed", undefined, timing);
    }
  } finally {
    if (added) git(o.repo, ["worktree", "remove", "--force", wt]);
    rmSync(wt, { recursive: true, force: true });
    git(o.repo, ["worktree", "prune"]);
  }
  return results;
}
