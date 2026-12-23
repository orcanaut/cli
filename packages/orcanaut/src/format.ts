// Plain text output: tables, numbers, verdicts and the text form of a report.
import type { Estimate, Eval, EvalPhase, Progress, EvalSummary, Verdict } from "./types.js";

/**
 * Text that is safe to write to a terminal: escape sequences (CSI, OSC such as the clipboard write
 * OSC 52, and other ESC sequences) are removed, then every other C0/C1 control character but newline
 * and tab; a CR of a CRLF ends the line, a lone CR (which can overwrite a printed line) is removed.
 * Server, model and skill text reaches the terminal only through this when stdout or stderr is one.
 */
export function terminalSafe(text: string): string {
  return text
    .replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]/g, "") // CSI
    .replace(/(?:\x1b[\]PX^_]|[\x90\x98\x9d-\x9f])[\s\S]*?(?:\x07|\x1b\\|\x9c|$)/g, "") // OSC, DCS, SOS, PM, APC
    .replace(/\x1b[ -/]*[0-~]?/g, "") // other ESC sequences
    .replace(/\r\n/g, "\n")
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "");
}

export function table(head: string[], rows: string[][]): string {
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const line = (r: string[]) => r.map((c, i) => (i === r.length - 1 ? c : c.padEnd(widths[i]!))).join("  ").trimEnd();
  return [line(head), ...rows.map(line)].join("\n");
}

/** Orcanaut Cloud on the web, where the organization is administered (members, tokens, GitHub, billing, new projects). */
export const WEB = "https://cloud.orcanaut.com";
export const webUrl = (path: string) => `${WEB}/${path}`;

export const usd = (n: number | null | undefined) => (n == null ? "-" : `$${n.toFixed(2)}`);

const value = (x: Estimate | number | null | undefined): number | null =>
  x == null ? null : typeof x === "number" ? x : typeof x.value === "number" ? x.value : null;

export const pct = (x: Estimate | number | null | undefined) => {
  const v = value(x);
  return v == null ? "n/a" : `${Math.round(v * 100)}%`;
};

const interval = (x: Estimate | number | null | undefined, f: (n: number) => string) =>
  x && typeof x === "object" && typeof x.ciLow === "number" && typeof x.ciHigh === "number" ? ` [${f(x.ciLow)}, ${f(x.ciHigh)}]` : "";

export const versionLabel = (e: Pick<Eval, "candidate" | "baseline">) =>
  e.baseline.kind === "version" ? `v${e.baseline.version} → v${e.candidate.version}` : `without skill → v${e.candidate.version}`;

export function progressText(p: Progress | undefined): string {
  if (!p) return "";
  const parts: string[] = [];
  if (p.phase) parts.push(p.phase);
  if (typeof p.tasksTotal === "number") parts.push(`${p.tasksDone ?? 0}/${p.tasksTotal} tasks`);
  if (typeof p.spentUsd === "number") parts.push(`${usd(p.spentUsd)} spent`);
  if (p.message) parts.push(p.message);
  return parts.join(", ");
}

export const PHASE_NAMES: Record<EvalPhase["id"], string> = {
  pack: "Task pack", prepare: "Prepare", run: "Run agents", verify: "Verify", verdict: "Verdict",
};
const ARM = { candidate: "new", baseline: "previous" } as const;
/** The previous version first, then the new one. */
const ARM_ORDER: Record<string, number> = { baseline: 0, candidate: 1 };

/** "2m 05s", "41s". */
export function seconds(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}

/**
 * One phase as a line: `[1/5] Task pack  reused pack 5 (skipped)`, `[3/5] Run agents  31/48 (previous 15/24, new
 * 16/24, $1.20)`. In parentheses: the status unless it runs, runs per version, the cost when there is one, the time an
 * ended phase took.
 */
