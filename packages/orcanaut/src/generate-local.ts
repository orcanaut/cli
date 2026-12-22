// orcanaut pack generate --local (design skill-evals-next.md §3.11, owner's decisions O7, O11, O12): a task pack
// generated and validated on this machine, in a temporary git worktree of the user's checkout (their working tree is
// never touched), with the user's own coding agent on their own subscription. No Docker, no credits.
//
// The generator's instructions (its prompts and the task schema) are fetched from Orcanaut's API at the start
// (GET /v1/generation-instructions, every plan, no credits); they are not part of this open-source CLI. The pack records
// their version and SHA-256 in pack.yaml (`generator`), and Orcanaut reads it when the pack is pushed or imported.
//
// Steps: (1) the agent reads the skill and plans: the rule list and one entry per task (rules.yaml, plan.yaml);
// (2) one agent session per task writes its folder: instruction, hidden tests (rule tests named Convention_<rule>_),
// the reference solution and one rule-broken answer per rule; (3) the pack is checked here: the format, then every task
// as `pack validate` checks it (V1 fails without the solution, V2 passes with it, V4 each rule-broken answer fails its
// rule's tests), and the instruction against the skill's rules with the agent as the judge (V3). A task that fails goes
// back to its session with the reason, up to --rounds more times; one that still fails is left out of the pack.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse, stringify } from "yaml";
import { EXIT, ExitError } from "./errors.js";
import { checkPackFolder, checkTasks, type TaskOutcome } from "./pack-check.js";
import { PACK_FORMAT_VERSION, TASK_ID_PATTERN } from "./pack-format.js";

/** What GET /v1/generation-instructions answers (the fields the CLI reads). */
export interface GenerationInstructions {
  version: string;
  sha256: string;
  status: string;
  prompts: Record<"plan" | "task" | "leakJudge", { text: string; sha256: string; vars: string[] }>;
}

export type GenStep = "plan" | "task" | "leakJudge";

/** One run of the user's agent: the prompt on stdin, in cwd; its stdout. */
export interface AgentRun { step: GenStep; prompt: string; cwd: string; dirs: string[]; taskId?: string; packDir: string; timeoutSec: number; log: string }
export type Agent = (r: AgentRun) => Promise<{ code: number; stdout: string }>;

/**
 * The default agent: Claude Code headless (`claude -p`), on the subscription it is logged in with. It may read and
 * write the worktree and the pack's staging folder and run commands there (it builds and runs the tests); the leak
 * judge only reads. --agent-command replaces it with any command that takes the prompt on stdin (ORCANAUT_GEN_STEP,
 * ORCANAUT_GEN_TASK and ORCANAUT_PACK_DIR in its environment).
 */
export function commandAgent(command?: string): Agent {
  return (r) => new Promise((done) => {
    const tools = r.step === "leakJudge" ? ["Read", "Glob", "Grep"] : ["Bash", "Read", "Edit", "Write", "Glob", "Grep"];
    const [cmd, args, shell] = command
      ? ["bash", ["-c", command], true]
      : ["claude", ["-p", "--output-format", "text", "--permission-mode", "acceptEdits", "--allowedTools", ...tools, ...r.dirs.flatMap((d) => ["--add-dir", d])], false];
    const child = spawn(cmd, args as string[], {
      cwd: r.cwd, stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, ORCANAUT_GEN_STEP: r.step, ORCANAUT_GEN_TASK: r.taskId ?? "", ORCANAUT_PACK_DIR: r.packDir, ...(shell ? { ORCANAUT_GEN_DIRS: r.dirs.join("\n") } : {}) },
    });
    let stdout = "", log = "";
    child.stdout.on("data", (b: Buffer) => { stdout += b; log += b; });
    child.stderr.on("data", (b: Buffer) => { log += b; });
    const timer = setTimeout(() => child.kill("SIGKILL"), r.timeoutSec * 1000);
    const finish = (code: number) => { clearTimeout(timer); writeFileSync(r.log, `$ ${command ?? "claude -p"} (${r.step}${r.taskId ? ` ${r.taskId}` : ""})\n${log}\n[exit ${code}]\n`, { flag: "a" }); done({ code, stdout }); };
    child.on("error", () => finish(127));
    child.on("close", (code, signal) => finish(signal ? 124 : code ?? 1));
    child.stdin.on("error", () => {});
    child.stdin.end(r.prompt);
  });
}

/** Whether the default agent can start (claude on the PATH). */
export const claudeMissing = () => spawnSync("claude", ["--version"], { stdio: "ignore" }).status !== 0;

/** A prompt with its {{placeholders}} filled; a placeholder the instructions name but the CLI has no value for throws. */
export function renderPrompt(p: { text: string; vars: string[] }, values: Record<string, string>): string {
  for (const v of p.vars) if (!(v in values)) throw new ExitError(EXIT.infra, `the generation instructions need {{${v}}}, which this CLI does not know: update orcanaut`);
  return p.text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => (k in values ? values[k]! : m));
}