export function phaseLine(p: EvalPhase, i: number, n: number): string {
  const what = p.id === "run" && typeof p.total === "number" ? `${p.done ?? 0}/${p.total}`
    : p.id === "verify" && typeof p.total === "number" && p.status !== "waiting" ? `${p.done ?? 0}/${p.total} verified, ${p.passed ?? 0} passed`
    : p.id === "verdict" && p.verdict ? verdictText(p.verdict)
    : (p.detail ?? "");
  const extra: string[] = [];
  if (p.status !== "running") extra.push(p.status);
  if (p.id === "run" && p.arms?.length) extra.push([...p.arms].sort((a, b) => ARM_ORDER[a.arm] - ARM_ORDER[b.arm]).map((a) => `${ARM[a.arm] ?? a.arm} ${a.done}/${a.total}`).join(", "));
  if (typeof p.costUsd === "number" && p.costUsd > 0) extra.push(usd(p.costUsd));
  if (p.resumed) extra.push(p.resumed === 1 ? "resumed" : `resumed ${p.resumed}x`);
  if ((p.status === "done" || p.status === "failed") && p.startedAt && p.finishedAt) extra.push(seconds(Date.parse(p.finishedAt) - Date.parse(p.startedAt)));
  const tail = [what, extra.length ? `(${extra.join(", ")})` : ""].filter(Boolean).join(" ");
  return `[${i + 1}/${n}] ${PHASE_NAMES[p.id] ?? p.id}${tail ? `  ${tail}` : ""}`;
}

export const phaseLines = (phases: EvalPhase[] | null | undefined): string[] => (phases ?? []).map((p, i, all) => phaseLine(p, i, all.length));

/** The phase that runs now as a short cell for lists: `3/5 Run agents 31/48`; the last ended one when none runs. */
export function currentPhase(phases: EvalPhase[] | null | undefined): string {
  if (!phases?.length) return "";
  let i = phases.findIndex((p) => p.status === "running");
  if (i < 0) i = phases.map((p) => p.status !== "waiting").lastIndexOf(true);
  if (i < 0) return "";
  return phaseLine(phases[i]!, i, phases.length).replace(/^\[(\d+\/\d+)\] /, "$1 ").replace(/  /, " ");
}

const BASIS = { project: "from earlier runs of this skill on this project", organization: "from earlier runs in this organization", default: "no runs yet, a cautious default" } as const;

/** The estimate before a start: the total, how it is made up, and warnings when it likely does not fit. */
export function estimateLines(e: Eval): string[] {
  const x = e.estimate;
  if (!x) return [`Estimate: ${usd(e.estimateUsd)}, budget ${usd(e.budgetUsd)}`];
  const out = [`Estimate: ${usd(x.usd)} for ${x.totalRuns} runs (${x.tasks} ${x.tasks === 1 ? "task" : "tasks"} x ${x.runs} runs x ${x.totalRuns / Math.max(1, x.tasks * x.runs)} versions) at about ${usd(x.perRunUsd)} a run (${BASIS[x.basis] ?? x.basis})${x.reusedRuns ? `, of which ${x.reusedRuns} of the previous version's runs are reused from earlier evals (not paid again; --fresh runs them)` : ""}${x.packUsd > 0 ? ` plus ${usd(x.packUsd)} for the task pack` : ""}; budget ${usd(x.budgetUsd)}`];
  out.push(...pluginStepsLines(e));
  out.push(...skillStartLines(e));
  for (const w of x.warnings) out.push(`Warning: ${w}`);
  if (x.warnings.length) out.push("If the budget runs out, the eval pauses and keeps its finished runs: orcanaut eval resume <id> continues it.");
  return out;
}

/** How the eval's runs reach the skill (eval.skillStart): one line; nothing for an eval without a recorded mode. */
export function skillStartLines(e: Pick<Eval, "skillStart" | "kind">): string[] {
  const s = e.skillStart;
  if (!s) return [];
  if (s.mode === "explicit") return [e.kind === "plugin"
    ? "Skill start: each changed skill's own step tells the runs to use that skill; the whole plugin lets the agent choose."
    : "Skill start: every run of a version with the skill is told to use it. This eval does not measure whether the agent would find the skill by itself."];
  return [`Skill start: the agent chooses the skills itself.${s.reason ? ` ${s.reason}` : ""}`];
}

/**
 * A report's skillStart: told to use the skill (and the runs that did not load it, when some did not) or chose itself.
 * A report without it chose itself. An explicit report has no skill usage lines: every run was told to use the skill.
 */
export function reportSkillStartText(r: Json): string[] {
  const s = obj(r.skillStart);
  if (s?.mode !== "explicit") return [`Skill start: the agent chose the skills itself.${typeof s?.reason === "string" ? ` ${s.reason}` : ""}`];
  const out = [`Skill start: the agent was told to use the skill ${String(s.skill)}. This eval does not measure whether the agent would find the skill by itself.`];
  const runs = typeof s.runs === "number" ? s.runs : 0, missed = typeof s.notLoaded === "number" ? s.notLoaded : 0;
  if (missed > 0 && missed < runs) out.push(`The skill did not load in ${missed} of ${runs} runs.`);
  return out;
}

/** A step of a plugin's eval as people read it: "beta alone", "the whole plugin". */
export const stepName = (id: string) => (id === "whole" ? "the whole plugin" : id.startsWith("skill-") ? `${id.slice(6)} alone` : id);

/** A plugin's eval: its steps with their tasks, and the tasks per skill it runs. */
export function pluginStepsLines(e: Pick<Eval, "plugin">): string[] {
  const p = e.plugin;
  if (!p?.steps?.length) return [];
  const cap = p.tasksPerSkill === null ? "every task of each skill" : `at most ${p.tasksPerSkill} ${p.tasksPerSkill === 1 ? "task" : "tasks"} per skill (the first ids alphabetically)`;
  return [`Steps: ${p.steps.map((s) => `${stepName(s.id)} (${s.tasks} ${s.tasks === 1 ? "task" : "tasks"})`).join(", then ")}; ${cap}`];
}

/** A verdict word as it is shown: `pass` is PASS, `no_gate` is NO GATE. */
const verdictText = (word: string) => word.replaceAll("_", " ").toUpperCase();
export const verdictWord = (v: Verdict | null | undefined) => (v ? verdictText(v.verdict) : "-");

/** The lines `eval --wait` prints for a finished eval. */
export function evalResult(e: Eval): string[] {
  const out: string[] = [];
  if (e.status === "done" && e.verdict) {
    out.push(`Verdict: ${verdictWord(e.verdict)} (${e.skill} ${versionLabel(e)} on ${e.project})`);
    for (const r of e.verdict.reasons) out.push(`  - ${r}`);
    const steps = (e.summary as { steps?: { id: string; verdict: string }[] } | null)?.steps;
    if (Array.isArray(steps) && steps.length) out.push(`Steps: ${steps.map((s) => `${stepName(s.id)} ${verdictText(String(s.verdict))}`).join(", ")}`);
    out.push(...skillStartLines(e));
    if (e.verdict.verdict === "no_gate") out.push(`To pass or fail evals, set gate rules, e.g. at most 5 points down: orcanaut project settings set gate.success.maxDrop 5 --project ${e.project} (https://docs.orcanaut.com/concepts/gate/)`);
  } else if (e.status === "paused") {
    out.push(`The eval paused: its LLM budget ran out (${e.skill} ${versionLabel(e)} on ${e.project}). The finished runs are kept; ${e.gateRules === false ? "the result is partial" : "the verdict is INCONCLUSIVE"} until it is resumed.`);
    for (const r of e.verdict?.reasons ?? []) out.push(`  - ${r}`);
    out.push(`Continue it (runs only the missing runs): orcanaut eval resume ${e.id} [--budget <usd>]`);
  } else {
    out.push(`The eval ${e.status === "cancelled" ? "was canceled" : `ended with status ${e.status}`}${e.verdict?.reasons.length ? `: ${e.verdict.reasons.join("; ")}` : ""}`);
  }
  out.push(...summaryLines(e.summary));
  if (e.webUrl) out.push(`Report: ${e.webUrl}`);
  return out;
}

export function summaryLines(s: EvalSummary | null | undefined): string[] {
  if (!s) return [];
  const out: string[] = [];
  if (s.successRate != null) {
    let line = `Success rate: ${pct(s.successRate)}${interval(s.successRate, (n) => pct(n))}`;
    if (s.baselineSuccessRate != null) line += ` (baseline ${pct(s.baselineSuccessRate)})`;
    out.push(line);
  }
  const d = value(s.successDelta);
  if (d != null) out.push(`Success change: ${d >= 0 ? "+" : ""}${(d * 100).toFixed(1)} points${interval(s.successDelta, (n) => `${(n * 100).toFixed(1)}`)}`);
  const t = value(s.tokensPerVerifiedTask);
  if (t != null) out.push(`Tokens per verified task: ${Math.round(t).toLocaleString("en-US")}`);
  const ti = value(s.tokensIncreasePct);
  if (ti != null) out.push(`Token change: ${ti >= 0 ? "+" : ""}${ti.toFixed(1)}%`);
  if (typeof s.tasks === "number") out.push(`Tasks: ${s.tasks}${typeof s.runs === "number" ? `, runs: ${s.runs}` : ""}`);
  return out;
}

type Json = Record<string, unknown>;
const obj = (x: unknown): Json | undefined => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : undefined);