/** The rule list and the plan the agent wrote in step 1. */
export interface PlanRule { id: string; text?: string; from?: string; testable?: string }
export interface PlanTask { id: string; rules: string[]; [k: string]: unknown }

/** Reads rules.yaml and plan.yaml; problems as text (the plan step is asked again with them). */
export function readPlan(dir: string, target: number): { rules: PlanRule[]; tasks: PlanTask[]; problems: string[] } {
  const problems: string[] = [];
  const load = (f: string): Record<string, unknown> => {
    try { return (parse(readFileSync(join(dir, f), "utf8")) ?? {}) as Record<string, unknown>; } catch (e) { problems.push(`${f}: ${existsSync(join(dir, f)) ? `not valid YAML (${(e as Error).message.split("\n")[0]})` : "missing"}`); return {}; }
  };
  const rawRules = Array.isArray(load("rules.yaml").rules) ? (load("rules.yaml").rules as Record<string, unknown>[]) : [];
  const rules = rawRules.filter((r) => r && typeof r.id === "string").map((r) => ({ id: String(r.id), ...(typeof r.text === "string" ? { text: r.text } : {}),
    ...(typeof r.from === "string" ? { from: r.from } : {}), testable: String(r.testable ?? "yes") }));
  if (!rules.length) problems.push("rules.yaml: no rules (rules: a list of { id, text, testable, … })");
  const ids = new Set(rules.map((r) => r.id));
  const raw = Array.isArray(load("plan.yaml").tasks) ? (load("plan.yaml").tasks as Record<string, unknown>[]) : [];
  const seen = new Set<string>();
  const tasks: PlanTask[] = [];
  for (const t of raw) {
    const id = String(t?.id ?? "");
    const rs = Array.isArray(t?.rules) ? t.rules.map(String) : [];
    if (!new RegExp(TASK_ID_PATTERN).test(id) || seen.has(id)) { problems.push(`plan.yaml: task id ${JSON.stringify(id)} is not a valid, unique id`); continue; }
    const unknown = rs.filter((r) => !ids.has(r));
    if (!rs.length || unknown.length) { problems.push(`plan.yaml: task ${id}: rules ${unknown.length ? `${unknown.join(", ")} not in rules.yaml` : "missing"}`); continue; }
    seen.add(id);
    tasks.push({ ...t, id, rules: rs });
  }
  if (!tasks.length) problems.push("plan.yaml: no usable task (tasks: a list of { id, rules, site, ticket, temptation, difficulty })");
  return { rules, tasks: tasks.slice(0, target), problems };
}

/** The judge's answer: the leaks it found, or null when the answer is not the JSON asked for. */
export function parseLeaks(stdout: string): { rule?: string; quote?: string }[] | null {
  const m = /\{[\s\S]*"leaks"[\s\S]*\}/.exec(stdout);
  if (!m) return null;
  try { const j = JSON.parse(m[0]) as { leaks?: unknown }; return Array.isArray(j.leaks) ? (j.leaks as { rule?: string; quote?: string }[]) : null; } catch { return null; }
}

const git = (cwd: string, args: string[]) => spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });

export interface LocalGenerateOptions {
  skill: string;
  skillDir: string;
  repo: string;
  /** owner/name of the repository on GitHub (pack.yaml repo) */
  repoSlug: string;
  test: string;
  install?: string;
  target: number;
  /** repair rounds after the first: a failing task goes back to its session with the reason */
  rounds: number;
  leakCheck: boolean;
  timeoutSec: number;
  agentTimeoutSec: number;
  out: string;
  instructions: GenerationInstructions;
  agent: Agent;
  agentName: string;
  cliVersion: string;
  logDir: string;
  say: (line: string) => void;
}

export interface LocalGenerateResult { out: string; tasks: TaskOutcome[]; dropped: { id: string; reason: string }[]; rules: PlanRule[]; head: string }

/** The whole local generation; throws ExitError when nothing usable came out. */
export async function generateLocal(o: LocalGenerateOptions): Promise<LocalGenerateResult> {
  const head = git(o.repo, ["rev-parse", "HEAD"]).stdout.trim();
  if (!/^[0-9a-f]{40}$/.test(head)) throw new ExitError(EXIT.config, `${o.repo} has no commit: run in your checkout of the project's repository`);
  const staging = mkdtempSync(join(tmpdir(), "orcanaut-gen-pack-"));
  const wt = mkdtempSync(join(tmpdir(), "orcanaut-gen-work-"));
  const add = git(o.repo, ["worktree", "add", "--detach", "--force", wt, head]);
  if (add.status !== 0) throw new ExitError(EXIT.config, `cannot make a worktree of ${o.repo}: ${add.stderr.trim()}`);
  const clean = () => { git(wt, ["checkout", "-f", "--detach", head]); git(wt, ["clean", "-fdq"]); };
  // Ctrl-C or a kill: the temporary worktree and the staging folder go too (the finally below does not run then)
  const removeAll = () => {
    git(o.repo, ["worktree", "remove", "--force", wt]);
    rmSync(wt, { recursive: true, force: true });
    git(o.repo, ["worktree", "prune"]);
    rmSync(staging, { recursive: true, force: true });
  };
  const onSignal = (sig: NodeJS.Signals) => { removeAll(); process.exit(sig === "SIGINT" ? 130 : 143); };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);
  const p = o.instructions.prompts;
  const common = { skillName: o.skill, skillDir: o.skillDir, head, install: o.install ?? "(none: the test command installs what it needs)", test: o.test, packDir: staging };
  const agentLog = join(o.logDir, "agent.log");
  const run = async (step: GenStep, prompt: string, taskId?: string, dirs = [staging, o.skillDir]) => {
    const r = await o.agent({ step, prompt, cwd: wt, dirs, packDir: staging, timeoutSec: o.agentTimeoutSec, log: agentLog, ...(taskId ? { taskId } : {}) });
    if (r.code === 127) throw new ExitError(EXIT.config, `the agent cannot start (${o.agentName}): install Claude Code and log in (claude), or pass --agent-command <cmd>`);
    return r;
  };
  try {
    if (o.install) {
      o.say(`Installing in the generator's worktree: ${o.install}`);
      const i = spawnSync("bash", ["-c", o.install], { cwd: wt, encoding: "utf8", timeout: o.timeoutSec * 1000 });
      if (i.status !== 0) throw new ExitError(EXIT.config, `the install command fails at ${head.slice(0, 10)}: ${(i.stderr || i.stdout).trim().split("\n").slice(-3).join(" ")}`);
    }
    // (1) the rule list and the plan, asked once more with the problems when they are not usable
    o.say(`Step 1: the agent reads skill ${o.skill} and plans ${o.target} task(s) (rules.yaml, plan.yaml)`);
    let plan = { rules: [] as PlanRule[], tasks: [] as PlanTask[], problems: ["not written"] };
    for (let attempt = 0; attempt < 2 && plan.problems.length; attempt++) {
      const extra = attempt ? `\n\nYour previous files had these problems; write both files again:\n${plan.problems.map((x) => `- ${x}`).join("\n")}\n` : "";
      const r = await run("plan", renderPrompt(p.plan, { ...common, target: String(o.target) }) + extra);
      if (r.code !== 0 && !existsSync(join(staging, "plan.yaml"))) throw new ExitError(EXIT.infra, `the agent stopped in the plan step (exit ${r.code}), see ${agentLog}`);
      clean();
      plan = readPlan(staging, o.target);
    }
    if (!plan.tasks.length) throw new ExitError(EXIT.fail, `the plan has no usable task: ${plan.problems.join("; ")} (see ${agentLog})`);
    for (const x of plan.problems) o.say(`  note: ${x}`);
    const testable = plan.rules.filter((r) => r.testable === "yes");
    o.say(`  ${plan.rules.length} rule(s), ${testable.length} testable; ${plan.tasks.length} task(s) planned`);
    const rulesText = stringify({ rules: plan.rules }, { lineWidth: 0 });
    const writeManifest = () => writeFileSync(join(staging, "pack.yaml"), stringify({
      formatVersion: PACK_FORMAT_VERSION, skill: o.skill, repo: o.repoSlug, commit: head, name: o.skill, source: "targeted",
      generatedAt: new Date().toISOString(), target: o.target,
      generator: { instructions: o.instructions.version, sha256: o.instructions.sha256, where: "local", agent: o.agentName, cli: o.cliVersion },
      rules: plan.rules.map((r) => ({ id: r.id, ...(r.text ? { text: r.text } : {}), ...(r.testable ? { testable: r.testable } : {}) })),
    }, { lineWidth: 0 }));

    // (2) and (3): every task written, then checked; the failing ones go back with the reason
    const feedback = new Map<string, string>();
    const passed = new Map<string, TaskOutcome>();
    let pending = plan.tasks.map((t) => t.id);
    for (let round = 0; round <= o.rounds && pending.length; round++) {
      o.say(round ? `Round ${round + 1}: ${pending.length} task(s) back to the agent with the reason` : `Step 2: the agent writes ${pending.length} task(s), one session each`);
      for (const id of pending) {
        const t = plan.tasks.find((x) => x.id === id)!;
        rmSync(join(staging, id), { recursive: true, force: true });
        const fb = feedback.get(id);
        const prompt = renderPrompt(p.task, { ...common, rules: rulesText, task: stringify(t, { lineWidth: 0 }), taskId: id,
          feedback: fb ? `## Your previous attempt failed the check\n\nWrite the task again so that it passes:\n\n${fb}\n` : "" });
        const r = await run("task", prompt, id);
        clean();
        o.say(`  ${existsSync(join(staging, id, "task.yaml")) ? "wrote" : "no task.yaml for"} ${id}${r.code ? ` (agent exit ${r.code})` : ""}`);
      }
      // the format of the whole staging pack; a task with a format problem fails without running
      writeManifest();
      const tops = readdirSync(staging).filter((f) => f === "rules.yaml" || f === "plan.yaml");
      const keep = new Map(tops.map((f) => [f, readFileSync(join(staging, f))]));
      for (const f of tops) rmSync(join(staging, f));
      for (const d of readdirSync(staging)) if (!plan.tasks.some((t) => t.id === d) && d !== "pack.yaml") rmSync(join(staging, d), { recursive: true, force: true });
      const check = checkPackFolder(staging, { skill: o.skill });
      for (const [f, b] of keep) writeFileSync(join(staging, f), b);
      const formatBad = new Map<string, string[]>();
      for (const e of check.errors) { const id = pending.find((x) => e.startsWith(`${x}/`)); if (id) formatBad.set(id, [...(formatBad.get(id) ?? []), e]); }
      const runnable = pending.filter((id) => !formatBad.has(id) && check.tasks.includes(id));
      o.say(`Step 3: checking ${runnable.length} task(s) in a temporary worktree (fails without the solution, passes with it, each rule-broken answer fails its rule's tests)`);
      const results = runnable.length ? await checkTasks(staging, check, { repo: o.repo, test: o.test, ...(o.install ? { install: o.install } : {}), timeoutSec: o.timeoutSec, logDir: join(o.logDir, `round-${round + 1}`), say: (l) => o.say(`  ${l}`), only: runnable }) : [];
      const next: string[] = [];
      for (const id of pending) {
        const res = results.find((x) => x.id === id);
        let why = formatBad.get(id)?.join("\n") ?? (!check.tasks.includes(id) ? `${id}/: the task folder is missing` : res?.status !== "passed" ? res?.reason ?? "not checked" : null);
        if (!why && o.leakCheck) {
          // V3: the instruction must not give a rule away (the agent without the skill gets it too)
          const instruction = readFileSync(join(staging, id, "instruction.md"), "utf8");
          const j = await run("leakJudge", renderPrompt(p.leakJudge, { skillDir: o.skillDir, instruction }), id, [o.skillDir]);
          const leaks = parseLeaks(j.stdout);
          if (leaks === null) why = "the rules leak check got no answer from the agent (it must answer {\"leaks\": […]}); try again";
          else if (leaks.length) why = `the instruction gives a rule away: ${leaks.map((l) => `${l.rule ?? "a rule"} ("${l.quote ?? ""}")`).join("; ")}. Rewrite instruction.md without it; only the hidden tests check the rules`;
          if (why) o.say(`  FAIL  ${id}  rules leak check (V3): ${why.split("\n")[0]}`);
        }
        if (why) { feedback.set(id, why); next.push(id); } else passed.set(id, res!);
      }
      pending = next;
    }

    // the pack: only the tasks that passed, pack.yaml last
    const dropped = pending.map((id) => ({ id, reason: feedback.get(id) ?? "failed the check" }));
    if (!passed.size) throw new ExitError(EXIT.fail, `no task passed the check after ${o.rounds + 1} round(s): ${dropped.map((d) => `${d.id}: ${d.reason.split("\n")[0]}`).join("; ")}. Logs in ${o.logDir}`);
    rmSync(o.out, { recursive: true, force: true });
    mkdirSync(o.out, { recursive: true });
    for (const id of passed.keys()) cpSync(join(staging, id), join(o.out, id), { recursive: true });
    writeManifest();
    cpSync(join(staging, "pack.yaml"), join(o.out, "pack.yaml"));
    return { out: o.out, tasks: [...passed.values()], dropped, rules: plan.rules, head };
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    removeAll();
  }
}

/** The skill's folder: --skill-dir, else the usual places in the repository. */
export function findSkillDir(repo: string, skill: string, given?: string): string {
  if (given) {
    const d = resolve(given);
    if (!existsSync(join(d, "SKILL.md"))) throw new ExitError(EXIT.config, `${d} has no SKILL.md: --skill-dir is the skill's folder`);
    return d;
  }
  for (const rel of [`.claude/skills/${skill}`, `.agents/skills/${skill}`, `skills/${skill}`]) if (existsSync(join(repo, rel, "SKILL.md"))) return join(repo, rel);
  throw new ExitError(EXIT.config, `skill ${skill} is not in .claude/skills, .agents/skills or skills of ${repo}: pass --skill-dir <folder with SKILL.md>`);
}