/**
 * The previous version's runs the eval took from earlier evals (report.reused): how many, then per eval when it started
 * and which task and run each is. Nothing when every run is the eval's own.
 */
export function reusedText(r: Json): string[] {
  const reused = obj(r.reused);
  const runs = Array.isArray(reused?.runs) ? (reused!.runs as Json[]) : [];
  if (!runs.length) return [];
  const by = new Map<string, Json[]>();
  for (const x of runs) by.set(String(x.evalId), [...(by.get(String(x.evalId)) ?? []), x]);
  const out = [`Reused: ${runs.length} ${runs.length === 1 ? "run" : "runs"} of v${String(reused!.version)} not run again, from ${by.size === 1 ? "an earlier eval" : `${by.size} earlier evals`} (same tasks, model, Claude Code version, template and sandbox)`];
  for (const [id, xs] of by) out.push(`  ${id}${typeof xs[0]!.at === "string" ? ` (started ${xs[0]!.at})` : ""}: ${xs.map((x) => `${String(x.taskId)} run ${String(x.series)}`).join(", ")}`);
  return out;
}

/**
 * The text form of an `orcanaut.report/v1` report: what was compared, the verdict and its reasons,
 * success rate and tokens per version. The whole report is `--json`; the full sections are on the web.
 */
const RULE_RESULT: Record<string, string> = { better: "better", worse: "worse", "no-difference": "no difference shown", "not-enough-tasks": "not enough tasks", "not-checked": "not checked by this eval" };
const RULE_MARK: Record<string, string> = { new: " [new]", changed: " [changed]", removed: " [removed]" };
const points = (e: Estimate) => `${e.value >= 0 ? "+" : ""}${Math.round(e.value * 100)} points${interval(e, (n) => String(Math.round(n * 100)))}`;

/**
 * The rule table of the report (ruleTests, the cloud): each rule of the version's rule list, checked by the hidden tests
 * of the tasks linked to it, per version, the change in points and the result; one line when the tasks name no rules.
 */
/** A rule no hidden test can check, in plain words; reports written before 23 Dec 2026 may hold the raw value. */
const notTestableText = (s: string) => s === "testable: trajectory" ? "it shows only in the agent's steps, not in the code it leaves" : s === "testable: no" ? "a test of the code cannot see it" : s;

export function ruleTestsText(r: Record<string, unknown>): string[] {
  const t = obj(r.ruleTests);
  if (!t) return [];
  if (typeof t.noLinks === "string") return ["", `Rules: ${t.noLinks}`];
  const rows = Array.isArray(t.rows) ? t.rows.map((x) => obj(x) ?? {}) : [];
  if (!rows.length) return [];
  const versions = obj(r.versions);
  const labels = [obj(versions?.baseline)?.label, obj(versions?.candidate)?.label].filter((x): x is string => typeof x === "string");
  const rate = (v: Record<string, unknown> | undefined) => (typeof v?.runs === "number" && v.runs > 0 ? `${Math.round(Number(v.rate) * 100)}% (${String(v.followed)} of ${v.runs})` : "n/a");
  const out = ["", "Rules (each rule by the hidden tests of the tasks linked to it; a run follows it when all its tests pass)"];
  const overall = obj(t.overall);
  const diff = obj(t.difference) as Estimate | undefined;
  out.push(`  followed: ${labels.map((l) => { const o = obj(overall?.[l]); return `${l} ${typeof o?.checks === "number" && o.checks > 0 ? `${Math.round(Number(o.rate) * 100)}%` : "n/a"}`; }).join(", ")}${diff && typeof diff.value === "number" ? `; change ${points(diff)}` : ""}`);
  for (const x of rows) {
    const tasks = Array.isArray(x.tasks) ? x.tasks.length : 0;
    out.push(`  ${String(x.id)}${typeof x.from === "string" ? ` (was ${x.from})` : ""}${RULE_MARK[String(x.change)] ?? ""} ${typeof x.text === "string" ? x.text : "(no text in the rule list)"}`);
    const by = obj(x.byVersion);
    const d = obj(x.difference) as Estimate | undefined;
    const parts = tasks ? [`${tasks} task${tasks === 1 ? "" : "s"}`, ...labels.map((l) => `${l} ${rate(obj(by?.[l]))}`), ...(d && typeof d.value === "number" ? [points(d)] : [])] : [];
    out.push(`      ${[...parts, RULE_RESULT[String(x.result)] ?? String(x.result)].join(" · ")}${typeof x.notTestable === "string" ? ` (no hidden test can check it: ${notTestableText(x.notTestable)})` : ""}`);
  }
  if (rows.some((x) => x.change === "removed")) out.push("  Removed rules: their tests still run, so the row shows what dropping the rule cost; not part of followed or the verdict.");
  return out;
}

export function reportText(report: unknown): string[] {
  const r = obj(report) ?? {};
  const out: string[] = [];
  const versions = obj(r.versions);
  if (typeof versions?.compared === "string") out.push(`Compared: ${versions.compared}`);
  out.push(...reusedText(r));
  const decision = obj(obj(r.verdict)?.decision);
  if (decision && typeof decision.verdict === "string") {
    out.push(`Verdict: ${verdictText(decision.verdict)}`);
    if (Array.isArray(decision.reasons)) for (const x of decision.reasons) out.push(`  - ${String(x)}`);
    const notUsed = decision.skillUse === undefined ? notUsedInOldReport(r) : undefined;
    if (notUsed) out.push(`  - Not used: ${notUsed}`);
  }
  out.push(...reportSkillStartText(r));
  const questions = obj(obj(r.verdict)?.questions);
  const gate = obj(questions?.gate);
  if (typeof gate?.summary === "string") out.push(`Questions: ${gate.summary}`);
  const success = obj(obj(r.testSuccess)?.byVersion);
  if (success) {
    out.push("", "Test success");
    for (const [label, v] of Object.entries(success)) {
      const sr = obj(v)?.successRate as Estimate | undefined;
      out.push(`  ${label}: ${pct(sr)}${interval(sr, (n) => pct(n))}`);
    }
    const delta = obj(obj(obj(r.testSuccess)?.effect)?.successDelta) as Estimate | undefined;
    if (delta && typeof delta.value === "number") out.push(`  change: ${delta.value >= 0 ? "+" : ""}${(delta.value * 100).toFixed(1)} points${interval(delta, (n) => (n * 100).toFixed(1))}`);
  }
  const tokens = obj(obj(r.tokens)?.byVersion);
  if (tokens) {
    out.push("", "Tokens per verified task");
    for (const [label, v] of Object.entries(tokens)) {
      const t = value(obj(v)?.tokensPerVerifiedTask as Estimate | number | null | undefined);
      out.push(`  ${label}: ${t == null ? "n/a" : Math.round(t).toLocaleString("en-US")}`);
    }
  }
  out.push(...ruleTestsText(r));
  out.push(...pluginReportText(r));
  out.push(...timeSplitText(r));
  out.push(...aiReviewText(r));
  const env = obj(r.environment);
  if (typeof env?.hash === "string") out.push("", `Environment: ${env.hash}`);
  return out;
}

/**
 * A report from before 23 Dec 2026 has no verdict.decision.skillUse (newer ones carry the "not used" reason in the
 * reasons): when no run of the new version whose trajectory shows its skills used any skill under test (skillUsage),
 * the eval says nothing about them. The same rule as skillUseIn in the cloud engine; the verdict stays as stored.
 */
function notUsedInOldReport(r: Json): string | undefined {
  const label = obj(obj(r.versions)?.candidate)?.label;
  if (typeof label !== "string") return undefined;
  const runsOf = (u: Json, k: "runs" | "runsUsed") => {
    const x = obj(obj(u.byVersion)?.[label])?.[k];
    return typeof x === "number" ? x : 0;
  };
  const rows = (Array.isArray(r.skillUsage) ? r.skillUsage : []).map(obj)
    .filter((u): u is Json => !!u && !u.notMeasured && runsOf(u, "runs") > 0);
  if (!rows.length || rows.some((u) => runsOf(u, "runsUsed") > 0)) return undefined;
  const skills = rows.map((u) => String(u.name));
  const runs = Math.max(...rows.map((u) => runsOf(u, "runs")));
  const plugins = [...new Set(skills.map((x) => (x.includes(":") ? x.split(":")[0] : "")))];
  const subject = skills.length > 1 && plugins.length === 1 && plugins[0]
    ? `Plugin ${plugins[0]} (its skills ${skills.map((x) => x.split(":")[1]).join(", ")})`
    : skills.length === 1 ? `Skill ${skills[0]}` : `Skills ${skills.join(", ")}`;
  return `${subject} was not used in any of the new version's ${runs} run${runs === 1 ? "" : "s"}, so this eval says nothing about it.`
    + (skills.length > 1 ? " Check the skills' descriptions (the agent picks a skill by its description) and whether the tasks need them."
      : " Check the skill's description (the agent picks a skill by it) and whether the tasks need the skill.");
}

/** A plugin eval's report: each step's verdict, and each skill alone and in the whole plugin on its own tasks. */
function pluginReportText(r: Record<string, unknown>): string[] {
  const p = obj(r.plugin);
  if (!p) return [];
  const out = ["", `Plugin ${String(p.name ?? "")}`.trim()];
  const change = (e: unknown) => {
    const x = obj(e) as Estimate | undefined;
    return x && typeof x.value === "number" ? `${x.value >= 0 ? "+" : ""}${(x.value * 100).toFixed(1)} points${interval(x, (n) => (n * 100).toFixed(1))}` : "n/a";
  };
  for (const s of Array.isArray(p.steps) ? p.steps : []) {
    const st = obj(s) ?? {};
    const start = obj(st.skillStart);
    const how = start ? (start.mode === "explicit" ? ` (told to use ${String(start.skill)}${typeof start.notLoaded === "number" && start.notLoaded > 0 ? `; did not load in ${start.notLoaded} of ${String(start.runs)} runs` : ""})` : " (the agent chose the skills)") : "";
    out.push(`  ${stepName(String(st.id))}${how}: ${verdictText(String(st.verdict ?? "-"))}, success ${change(st.successDelta)}`);
  }
  for (const s of Array.isArray(p.skills) ? p.skills : []) {
    const sk = obj(s) ?? {};
    const alone = obj(sk.alone);
    const used = obj(sk.used);
    out.push(`  ${String(sk.name)}${sk.changed ? " (changed)" : ""}: alone ${alone ? verdictText(String(alone.verdict)) : "not run"}; in the whole plugin on its tasks ${change(obj(sk.inWhole)?.successDelta)}`
      + (used ? `; used on ${String(used.ownTasks)} of its ${String(used.ownTotal)} tasks and ${String(used.otherTasks)} other tasks` : ""));
  }
  out.push(...pluginTaskSkillsText(r, p), ...pluginRunsText(r));
  return out;
}

/** Per task of the whole plugin: its task set (a skill's or boundary) and the skills a run of the new version used (skillUsage[].tasks). */
function pluginTaskSkillsText(r: Record<string, unknown>, p: Record<string, unknown>): string[] {
  const whole = (Array.isArray(p.steps) ? p.steps : []).map(obj).find((s) => s?.kind === "whole");
  const name = String(p.name ?? "");
  const rows = (Array.isArray(r.skillUsage) ? r.skillUsage : []).map(obj)
    .filter((u): u is Record<string, unknown> => !!u && String(u.name).startsWith(`${name}:`) && Array.isArray(u.tasks));
  const tasks = Object.entries(obj(whole?.tasks) ?? {}).flatMap(([part, ids]) => (Array.isArray(ids) ? ids : []).map((id) => ({ id: String(id), part })));
  if (!rows.length || !tasks.length) return [];
  return ["", "  Skills used per task (new version):", ...tasks.map((t) => {
    const used = rows.filter((u) => (u.tasks as unknown[]).includes(t.id)).map((u) => String(u.name).slice(name.length + 1));
    return `    ${t.id} [${t.part}]: ${used.length ? used.join(", ") : "none"}`;
  })];
}

/** What the plugins did in each version's runs (report plugins.byVersion): loaded, MCP servers, hooks that ran or blocked. */
export function pluginRunsText(r: Record<string, unknown>): string[] {
  const by = obj(obj(r.plugins)?.byVersion);
  if (!by) return [];
  const n = (x: unknown) => (typeof x === "number" ? x : 0);
  const runs = (k: number) => `${k} run${k === 1 ? "" : "s"}`;
  const out = ["", "  In the runs:"];
  for (const [label, ps] of Object.entries(by)) {
    for (const p of (Array.isArray(ps) ? ps : []).map(obj)) {
      if (!p) continue;
      const total = n(p.runs);
      out.push(`    ${label}: loaded in ${total - n(p.notLoaded)} of ${runs(total)}${n(p.notLoaded) ? ` (not in ${n(p.notLoaded)}: infra errors)` : ""}`);
      for (const sv of (Array.isArray(p.servers) ? p.servers : []).map(obj)) {
        if (!sv) continue;
        if (n(sv.started)) out.push(`      MCP ${String(sv.name)}: started in ${runs(n(sv.started))}`);
        for (const x of (Array.isArray(sv.notRun) ? sv.notRun : []).map(obj)) if (x) out.push(`      MCP ${String(sv.name)}: not run in ${runs(n(x.runs))}: ${String(x.reason)}`);
      }
      for (const h of (Array.isArray(p.hooks) ? p.hooks : []).map(obj)) {
        if (h) out.push(`      hook ${String(h.event)}: ran in ${n(h.runs)} of ${runs(total)} (${n(h.calls)} call${n(h.calls) === 1 ? "" : "s"}${n(h.failed) ? `, ${n(h.failed)} exited with an error` : ""})`);
      }
      for (const b of (Array.isArray(p.blocked) ? p.blocked : []).map(obj)) {
        if (b) out.push(`      hook ${String(b.hook)}: blocked ${n(b.calls)} tool call${n(b.calls) === 1 ? "" : "s"} in ${runs(n(b.runs))}`);
      }
    }
  }
  const versions = obj(obj(r.environment)?.agentVersions);
  if (versions) out.push(`    Claude Code: ${Object.entries(versions).map(([l, v]) => `${l} ${(Array.isArray(v) ? v : []).join(", ")}`).join("; ")}`);
  return out;
}

/**
 * The blind AI review in a few lines: the preference for the new version, the tally and the model's summary; the other
 * arm is "previous", or "without skill" when the eval had no previous version (the agent without the skill). Without a
 * review, one line why (the report's aiReviewSkipped), or a neutral line for an older report of two arms.
 */
export function aiReviewText(report: unknown): string[] {
  const r = obj(report) ?? {};
  const versions = obj(r.versions);
  const base = obj(versions?.baseline);
  const without = base?.role === "without" || (base?.role === undefined && /\(without\)/.test(String(versions?.compared ?? "")));
  const prev = without ? "without skill" : "previous";
  const p = obj(r.aiReview);
  const head = ["", "AI review (blind comparison, advisory)"];
  if (!p) {
    const why = obj(r.aiReviewSkipped)?.message;
    if (typeof why === "string") return [...head, `  ${why}`];
    return base ? [...head, "  This eval has no AI review."] : [];
  }
  const s = obj(p.summary);
  const n = (x: unknown) => (typeof x === "number" ? x : 0);
  if (!s) {
    const notes = Array.isArray(p.notes) ? p.notes.map(String) : [];
    return [...head, `  ${notes.length ? notes.join(" ") : "The review compared no pairs."}`];
  }
  const est = s.estimate as Estimate | undefined;
  const out = [...head, `  preference for new: ${pct(est)}${interval(est, (x) => pct(x))} over ${n(s.tasks)} task${n(s.tasks) === 1 ? "" : "s"} (50% = no preference)`,
    `  ${prev} preferred in ${n(s.previousWins)} · new in ${n(s.newWins)} · tie in ${n(s.ties)}`];
  const brief = obj(p.brief);
  if (typeof brief?.summary === "string") out.push(`  ${brief.summary}`);
  return out;
}

/** Minutes and seconds of a duration in ms ("n/a" when it was not measured). */
const minSec = (ms: unknown) => {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "n/a";
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
};
const PARTS = [["setupMs", "setup"], ["modelMs", "model"], ["toolMs", "tools"], ["testsMs", "hidden tests"]] as const;

/**
 * Where the runs' time went (report time.byVersion[..].split and each run's time in testSuccess …perTask[..].runs):
 * per version the mean per run, then every run. Nothing for a report without it (before 2026-12-18).
 */
export function timeSplitText(r: Json): string[] {
  const time = obj(obj(r.time)?.byVersion);
  if (!time || !Object.values(time).some((v) => obj(obj(v)?.split))) return [];
  const out = ["", "Time per run (mean): setup · model (waiting for the LLM) · tools (commands the agent ran) · hidden tests"];
  for (const [label, v] of Object.entries(time)) {
    const s = obj(obj(v)?.split);
    if (s) out.push(`  ${label}: ${minSec(obj(v)?.durationMsPerRun)} = ${PARTS.map(([k, n]) => `${n} ${minSec(s[k])}`).join(" · ")}`);
  }
  for (const [label, v] of Object.entries(obj(obj(r.testSuccess)?.byVersion) ?? {})) {
    for (const t of Array.isArray(obj(v)?.perTask) ? (obj(v)!.perTask as unknown[]) : []) {
      const task = obj(t);
      (Array.isArray(task?.runs) ? task.runs : []).forEach((run: unknown, k: number) => {
        const x = obj(obj(run)?.time);
        if (x) out.push(`  ${label} · ${String(task?.taskId)} run ${k + 1}: ${minSec(obj(run)?.durationMs)} = ${PARTS.map(([key, n]) => `${n} ${minSec(x[key])}`).join(" · ")}`);
      });
    }
  }
  return out;
}
