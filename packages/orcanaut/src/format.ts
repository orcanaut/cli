// Plain text output: tables, numbers, verdicts and the text form of a report.
import type { EstimateStep, Estimate, Eval, EvalPhase, GenerateStep, Progress, EvalSummary, Verdict } from "./types.js";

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

/**
 * Text that comes from a skill's files (a path, a finding) or that a person typed (a reason), as one line of at most `max`
 * characters: always cleaned, also when the output is not a terminal, because a CI log is read by people and by GitHub
 * Actions, which runs `##[…]` and `::…::` commands it finds in a log. The line's own first word keeps `::` off its start.
 */
export function hostile(x: unknown, max = 200): string {
  if (typeof x !== "string") return "";
  const t = terminalSafe(x.slice(0, 4000)).replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").replace(/[\p{Cf}\p{Co}\p{Cs}\p{Cn}\u115f\u1160\u3164\uffa0]/gu, "").replace(/##(?=\[)/g, "# #").trim();
  const c = [...t];
  return c.length <= max ? t : `${c.slice(0, max - 1).join("")}…`;
}

export function table(head: string[], rows: string[][]): string {
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const line = (r: string[]) => r.map((c, i) => (i === r.length - 1 ? c : c.padEnd(widths[i]!))).join("  ").trimEnd();
  return [line(head), ...rows.map(line)].join("\n");
}

/** Orcanaut Cloud on the web, where the organization is administered (members, tokens, GitHub, billing, new projects). */
const WEB = "https://cloud.orcanaut.com";
export const webUrl = (path: string) => `${WEB}/${path}`;

export const usd = (n: number | null | undefined) => (n == null ? "-" : `$${n.toFixed(2)}`);

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

const value = (x: Estimate | number | null | undefined): number | null =>
  x == null ? null : typeof x === "number" ? x : typeof x.value === "number" ? x.value : null;

const pct = (x: Estimate | number | null | undefined) => {
  const v = value(x);
  return v == null ? "n/a" : `${Math.round(v * 100)}%`;
};

const interval = (x: Estimate | number | null | undefined, f: (n: number) => string) =>
  x && typeof x === "object" && typeof x.ciLow === "number" && typeof x.ciHigh === "number" ? ` [${f(x.ciLow)}, ${f(x.ciHigh)}]` : "";

/** The version under test: vN, or a preview's label. */
export const candidateName = (c: Eval["candidate"]) => (c.preview ? c.preview : `v${c.version}`);
export const versionLabel = (e: Pick<Eval, "candidate" | "baseline">) =>
  e.baseline.kind === "version" ? `v${e.baseline.version} → ${candidateName(e.candidate)}` : `without skill → ${candidateName(e.candidate)}`;

/** The two versions as the web names them: vN or "preview", and the previous version (vN) or "without skill". */
export interface VersionNames { cand: string; prev: string }
export const versionNames = (e: Pick<Eval, "candidate" | "baseline">): VersionNames =>
  ({ cand: e.candidate.preview ? "preview" : `v${e.candidate.version}`, prev: e.baseline.kind === "version" ? `v${e.baseline.version}` : "without skill" });

export function progressText(p: Progress | undefined): string {
  if (!p) return "";
  const parts: string[] = [];
  if (p.phase) parts.push(p.phase === "taskSet" ? "Tasks" : p.phase);
  // the counts are runs (every task × runs × versions), never tasks
  if (typeof p.tasksTotal === "number") parts.push(`${p.tasksDone ?? 0} of ${p.tasksTotal} runs`);
  if (typeof p.spentUsd === "number") parts.push(`${usd(p.spentUsd)} spent`);
  if (p.message) parts.push(p.message);
  return parts.join(", ");
}

/** The last status line of an eval that ended: its runs and what it spent, without the last phase or message ("status: done, 12 of 12 runs, $1.32 spent"). */
export function endedText(status: string, p: Progress | undefined): string {
  const parts = [`status: ${status}`];
  if (typeof p?.tasksTotal === "number") parts.push(`${p.tasksDone ?? 0} of ${p.tasksTotal} runs`);
  const spent = p?.spentUsd;
  if (typeof spent === "number") parts.push(`${usd(spent)} spent`);
  return parts.join(", ");
}

const PHASE_NAMES: Record<EvalPhase["id"], string> = {
  prepare: "Prepare", execute: "Execute", verify: "Verify", verdict: "Verdict",
};
const ARM = { candidate: "new", baseline: "previous", without: "without skill" } as const;
/** The previous version first, then the new one. */
const ARM_ORDER: Record<string, number> = { baseline: 0, candidate: 1, without: 2 };

/** "2m 05s", "41s". */
function seconds(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}

// Older measurements counted infrastructure failures in done without recording their number.
function verification(p: EvalPhase): string {
  const done = p.done ?? 0;
  const counts = [`${done}/${p.total} completed`];
  if (p.infraErrors != null) {
    counts.push(`${p.infraErrors} infra error${p.infraErrors === 1 ? "" : "s"}`, `${done - p.infraErrors} valid`);
  }
  if (p.passed != null) counts.push(`${p.passed} passed`);
  return counts.join(", ");
}

/**
 * The words of today for a message of the cloud: evals from before 26 Dec 2026 stored "taskSet" for a skill's eval tasks,
 * and a reason starts with the machine's label `pack: `. The same as Orcanaut Cloud's web shows (its app/web/src/lib/format.ts).
 */
export const taskWords = (stored: string): string => stored
  .replace(/^pack: /, "tasks: ").replace(/^((?:tasks: )?)pack (\d+): /, "$1task set $2: ")
  .replace(/^(reused|made|waiting for) pack (\d+)(?=$| · )/, "$1 task set $2").replace(/^pack (\d+) is ready$/, "task set $1 is ready")
  .replace(/ of pack \S+ (could not be checked|failed the check)/, " $1").replace(/^Pack (\d+) (was checked|failed its check)/, "Task set $1 $2")
  .replace(/changed since pack (\d+) was/, "changed since task set $1 was").replace(/changed since pack \S+ was made/, "changed since the tasks were made").replace("The pack was made", "The tasks were made")
  .replace(/\borcanaut pack (?=[a-z])/g, "orcanaut tasks ").replace(/([Mm])ake the pack again/, "$1ake the tasks again").replace("runs the pack's hidden tests", "runs their rule checks");

/** How long a phase took, once it ended. */
const took = (p: Pick<EvalPhase, "status" | "startedAt" | "finishedAt" | "pausedMs">): string => ((p.status === "done" || p.status === "failed") && p.startedAt && p.finishedAt
  ? seconds(Date.parse(p.finishedAt) - Date.parse(p.startedAt) - (p.pausedMs ?? 0)) : "");

/**
 * One phase as a line: `[1/4] Prepare  reused task set 5 · cached (done)`, `[2/4] Execute  31/48 (previous 15/24, new
 * 16/24, $1.20)`. In parentheses: the status unless it runs, runs per version, the cost when there is one, the time an
 * ended phase took.
 */
export function phaseLine(p: EvalPhase, i: number, n: number, names?: VersionNames): string {
  const what = p.id === "execute" && typeof p.total === "number" ? `${p.done ?? 0}/${p.total}`
    : p.id === "verify" && typeof p.total === "number" && p.status !== "waiting" ? verification(p)
    : p.id === "verdict" && p.verdict ? verdictText(p.verdict)
    : taskWords(p.detail ?? "");
  const extra: string[] = [];
  if (p.status !== "running") extra.push(p.status);
  if (p.id === "execute" && p.arms?.length) extra.push([...p.arms].sort((a, b) => ARM_ORDER[a.arm] - ARM_ORDER[b.arm]).map((a) => `${(names ? { candidate: names.cand, baseline: names.prev, without: ARM.without }[a.arm] : undefined) ?? ARM[a.arm] ?? a.arm} ${a.done}/${a.total}`).join(", "));
  if (typeof p.costUsd === "number" && p.costUsd > 0) extra.push(usd(p.costUsd));
  if (p.resumed) extra.push(p.resumed === 1 ? "resumed" : `resumed ${p.resumed}x`);
  const time = took(p);
  if (time) extra.push(time + (p.resumed && p.pausedMs == null ? " including pauses" : ""));
  const tail = [what, extra.length ? `(${extra.join(", ")})` : ""].filter(Boolean).join(" ");
  return `[${i + 1}/${n}] ${PHASE_NAMES[p.id] ?? p.id}${tail ? `  ${tail}` : ""}`;
}

const STEP_NAMES: Record<string, string> = { exploreRepository: "Explore Repository", planTasks: "Plan Tasks", writeTask: "Write Task", writeRuleChecks: "Write Rule Checks" };
/** A step of tasks being generated: `[3/4] Write Task  6/22`, `[1/4] Explore Repository  skipped`. */
export function stepLine(s: GenerateStep, i: number, n: number): string {
  const count = s.status === "running" && s.of ? `${s.done ?? 0}/${s.of}` : s.status;
  return `[${i + 1}/${n}] ${STEP_NAMES[s.id] ?? s.id}  ${count}`;
}

export const phaseLines = (phases: EvalPhase[] | null | undefined, names?: VersionNames): string[] => (phases ?? []).map((p, i, all) => phaseLine(p, i, all.length, names));

/** The phase that runs now as a short cell for lists: `2/4 Execute 31/48`; the last ended one when none runs. */
export function currentPhase(phases: EvalPhase[] | null | undefined): string {
  if (!phases?.length) return "";
  let i = phases.findIndex((p) => p.status === "running");
  if (i < 0) i = phases.map((p) => p.status !== "waiting").lastIndexOf(true);
  if (i < 0) return "";
  return phaseLine(phases[i]!, i, phases.length).replace(/^\[(\d+\/\d+)\] /, "$1 ").replace(/  /, " ");
}

const BASIS = { project: "from earlier runs of this skill on this project", pack: "from checking these tasks", organization: "from earlier runs in this organization", default: "no runs yet, a cautious default" } as const;

/** The runs without the skill beside the two versions: made once for these tasks, then reused. */
const withoutSkillPrice = (w: NonNullable<Eval["estimate"]>["withoutSkill"]): string => {
  if (!w) return "";
  if (w.skipped) return ` (the budget does not cover the runs without the skill, so they are left out${w.minBudgetUsd ? `; ${usd(w.minBudgetUsd)} would cover them` : ""})`;
  const more = w.runs - w.reusedRuns;
  return more > 0 ? ` plus ${more} runs without the skill, about ${usd(w.usd)}, once for these tasks and then reused` : ` plus ${w.runs} runs without the skill reused from earlier evals (not paid again)`;
};

/** Where the price of a run comes from. Runs of another model give a guess only. */
const runBasis = (x: NonNullable<Eval["estimate"]>): string => (BASIS[x.basis] ?? x.basis) + (x.otherModel ? `, made with ${hostile(x.otherModel)}, so a guess` : "");
/** The AI Review's price says when it does not come from this skill's own evals. */
const reviewGuess = (x: NonNullable<Eval["estimate"]>): string => (x.reviewBasis === "organization" ? "a guess from other skills' evals" : x.reviewBasis === "default" ? "a guess, no evals yet" : "");
/** What AI reads after the runs, for an eval without steps (a plugin's steps have rows of their own). */
const aiPrice = (x: NonNullable<Eval["estimate"]>): string => (x.steps?.length ? "" : `${x.verifyUsd ? ` plus ${usd(x.verifyUsd)} for Verify` : ""}${x.reviewUsd ? ` plus ${usd(x.reviewUsd)} for the AI Review${reviewGuess(x) ? ` (${reviewGuess(x)})` : ""}` : ""}`);

/** The estimate before a start: the total, how it is made up, and warnings when it likely does not fit. */
export function estimateLines(e: Eval): string[] {
  const x = e.estimate;
  const old = (e.taskWarnings ?? []).map((w) => `Warning: ${taskWords(w)}`);
  if (!x) return [`Estimate: ${usd(e.estimateUsd)}, budget ${usd(e.budgetUsd)}`, ...old];
  const out = [...stepPriceLines(x), `Estimate: ${usd(x.usd)} for ${x.totalRuns} runs (${x.tasks} ${x.tasks === 1 ? "task" : "tasks"} x ${x.runs} runs x ${x.totalRuns / Math.max(1, x.tasks * x.runs)} versions) at about ${usd(x.perRunUsd)} a run (${runBasis(x)})${x.reusedRuns ? `, of which ${x.reusedRuns} of the previous version's runs are reused from earlier evals (not paid again; --fresh runs them)` : ""}${x.keptRuns ? `, of which ${x.keptRuns} were kept before the eval paused (not run again)` : ""}${withoutSkillPrice(x.withoutSkill)}${aiPrice(x)}${x.tasksUsd > 0 ? ` plus ${usd(x.tasksUsd)} for making the tasks` : ""}; budget ${usd(x.budgetUsd)}`];
  out.push(...pluginStepsLines(e));
  if (x.notTested?.length) out.push(`Not tested: ${x.notTested.map((n) => hostile(n)).join(", ")} (no tasks)`);
  out.push(...skillStartLines(e));
  out.push(...old);
  if (x.gateWarning) out.push(`Warning: ${x.gateWarning}`);
  for (const w of x.warnings) out.push(`Warning: ${w}`);
  if (x.warnings.length) out.push("If the budget runs out, the eval pauses and keeps its finished runs: orcanaut eval resume <id> continues it.");
  return out;
}

/** How the eval's runs reach the skill (eval.skillStart): one line; nothing for an eval without a recorded mode. */
function skillStartLines(e: Pick<Eval, "skillStart" | "kind">): string[] {
  const s = e.skillStart;
  if (!s) return [];
  if (s.mode === "explicit") return [e.kind === "plugin"
    ? "Skill start: each changed skill's own step tells the runs to use that skill; the whole plugin lets the agent choose."
    : `Skill start: every run of a version with the skill is told to use it. This eval does not measure whether the agent would find the skill by itself.`];
  return [`Skill start: the agent chooses the skills itself.${s.reason ? ` ${s.reason}` : ""}`];
}

/**
 * A report's skillStart: told to use the skill (and the runs that did not load it, when some did not) or chose itself.
 * A report without it chose itself. An explicit report has no skill usage lines: every run was told to use the skill.
 */
function reportSkillStartText(r: Json): string[] {
  const s = obj(r.skillStart);
  if (s?.mode !== "explicit") return [`Skill start: the agent chose the skills itself.${typeof s?.reason === "string" ? ` ${s.reason}` : ""}`];
  const out = [`Skill start: the agent was told to use the skill ${String(s.skill)}. This eval does not measure whether the agent would find the skill by itself.`];
  const runs = typeof s.runs === "number" ? s.runs : 0, missed = typeof s.notLoaded === "number" ? s.notLoaded : 0;
  if (missed > 0 && missed < runs) out.push(`The skill did not load in ${missed} of ${runs} runs.`);
  return out;
}

/** A step of a plugin's eval as people read it: "beta alone", "the whole plugin". */
const stepName = (id: string) => (id === "whole" ? "the whole plugin" : id.startsWith("skill-") ? `${id.slice(6)} alone` : id);

/** A plugin's eval: its steps with their tasks, and the tasks per skill it runs. */
function pluginStepsLines(e: Pick<Eval, "plugin" | "estimate">): string[] {
  const p = e.plugin, priced = e.estimate?.steps;
  if (priced?.length) return p && p.tasksPerSkill !== null && p.tasksPerSkill !== undefined ? [`At most ${plural(p.tasksPerSkill, "task")} per skill (the first ids alphabetically)`] : [];
  if (!p?.steps?.length) return [];
  const cap = p.tasksPerSkill === null ? "every task of each skill" : `at most ${p.tasksPerSkill} ${p.tasksPerSkill === 1 ? "task" : "tasks"} per skill (the first ids alphabetically)`;
  return [`Steps: ${p.steps.map((s) => `${stepName(s.id)} (${s.tasks} ${s.tasks === 1 ? "task" : "tasks"})`).join(", then ")}; ${cap}`];
}

/** Why a step of a plugin's eval runs, in the web's words. */
function stepWhy(s: EstimateStep): string {
  const files = (xs: string[] | undefined) => (xs ?? []).map((x) => hostile(x)).join(", ");
  if (s.why === "whole") return `decides the result${s.changedFiles?.length ? `; tests ${files(s.changedFiles)}, which changed` : ""}`;
  if (s.why === "shared") return s.sharedFiles?.length ? `uses ${files(s.sharedFiles)}, which changed` : "a shared file changed";
  return s.why === "first" ? "no previous version" : s.why;
}

/** What a plugin's eval runs, in order: each step's tasks, its part of the price and why; with Verify and the AI Review they add up to the estimate. */
function stepPriceLines(x: NonNullable<Eval["estimate"]>): string[] {
  if (!x.steps?.length) return [];
  const rows = x.steps.map((s) => [s.id === "whole" ? "whole plugin" : stepName(s.id), plural(s.tasks, "task"), usd(s.usd), stepWhy(s)]);
  if (x.verifyUsd) rows.push(["Verify", "", usd(x.verifyUsd), "AI reads the rules no check can read"]);
  if (x.reviewUsd) rows.push(["AI Review", "", usd(x.reviewUsd), `compares the work of the two versions${reviewGuess(x) ? `; ${reviewGuess(x)}` : ""}`]);
  if (x.tasksUsd > 0) rows.push(["tasks", "", usd(x.tasksUsd), "made first"]);
  const w = [0, 1, 2].map((i) => Math.max(...rows.map((r) => r[i]!.length)));
  return rows.map((r) => `  ${r[0]!.padEnd(w[0]!)}  ${r[1]!.padStart(w[1]!)}  ${r[2]!.padStart(w[2]!)}  ${r[3]}`);
}

/** A verdict word as it is shown: `pass` is PASS, `no_gate` is NO GATE. */
const verdictText = (word: string) => word.replaceAll("_", " ").toUpperCase();
export const verdictWord = (v: Verdict | null | undefined) => (v ? verdictText(v.verdict) : "-");

/** Advisory only. Older reports have no reliability field. */
function warnings(value: unknown): string[] {
  const w = obj(value);
  if (!w || typeof w.headline !== "string") return [];
  const out = [`WARNING: ${hostile(w.headline, 500)} (gate unchanged)`];
  const count = (v: unknown) => {
    const n = obj(v);
    return typeof n?.passed === "number" && typeof n.total === "number" ? `${n.passed}/${n.total}` : "unknown";
  };
  const labels = new Map([["rules", KEPT_TESTED], ["infrastructure", "Infrastructure"]]);
  for (const raw of Array.isArray(w.signals) ? w.signals : []) {
    const s = obj(raw);
    if (!s || typeof s.reason !== "string") continue;
    const metric = String(s.metric ?? "Check");
    out.push(`  ${s.stepId ? hostile(s.stepId) + " · " : ""}${labels.get(metric) ?? hostile(metric)} (previous → new): ${count(s.previous)} → ${count(s.new)}. ${hostile(s.reason, 500)}`);
    if (Array.isArray(s.tasks) && s.tasks.length) out.push(`    Tasks: ${s.tasks.map((t: unknown) => hostile(t)).join(", ")}`);
    if (typeof s.limitation === "string") out.push(`    Limit: ${hostile(s.limitation, 500)}`);
    if (typeof s.recommendation === "string") out.push(`    Next: ${hostile(s.recommendation, 500)}`);
  }
  return out;
}

/** Under the table: which other skill the agent used when it did not use one, as the API says it; skills with the same reason share a line. */
function notUsedWhy(skills: Json[]): string[] {
  const by = new Map<string, string[]>();
  for (const s of skills) {
    const why = obj(s.result)?.why;
    if (typeof why === "string" && why) by.set(why, [...(by.get(why) ?? []), hostile(s.skill)]);
  }
  return [...by].map(([why, names]) => `Not used: ${names.join(", ")}. ${hostile(why, 500)}`);
}

/** What the older limit in points reads, as the web names it: not the Rules score, which counts the rules no task tests too. */
const KEPT_TESTED = "Kept, tested rules only";
type Percent = Partial<Record<"kept" | "broken" | "nothing" | "notTested", number>>;
/** The Rules score of a report or of a skill's step (rulesScore, score): whole percents, the previous version null without one. */
function scoreOf(x: unknown): { tested: boolean; previous: Percent | null; now: Percent; change?: Est } | undefined {
  const s = obj(x), now = obj(obj(s?.new)?.percent) as Percent | undefined;
  return s && typeof now?.kept === "number" ? { tested: s.of === "tested-rules", previous: (obj(obj(s.previous)?.percent) as Percent | undefined) ?? null, now, ...(obj(s.change) ? { change: s.change as Est } : {}) } : undefined;
}
const scorePair = (s: NonNullable<ReturnType<typeof scoreOf>>, k: keyof Percent = "kept") => `${s.previous ? `${s.previous[k] ?? 0}% → ` : ""}${s.now[k] ?? 0}%`;
/** The relative change of the score, as the gate reads it: ", +31% (95% CI +10% to +60%)"; "" from an older API or without one. */
const scoreChange = ({ change: e }: NonNullable<ReturnType<typeof scoreOf>>) => (e ? `, ${signedPct(100 * e.value)} (95% CI ${signedPct(100 * e.ciLow)} to ${signedPct(100 * e.ciHigh)})` : "");
/** "72% → 81% · agent broke the rule 28% → 5% · no task tests the rule 0% → 14%"; what never happened is left out. */
const scoreText = (s: NonNullable<ReturnType<typeof scoreOf>>) => [scorePair(s) + scoreChange(s),
  `agent broke the rule ${scorePair(s, "broken")}`,
  ...(s.now.nothing || s.previous?.nothing ? [`nothing to check ${scorePair(s, "nothing")}`] : []),
  s.tested ? "of the tested rules, not every rule is known" : `no task tests the rule ${scorePair(s, "notTested")}`].join(" · ");

/** What a gate stands on when no rate of the row shows it: "by cost per run"; "" for a pass and the rules. */
const otherMeasure = (verdict: unknown, by: unknown) =>
  (typeof by === "string" && by && (verdict === "fail" || verdict === "inconclusive") && !/rules (followed|score)/.test(by) ? `by ${hostile(by)}` : "");
/** What stands instead of a gate: the agent did not use the skill, or no task tested it. */
const skillState = (kind: unknown) => (kind === "not-used" ? "Not used" : kind === "not-tested" ? "Not tested" : "");

const USED_OWN = "Used on its own tasks", USED_OTHER = "Used on other skills' tasks";
/** "3 of 60 runs · 5%"; "-" when no run was counted. */
const runsUsed = (x: unknown) => { const u = obj(x), n = Number(u?.runs), used = Number(u?.runsUsed); return n > 0 && used >= 0 ? `${used} of ${plural(n, "run")} · ${pct(used / n)}` : "-"; };
/** In how many runs of the whole plugin the agent used a skill, per version, the previous first (plugin.skills[].usedRuns, from cloud 28 Dec 2026); [] when the report does not say. */
function usedRunsOf(r: Json, s: Json, shown: (label: string) => string): { version: string; own: string; other: string }[] {
  const by = obj(s.usedRuns), v = obj(r.versions);
  return [obj(v?.baseline)?.label, obj(v?.candidate)?.label].flatMap((l) => {
    const x = typeof l === "string" ? obj(by?.[l]) : undefined;
    return x ? [{ version: hostile(shown(l as string)), own: runsUsed(x.ownTasks), other: runsUsed(x.otherSkillsTasks) }] : [];
  });
}
function usedRunsLines(r: Json, skills: Json[], shown: (label: string) => string): string[] {
  const rows = skills.flatMap((s) => usedRunsOf(r, s, shown).map((x, i) => [i ? "" : hostile(s.skill), x.version, x.own, x.other]));
  return rows.length ? ["Runs of the whole plugin that used each skill:", ...table(["SKILL", "VERSION", "ITS OWN TASKS", "OTHER SKILLS' TASKS"], rows).split("\n").map((l) => `  ${l}`.trimEnd())] : [];
}

/**
 * What a plugin's eval found about each skill, as the web's eval page: the gate of its own step (GATE; Unchanged when
 * it did not run alone for that) and the numbers alone and in the whole plugin: the Rules score first (an older API: the share of the tested rules kept). What failed comes first, then what
 * changed. Empty for a report whose skills have no result (a skill's eval, an older API, or nothing to trust).
 */
function skillResultLines(report: unknown, evalId: string, names?: VersionNames): string[] {
  const r = obj(report) ?? {}, p = obj(r.plugin);
  const skills = (Array.isArray(p?.skills) ? p.skills : []).map((x) => obj(x) ?? {});
  if (!skills.some((s) => typeof obj(s.result)?.kind === "string" || typeof obj(s.result)?.word === "string")) return [];
  const failed = (s: Json) => ({ pass: 0, no_gate: 0, fail: 4 })[String(obj(s.alone)?.verdict ?? "pass")] ?? 2;
  const weight = (s: Json) => failed(s) + Number(!!s.changed);
  skills.sort((a, b) => weight(b) - weight(a));
  const pair = (m: Metric | undefined) => (m && typeof m.new === "number" ? (typeof m.previous === "number" ? `${pct(m.previous)} → ${pct(m.new)}` : pct(m.new)) : "");
  // one measure for the whole table: the score only when every measured step has it
  const byScore = skills.every((s) => [scoresOf(s.ownScores), scoresOf(s.wholeScores)].every((x) => !pair(x?.rules) || scoreOf(x?.score)));
  // the runs of both versions say it better than the tasks of the new one, which an older API has
  const runs = usedRunsLines(r, skills, shownOf(r, names)), cells = (row: string[]) => (runs.length ? row.slice(0, 4) : row);
  const rows = skills.flatMap((s) => {
    const alone = obj(s.alone), whole = obj(s.inWhole), used = obj(s.used), result = obj(s.result), own = scoresOf(s.ownScores), all = scoresOf(s.wholeScores);
    const none = (all?.tasks ?? whole?.tasks) === 0, state = skillState(result?.kind);
    const verdict = alone ? verdictText(String(alone.verdict)) : "", usedOn = used && Number(used.ownTotal) > 0 ? `${String(used.ownTasks)} of ${plural(Number(used.ownTotal), "task")}` : "-";
    const base = [hostile(s.skill), verdict || state || (s.changed ? "-" : "Unchanged")];
    const said = [verdict ? state : "", alone ? otherMeasure(alone.verdict, alone.by) : ""].filter(Boolean).join(", ");
    const rules = (x: Scores | undefined) => { const score = byScore ? scoreOf(x?.score) : undefined; return score ? scorePair(score) : pair(x?.rules) || "no rules measured"; };
    return [[...base, alone ? rules(own) : "-", none ? "no tasks" : rules(all), usedOn], ...(said ? [["", said, "", "", ""]] : [])];
  });
  return [`${byScore ? "Rules score" : `${KEPT_TESTED},`} of each skill:`,
    ...table(cells(["SKILL", "GATE", "ALONE", "IN THE PLUGIN", "USED ON"]), rows.map(cells)).split("\n").map((l) => `  ${l}`.trimEnd()),
    ...notUsedWhy(skills),
    ...runs,
    `One skill: orcanaut report --eval ${evalId} --skill ${hostile(skills[0]!.skill)}`];
}

/** " (until 2027-01-28)": the last day it can be resumed; nothing when the API does not say. */
export const untilDay = (x: { resumeUntil?: string | null }) => (x.resumeUntil ? ` (until ${x.resumeUntil.slice(0, 10)})` : "");
export const resumeOver = (x: { resumeUntil?: string | null }) => !!x.resumeUntil && Date.parse(x.resumeUntil) < Date.now();

/** The lines `eval --wait` prints for a finished eval; a plugin's with its report have a table of its skills. */
export function evalResult(e: Eval, report?: unknown): string[] {
  const out: string[] = [];
  if (e.status === "cancelled") e = { ...e, summary: null };
  out.push(...warnings(e.summary?.reliability));
  const sec = obj(obj(e.summary)?.security);
  if (typeof sec?.open === "number" && sec.open > 0) out.push(`Security: ${plural(sec.open, "new serious finding")}${e.webUrl ? `: ${e.webUrl}/security` : ""}`);
  else if (typeof sec?.newSerious === "number" && sec.newSerious > 0) out.push(`Security: ${plural(sec.newSerious, "new serious finding")}, accepted by an admin`);
  if (e.status === "done" && e.verdict) {
    out.push(`Verdict: ${verdictWord(e.verdict)} (${e.skill} ${versionLabel(e)} on ${e.project})`);
    for (const r of e.verdict.reasons) out.push(`  - ${taskWords(r)}`);
    const steps = (e.summary as { steps?: { id: string; verdict: string }[] } | null)?.steps;
    const skills = skillResultLines(report, e.id);
    if (skills.length) out.push(...skills);
    else if (Array.isArray(steps) && steps.length) out.push(`Steps: ${steps.map((s) => `${stepName(s.id)} ${verdictText(String(s.verdict))}`).join(", ")}`);
    const states = (Array.isArray(e.summary?.skills?.results) ? e.summary.skills.results : []).filter((x) => skillState(x.kind));
    if (!skills.length && states.length) out.push(`Skills: ${states.map((x) => `${hostile(x.skill)} ${skillState(x.kind).toLowerCase()}`).join(", ")}`);
    out.push(...skillStartLines(e));
    if (e.verdict.verdict === "no_gate") out.push(`Gate rules apply from 3 runs per task. If none are set, an admin sets them on the web, in Project settings${e.webUrl ? `: ${e.webUrl.replace(/\/evals\/.*$/, `/projects/${encodeURIComponent(e.project)}/settings#gate-rules`)}` : ""} (https://docs.orcanaut.com/concepts/gate/)`);
  } else if (e.status === "paused" && e.reverify) {
    // stopped at its maximum cost: never continued, so nothing about resuming or cancelling it
    out.push("The re-verification stopped at its maximum cost.");
    for (const r of e.verdict?.reasons ?? []) out.push(`  - ${taskWords(r)}`);
    out.push(`Original eval: orcanaut report --eval ${e.reverify.sourceEvalId}`);
  } else if (e.status === "paused" || (e.status === "error" && e.blockedByTaskSet)) {
    const block = e.blockedByTaskSet;
    if (block) {
      const org = e.webUrl?.split("/evals/")[0];
      if (org) out.push(block.evalId ? `${org}/evals/${block.evalId}` : `${org}/${e.plugin || e.kind === "plugin" ? "plugins" : "skills"}/${e.skill}/tasks#task-set-${block.taskSetId}`);
      const next = block.evalId ? `eval resume ${block.evalId}` : `tasks resume ${block.taskSetId}`;
      out.push(`Waiting for tasks whose making is paused (${block.taskSetId}). First run orcanaut ${next}, then check orcanaut status --eval ${e.id}.`);
    } else if (e.resume) {
      out.push(`The eval paused. ${e.gateRules === false ? "The result is partial" : "The verdict is INCONCLUSIVE"} until it is resumed.`);
      for (const r of e.verdict?.reasons ?? []) out.push(`  - ${taskWords(r)}`);
      out.push(`Continue it${untilDay(e)}: orcanaut eval resume ${e.id} [--budget <usd>]`);
    } else out.push(resumeOver(e) ? `The eval paused. It could be resumed until ${e.resumeUntil!.slice(0, 10)}. Start a new eval.` : "The eval paused. Continue is unavailable.");
    if (e.status === "paused") out.push(`To stop permanently: orcanaut eval cancel ${e.id}. This also stops the tasks it was still making. Money already spent stays spent.`);
  } else {
    out.push(`The eval ${e.status === "cancelled" ? "was canceled" : `ended with status ${e.status}`}${e.verdict?.reasons.length ? `: ${e.verdict.reasons.map(taskWords).join("; ")}` : ""}`);
    if (e.status === "cancelled" && e.partialReport) out.push(`Partial report: orcanaut report --eval ${e.id}`);
    if (typeof e.verdict?.next?.text === "string") out.push(`Next: ${taskWords(e.verdict.next.text)}`);
    if (providerRefused(e)) out.push("The model provider refused the agent's calls on Orcanaut's side; nothing on your side needs to change, and this says nothing about the skill.");
    else if (e.status === "error" && e.resume) out.push(`An infrastructure error says nothing about the skill. Continue the eval${untilDay(e)} (runs only the missing runs): orcanaut eval resume ${e.id} [--budget <usd>]`);
  }
  out.push(...summaryLines(e.summary));
  if (e.webUrl) out.push(`Report: ${e.webUrl}`);
  return out;
}

/** The model provider refused the agent's calls on Orcanaut's side (its quota or billing): Continue would meet it again. */
const providerRefused = (e: Eval) => e.status === "error" && !!e.verdict?.reasons[0]?.startsWith("infra: the model provider refused");

function summaryLines(s: EvalSummary | null | undefined): string[] {
  if (!s) return [];
  const out: string[] = [];
  if (typeof s.tasks === "number") out.push(`Tasks: ${s.tasks}${typeof s.runs === "number" ? `, runs: ${s.runs}` : ""}`);
  return out;
}

type Json = Record<string, unknown>;
const obj = (x: unknown): Json | undefined => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : undefined);

type ReusedRow = { taskId: string; series: number };
/** More pieces than this and the tasks are only counted ("31 tasks"). */
const MAX_PIECES = 8;

/** "tasks 01–12, 15", or "31 tasks" when naming them takes too long. */
function taskNames(ids: string[]): string {
  const pieces: string[][] = [];
  for (const id of ids) {
    const last = pieces.at(-1), before = last?.at(-1);
    if (before !== undefined && /^\d+$/.test(before) && /^\d+$/.test(id) && Number(id) === Number(before) + 1) last!.push(id);
    else pieces.push([id]);
  }
  const names = pieces.flatMap((p) => (p.length > 2 ? [`${p[0]}–${p.at(-1)}`] : p));
  return names.length > MAX_PIECES ? plural(ids.length, "task") : `${ids.length === 1 ? "task" : "tasks"} ${names.join(", ")}`;
}

/** "tasks 01–12, 15, 3 runs each; task 20, 1 run", the same words as the web's report (lib/reused.ts of the web app). */
export function reusedTasks(runs: ReusedRow[]): string {
  const perTask = new Map<string, number>();
  for (const x of runs) perTask.set(x.taskId, (perTask.get(x.taskId) ?? 0) + 1);
  const byRuns = new Map<number, string[]>();
  for (const [id, n] of [...perTask].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))) byRuns.set(n, [...(byRuns.get(n) ?? []), id]);
  return [...byRuns].sort(([a], [b]) => b - a).map(([n, ids]) => `${taskNames(ids)}, ${plural(n, "run")}${ids.length === 1 ? "" : " each"}`).join("; ");
}

/** "25 Dec 2026" (UTC), or nothing for what is not a date. */
const day = (iso: unknown) => {
  const d = new Date(typeof iso === "string" ? iso : NaN);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

/**
 * The previous version's runs the eval took from earlier evals (report.reused), a line per source eval: how many, the eval,
 * its day and its address. When only a part was reused, which tasks; each run is in --json. Nothing when every run is the
 * eval's own.
 */
export function reusedText(r: Json, webUrl?: string): string[] {
  // the first and the last day the runs were made; one when it was the same
  const days = (xs: { at: unknown }[]) => {
    const at = xs.flatMap((x) => (typeof x.at === "string" ? [x.at] : [])).sort();
    const named = [...new Set([day(at[0]), day(at.at(-1))])].filter(Boolean);
    return named.length ? `, ${named.join(" to ")}` : "";
  };
  const reused = obj(r.reused);
  const runs = (Array.isArray(reused?.runs) ? (reused!.runs as Json[]) : []).map((x) => ({ taskId: hostile(x.taskId), series: Number(x.series), evalId: hostile(x.evalId), at: x.at }));
  if (!runs.length) return [];
  const by = new Map<string, typeof runs>();
  for (const x of runs) by.set(x.evalId, [...(by.get(x.evalId) ?? []), x]);
  // a paused eval's report counts only its complete tasks, so how many runs the version has is not known
  const label = obj(obj(r.versions)?.baseline)?.label;
  const stats = r.paused || typeof label !== "string" ? undefined : obj(obj(obj(r.testSuccess)?.byVersion)?.[label])?.perTask;
  const total = (Array.isArray(stats) ? (stats as Json[]) : []).reduce((a, t) => a + (Number(t.n) || 0) + (Number(t.infra) || 0), 0);
  const all = total > 0 && runs.length >= total, base = webUrl?.includes("/evals/") ? webUrl.split("/evals/")[0] : undefined;
  return [...by].flatMap(([id, xs]) => [
    `${total > runs.length ? `${xs.length} of ${total} runs` : plural(xs.length, "run")} of v${String(reused!.version)} reused from eval ${base ? id.slice(0, 8) : id}${days(xs)}${base ? ` (${base}/evals/${id})` : ""}`,
    ...(all ? [] : [`  ${reusedTasks(xs)}`]),
  ]);
}

/**
 * The text form of an `orcanaut.report/v1` report: what was compared, the verdict and its reasons,
 * the rules kept and the time. The whole report is `--json`; the full sections are on the web.
 */
/** What a rule's change and interval do not say by themselves. A proven difference is one whose interval leaves out 0. */
const ruleNote = (x: Json): string | null => {
  if (heldBack(x)) return `not proven${heldBack(x)}`;
  const d = obj(x.difference);
  if (x.result === "not-enough-tasks") return x.change === "removed" ? "too few tasks" : needsTasks(typeof d?.n === "number" ? d.n : Array.isArray(x.tasks) ? x.tasks.length : 0, MIN_RULE_TASKS);
  if (x.result === "not-checked") return "not checked by this eval";
  return x.result === "no-difference" ? (typeof d?.value !== "number" ? "no clear change" : leavesOutZero(d as unknown as Est) ? "not proven" : null) : null;
};
/** What holds back a change whose 95% interval leaves out 0 (the engine's HeldBack): a rule, a number of the conclusion or a plugin's score. */
type HeldBack = { oneRun?: unknown; sideBySide?: unknown };
/** Why such a change is not proven, the engine's words (heldBackReason); "" when nothing holds it back. */
const heldBack = (x: HeldBack | undefined) => (x?.oneRun === true ? ": 1 run per task needs stronger proof" : x?.sideBySide === true ? ": numbers read side by side need stronger proof" : "");
/** The web app's words at a run that reached its time limit, and at one whose environment failed. */
const TIMED_OUT = "Timed out: a run has a time limit, and one that reaches it gives no result for its rules";
const INFRA_ERROR = "Infrastructure error: the environment failed, so the run gives no result for its rules";
/** Why AI did not read a rule, for its author. */
const TOO_LONG = "Not read: the rule has over 2,000 characters. Shorten its text";
const NOT_READABLE = "Not read: the task no longer matches the rule in this version. Update the task";
const RULE_MARK: Record<string, string> = { new: " [new]", changed: " [changed]", removed: " [removed]", unknown: " [not known]" };
const points = (e: Estimate) => `${e.value >= 0 ? "+" : ""}${Math.round(e.value * 100)} points${interval(e, (n) => String(Math.round(n * 100)))}`;

/**
 * The rule table of the report (ruleTests, the cloud): each rule of the version's rule list, checked by the rule checks
 * of the tasks linked to it, per version, the change in points and the result; one line when the tasks name no rules.
 */
/** A rule no check can see, in plain words; reports written before 23 Dec 2026 may hold the raw value. */
const notTestableText = (s: string) => s === "testable: trajectory" ? "it shows only in the agent's steps, not in the code it leaves" : s === "testable: no" ? "a test of the code cannot see it" : s;

type TaskCounts = { taskId: string; n: number; c: number; rules?: Record<string, { n: number; c: number }> };
/**
 * A rate's two values beside its paired change: the means the change is the difference of (Estimate.means: the tasks
 * both versions ran, each alike), so new − previous is the change. A report from before 23 Dec 2026 has no means: the
 * same means from its per-task counts (of: a task's value, null without one). Null without a change.
 */
export function pairedSides(r: Record<string, unknown>, est: unknown, of: (t: TaskCounts) => number | null): { prev: number; cand: number } | null {
  const e = obj(est), means = obj(e?.means);
  if (typeof means?.candidate === "number" && typeof means.baseline === "number") return { cand: means.candidate, prev: means.baseline };
  const versions = obj(r.versions), c = obj(versions?.candidate)?.label, p = obj(versions?.baseline)?.label;
  if (!e || typeof c !== "string" || typeof p !== "string") return null;
  const per = (l: string) => ((obj(obj(obj(r.testSuccess)?.byVersion)?.[l])?.perTask ?? []) as TaskCounts[]);
  const prevBy = new Map(per(p).map((t) => [t.taskId, of(t)]));
  const pairs = per(c).flatMap((t) => { const a = of(t), b = prevBy.get(t.taskId); return a !== null && b != null ? [[a, b] as const] : []; });
  if (!pairs.length) return null;
  const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
  return { cand: mean(pairs.map(([a]) => a)), prev: mean(pairs.map(([, b]) => b)) };
}
/** Older reports without paired means need the test ids actually linked to each task. */
function rulesShare(rows: Json[]) {
  const byTask = new Map<string, Set<string>>();
  for (const row of rows) {
    const ids = typeof row.testRuleId === "string" ? [row.testRuleId] : [String(row.id), ...(typeof row.from === "string" ? [row.from] : [])];
    for (const task of Array.isArray(row.tasks) ? row.tasks : []) {
      const keys = byTask.get(String(task)) ?? new Set<string>();
      for (const id of ids) keys.add(id);
      byTask.set(String(task), keys);
    }
  }
  return (t: TaskCounts) => {
    const keys = byTask.get(t.taskId);
    if (!keys) return null;
    const x = Object.entries(t.rules ?? {}).filter(([id]) => keys.has(id)).reduce((a, [, v]) => ({ n: a.n + v.n, c: a.c + v.c }), { n: 0, c: 0 });
    return x.n ? x.c / x.n : null;
  };
}

function reportLabels(r: Json): string[] {
  const versions = obj(r.versions);
  return [obj(versions?.baseline)?.label, obj(versions?.candidate)?.label].filter((x): x is string => typeof x === "string");
}

export function ruleTestsText(r: Record<string, unknown>, title?: string, shown: (label: string) => string = (l) => l): string[] {
  const t = obj(r.ruleTests);
  if (!t) return [];
  const rows = Array.isArray(t.rows) ? t.rows.map((x) => obj(x) ?? {}) : [];
  if (!rows.length) return typeof t.noLinks === "string" ? ["", `Rules: ${t.noLinks}`] : [];
  const labels = reportLabels(r);
  // each task alike; beside a change, the means it is the difference of (pairedSides)
  const rate = (v: Record<string, unknown> | undefined, shown?: number) => (typeof v?.runs === "number" && v.runs > 0 ? `${Math.round(Number(shown ?? v.rate) * 100)}% (${v.runs} run${v.runs === 1 ? "" : "s"})` : "n/a");
  const side = (sides: { prev: number; cand: number } | null, l: string) => (sides ? (l === labels[1] ? sides.cand : l === labels[0] ? sides.prev : undefined) : undefined);
  const out = ["", title ?? "Rules (each rule by the checks of the tasks linked to it; a run keeps it when all of them pass)"];
  const adherence = obj(r.checkRulesAdherence), read = adherence?.rows, aiRows = Array.isArray(read) ? read.map((x) => obj(x)) : [];
  const overall = obj(t.overall);
  const diff = obj(t.difference) as Estimate | undefined;
  const all = pairedSides(r, diff, rulesShare(rows.filter((x) => x.change !== "removed")));
  if (overall) out.push(`  followed: ${labels.map((l) => { const o = obj(overall?.[l]); return `${shown(l)} ${typeof o?.checks === "number" && o.checks > 0 ? `${Math.round(Number(side(all, l) ?? o.rate) * 100)}%` : "n/a"}`; }).join(", ")}${diff && typeof diff.value === "number" ? `; change ${points(diff)}` : ""}`);
  // a plugin's rules by skill (rule ids belong to their skill)
  const grouped = !!r.plugin && rows.some((x) => typeof x.skill === "string");
  if (grouped) rows.sort((a, b) => String(a.skill ?? "").localeCompare(String(b.skill ?? "")));
  rows.forEach((x, i) => {
    if (grouped && x.skill !== rows[i - 1]?.skill) out.push(`  ${String(x.skill ?? "the plugin")}:`);
    const tasks = Array.isArray(x.tasks) ? x.tasks.length : 0;
    // a version without its own rule list: not known whether a rule is new, changed or the same; an older report says "same" without text
    const taskText = x.textSource === "task";
    const change = taskText || (t.version === undefined && x.change === "same" && typeof x.text !== "string") ? "unknown" : String(x.change);
    const source = taskText ? " (from task.yaml)" : typeof x.textFrom === "number" ? ` (from v${x.textFrom}'s rule list)` : "";
    const text = typeof x.text === "string" ? `${x.text}${source}` : "(no text in the rule list)";
    out.push(`  ${String(x.id)}${!taskText && typeof x.from === "string" ? ` (was ${x.from})` : ""}${RULE_MARK[change] ?? ""} ${text}`);
    const by = obj(x.byVersion);
    const d = obj(x.difference) as Estimate | undefined;
    const sides = d ? pairedSides(r, d, rulesShare([x])) : null;
    const parts = tasks ? [`${tasks} task${tasks === 1 ? "" : "s"}`, ...labels.map((l) => `${shown(l)} ${rate(obj(by?.[l]), side(sides, l))}`), ...(d && typeof d.value === "number" ? [points(d)] : []), ...(typeof obj(x.without)?.rate === "number" ? [`without skill ${rate(obj(x.without))}${obj(x.without)!.rate === 1 ? ", kept without it too" : ""}`] : []), ...labels.flatMap((l) => { const n = Number(obj(by?.[l])?.timedOut); return n > 0 ? [`${labels.length > 1 ? `${shown(l)}: ` : ""}${n} run${n === 1 ? "" : "s"} timed out`] : []; }), ...(x.checkedBy === "steps" ? ["checked by the agent's steps"] : []), ...(Array.isArray(x.aiTasks) && x.aiTasks.length ? ["by AI"] : [])] : [];
    out.push(`      ${[...parts, ruleNote(x)].filter(Boolean).join(" · ")}${typeof x.notTestable === "string" ? ` (nothing can check it: ${notTestableText(x.notTestable)})` : ""}`);
    for (const f of Array.isArray(x.leadsTo) ? x.leadsTo.map((y) => obj(y) ?? {}) : []) out.push(`      serious finding in ${hostile(f.path)}${typeof f.line === "number" ? `:${f.line}` : ""}: ${hostile(f.title)}`);
    // what an AI model read about a rule nothing else can check: it counts in the numbers above, except in a report from before 29 Dec 2026
    const counted = adherence?.counted === true, byAi = Array.isArray(x.aiTasks) && x.aiTasks.length > 0;
    const ai = typeof x.notTestable === "string" ? aiRows.find((y) => y?.id === x.id && y?.skill === x.skill) : undefined;
    const said = labels.flatMap((l) => { const v = obj(obj(ai?.byVersion)?.[l]); return v ? [`${shown(l)} kept ${String(v.kept)}, broken ${String(v.broken)}${v.unclear ? `, cannot tell ${String(v.unclear)}` : ""}`] : []; });
    const assessments = adherence?.assessments;
    if (Array.isArray(assessments)) {
      for (const a of assessments) if (a && a.skill === x.skill && (counted ? byAi && (a.rule ?? a.id) === x.id : a.id === x.id || a.id === x.from)) {
        out.push("      AI · " + [a.taskId, a.arm, a.trial, a.status, a.reason === "timed-out" ? TIMED_OUT : a.reason === "too-long" ? TOO_LONG : a.reason === "infra-error" ? INFRA_ERROR : a.reason === "not-readable" ? NOT_READABLE : a.reason, a.evidence].filter(Boolean).map((s) => hostile(String(s), 300)).join(" · "));
        for (const line of Array.isArray(a.lines) ? a.lines : []) out.push(`        ${hostile(String(line), 300)}`);
        // read twice and not agreed: what each reading said
        if (!Array.isArray(a.lines) && Array.isArray(a.readings)) for (const [k, y] of a.readings.entries()) {
          out.push(`        reading ${k + 1} · ${hostile(String(y?.status), 300)}`);
          for (const line of Array.isArray(y?.lines) ? y.lines : []) out.push(`          ${hostile(String(line), 300)}`);
        }
      }
    } else if (said.length) out.push(`      by AI, not counted: ${said.join(" · ")}`);
  });
  if (rows.some((x) => x.change === "removed")) out.push("  Removed rules: their tests still run, so the row shows what dropping the rule cost; not part of followed or the verdict.");
  return out;
}

/** One of the conclusion's two numbers, or its cost and time, as the engine writes them (report conclusion). */
type ConclusionNumber = { previous: number | null; new: number | null; change: Est | null; reading: string; tasks: number } & HeldBack;
/** What the interval does not show: a proven change and one whose interval includes 0 are read from it. */
const numberNote = (n: ConclusionNumber) => (n.reading === "not-enough-tasks" ? fewTasks(n.tasks, MIN_RULE_TASKS) : n.reading === "not-proven" && (heldBack(n) || (n.change && leavesOutZero(n.change))) ? `not proven${heldBack(n)}` : "");
const numberText = (n: ConclusionNumber) => [
  `${n.previous === null ? "" : `${pct(n.previous)} → `}${pct(n.new)}`,
  n.change ? `${signedPts(n.change.value)} (95% CI ${signedPts(n.change.ciLow)} to ${signedPts(n.change.ciHigh)})` : "",
  numberNote(n),
].filter(Boolean).join(", ");

/**
 * The measured numbers of the report's conclusion (the cloud's; nothing is computed here): the Rules score,
 * the number the gate reads, and cost or time when proven. The verdict above them is the only rating (owner, 26 Dec
 * 2026): the conclusion's own word and sentence stay in --json. Nothing for a report without one.
 */
function conclusionText(r: Json): string[] {
  const c = obj(r.conclusion);
  if (!c || (!obj(c.rules) && (c.kind === "invalid" || typeof c.noRules !== "string"))) return typeof c?.why === "string" && c.kind === "invalid" ? [`No reliable result. ${c.why}`] : [];
  const out = [obj(r.plugin) ? "Measured in the whole plugin (previous → new):" : "Measured (previous → new):"];
  if (c.kind === "invalid" || c.kind === "not-finished") out.push(`  ${c.kind === "invalid" ? "No reliable result." : "Partial result."}${typeof c.why === "string" ? ` ${c.why}` : ""}`);
  const x = obj(c.rules), num = (y: Json) => y as unknown as ConclusionNumber;
  const count = (y: unknown, w: string) => `${String(y)} ${w}${y === 1 ? "" : "s"}`;
  // a version without its own rule list never reads "same": its rules are "not known"; an older report has no count of them
  const rt = obj(r.ruleTests);
  const listless = !!rt && rt.version === undefined && !x?.unknown && !(Array.isArray(rt?.rows) && rt.rows.some((y) => typeof obj(y)?.text === "string"));
  // With a version list, unmatched checks contribute to the measured rate but not to definition coverage.
  const unmatched = rt?.version !== undefined && typeof x?.unknown === "number" && x.unknown > 0 ? x.unknown : 0;
  const kinds = x && !listless ? ([[x.same, "same"], [x.changed, "changed"], [x.new_, "new"], [unmatched ? 0 : x.unknown, "not known"]] as const).filter(([k]) => k).map(([k, w]) => `${String(k)} ${w}`).join(", ") : "";
  const rules = x ? `  ${KEPT_TESTED}: ${numberText(num(x))} · ${String(x.checked)} of ${count(x.total, "rule")} checked${num(x).previous === null || !kinds ? "" : `: ${kinds}`}${unmatched ? ` · ${count(unmatched, "measured rule")} without a matching definition` : ""} · ${count(x.tasks, "task")}`
    : `  Rules score: not checked${typeof c.noRules === "string" ? `. ${c.noRules}` : ""}`;
  const score = scoreOf(r.rulesScore), whole = score ? `  Rules score: ${scoreText(score)}` : null;
  out.push(...[whole, rules].filter((y): y is string => !!y));
  // facts beside the numbers: they decide nothing
  const plain = obj(r.withoutSkill), alone = obj(plain?.rules)?.rate, from = obj(plain?.reused);
  if (plain && plain.runs) out.push(`  Without the skill: ${typeof alone === "number" ? `${pct(alone)} of the tested rules kept` : "no rule checked"} · ${count(plain.runs, "run")}${from ? `, ${String(from.runs)} reused from earlier evals` : ""} · for information, does not decide`);
  const labels = reportLabels(r), counted = (k: string) => labels.map((l) => obj(obj(rt?.overall)?.[l])?.[k]).map((y) => (typeof y === "number" ? y : 0));
  const nothing = counted("nothing"), apart = counted("notApplicable");
  if (nothing.some((y) => y > 0)) out.push(`  Nothing to check: ${nothing.join(" → ")} rule checks where the run had nothing the check reads; they count as not kept`);
  if (apart.some((y) => y > 0)) out.push(`  Not applicable: ${apart.join(" → ")} rule checks in runs the rule does not apply to; they count neither way`);
  for (const p of (Array.isArray(c.alsoProven) ? c.alsoProven : []).map(obj)) {
    const e = obj(p?.change) as unknown as Est | undefined;
    if (!p || !e) continue;
    const f = (v: unknown) => (typeof v !== "number" ? "n/a" : p.metric === "Time per run" ? minutes(v) : usd(v));
    out.push(`  ${String(p.metric)}: ${f(p.previous)} → ${f(p.new)}, ${signedPct(e.value)} (95% CI ${signedPct(e.ciLow)} to ${signedPct(e.ciHigh)})`);
  }
  return out;
}

/** New serious findings and warnings the text lists; the rest are on the Security page. */
const FINDINGS_SHOWN = 10;
const LEVELS = ["serious", "warning", "note"] as const;

/**
 * What the security check found (report.security), before the result: it does not say which version is better. Nothing for
 * a report from before the check (23 Dec 2026). `version` names the new version: a skill's report has only the skill's
 * name in its label. Never that a version is harmless. The findings' texts are hostile.
 */
export function securityText(r: Json, at: { version?: string; webUrl?: string } = {}): string[] {
  const s = obj(r.security);
  if (!s) return [];
  const { webUrl } = at, cand = at.version ?? (hostile(obj(obj(r.versions)?.candidate)?.label) || "the new version");
  const pv = obj(s.previous)?.version, prev = typeof pv === "number" ? `v${pv}` : null;
  const message = hostile(s.message);
  if (s.status === "failed") return [`Security: the check did not finish, so the files of ${cand} were not checked${message ? `: ${message}` : ""}`];
  const n = (state: string, level: string) => { const x = obj(obj(s.counts)?.[state])?.[level]; return typeof x === "number" ? x : 0; };
  const words = (state: string, levels: readonly string[], pre = "") => levels.filter((l) => n(state, l)).map((l) => plural(n(state, l), `${pre}${l === "serious" ? "serious finding" : l}`)).join(", ");
  const nw = prev ? "new " : "", where = prev ? `new in ${cand}` : `in ${cand}`;
  const open = typeof s.open === "number" ? s.open : n("new", "serious"), accepted = n("new", "serious") - open;
  const rest = words("new", ["warning", "note"], nw), same = words("same", LEVELS);
  const out: string[] = [];
  if (open) out.push(`Security: ${plural(open, "serious finding")} ${open === 1 ? "is" : "are"} ${where}`);
  else if (accepted) out.push(`Security: ${plural(accepted, "serious finding")} ${accepted === 1 ? "is" : "are"} ${where}, accepted by an admin`);
  else if (rest) out.push(`Security: ${rest} in ${cand}, nothing serious${prev ? " is new" : ""}`);
  else if (same) out.push(`Security: nothing new in ${cand}`);
  else {
    const f = obj(obj(s.files)?.candidate)?.files;
    out.push(`Security: nothing found in ${cand}${typeof f === "number" ? `. Its ${plural(f, "file")} ${f === 1 ? "was" : "were"} checked against fixed rules; that is not proof that it is harmless` : ""}`);
  }
  const listed = (Array.isArray(s.findings) ? s.findings : []).map(obj).filter((f): f is Json => f?.state === "new" && (f.level === "serious" || f.level === "warning"));
  const shown = listed.slice(0, FINDINGS_SHOWN);
  const places = shown.map((f) => { const p = hostile(f.path); return !p ? "not in the skill's files" : typeof f.line === "number" ? `${p}:${f.line}` : p; });
  const width = Math.min(40, Math.max(0, ...places.map((p) => p.length)));
  shown.forEach((f, i) => {
    out.push(`  ${String(f.level).toUpperCase()}  ${places[i]!.padEnd(width)}  ${hostile(f.title)}`);
    const a = obj(f.accepted);
    if (a) out.push(`           accepted by ${hostile(a.by, 60)}: ${hostile(a.reason, 500)}`);
  });
  if (open && accepted) out.push(`  ${plural(accepted, "serious finding")} of these ${accepted === 1 ? "is" : "are"} accepted by an admin`);
  const more = n("new", "serious") + n("new", "warning") - shown.length;
  if (more > 0) out.push(`  ${more} more not listed here`);
  if (n("new", "note") && (open || accepted)) out.push(`  ${plural(n("new", "note"), `${nw}note`)}`);
  if (same && prev) out.push(`  Also in ${prev}: ${same}`);
  if (s.status === "partly") out.push(`  ${message || "Only a part of the files was checked"}`);
  if (webUrl && (open || accepted || rest || same)) out.push(`  All findings: ${webUrl}/security`);
  return out;
}

/** A report's arm label (its skill's name, "previous") as the web names the version; unchanged without names. */
function shownOf(r: Json, names?: Partial<VersionNames>): (label: string) => string {
  const c = obj(obj(r.versions)?.candidate)?.label, p = obj(obj(r.versions)?.baseline)?.label;
  return (l) => (l === c && names?.cand ? names.cand : l === p && names?.prev ? names.prev : l);
}

export function reportText(report: unknown, at: { evalId?: string; version?: string; webUrl?: string; names?: VersionNames } = {}): string[] {
  const r = obj(report) ?? {};
  const table = obj(obj(r.plugin)?.conclusion) ? skillResultLines(r, at.evalId ?? "<id>", at.names) : [];
  const out: string[] = [...warnings(r.reliability), ...securityText(r, at)];
  // the verdict and its reasons first: the only rating of the eval; then a plugin's skills and the numbers
  const decision = obj(obj(r.verdict)?.decision);
  if (r.cancelled === true) out.push("Eval cancelled: a partial report without a verdict.");
  else if (decision && typeof decision.verdict === "string") {
    out.push(`Verdict: ${verdictText(decision.verdict)}`);
    if (Array.isArray(decision.reasons)) for (const x of decision.reasons) out.push(`  - ${taskWords(String(x))}`);
    const notUsed = decision.skillUse === undefined ? notUsedInOldReport(r) : undefined;
    if (notUsed) out.push(`  - Not used: ${notUsed}`);
  }
  out.push(...table, ...conclusionText(r));
  const versions = obj(r.versions);
  const shown = shownOf(r, at.names);
  if (at.names) out.push(`Compared: ${at.names.prev} → ${at.names.cand}`);
  else if (typeof versions?.compared === "string") out.push(`Compared: ${versions.compared}`);
  out.push(...reusedText(r, at.webUrl));
  out.push(...reportSkillStartText(r));
  const questions = obj(obj(r.verdict)?.questions);
  const gate = obj(questions?.gate);
  if (typeof gate?.summary === "string") out.push(`Questions: ${gate.summary}`);
  out.push(...ruleTestsText(r, undefined, shown));
  out.push(...pluginReportText(r, shown));
  out.push(...timeSplitText(r, shown));
  if (obj(r.reverify)) out.push("Reverification used archived runs. No new AI Review was performed.");
  else out.push(...aiReviewText(r, at.names));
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
function pluginReportText(r: Record<string, unknown>, shown: (label: string) => string = (l) => l): string[] {
  const p = obj(r.plugin);
  if (!p) return [];
  const out = ["", `Plugin ${String(p.name ?? "")}`.trim()];
  for (const s of Array.isArray(p.steps) ? p.steps : []) {
    const st = obj(s) ?? {};
    const start = obj(st.skillStart);
    const how = start ? (start.mode === "explicit" ? ` (told to use ${String(start.skill)}${typeof start.notLoaded === "number" && start.notLoaded > 0 ? `; did not load in ${start.notLoaded} of ${String(start.runs)} runs` : ""})` : " (the agent chose the skills)") : "";
    out.push(`  ${stepName(String(st.id))}${how}: ${verdictText(String(st.verdict ?? "-"))}, kept rules ${change(st.rulesChange)}`);
  }
  out.push(...pluginSkillsText(p), ...pluginRunsText(r, shown));
  return out;
}

const change = (e: unknown) => {
  const x = obj(e) as Estimate | undefined;
  return x && typeof x.value === "number" ? `${x.value >= 0 ? "+" : ""}${(x.value * 100).toFixed(1)} points${interval(x, (n) => (n * 100).toFixed(1))}` : "n/a";
};

/** The gate's floor for cost, time and steps (MIN_EFFECT_TASKS in the engine): below it a change has no direction. */
const MIN_EFFECT_TASKS = 5;
/** Fewer tasks than this read "needs 1 more task" (MIN_RULE_TASKS in the engine's rule table). */
const MIN_RULE_TASKS = 2;
/** What a number without enough tasks says: how many more it needs, the web's words. `have`: the tasks both versions ran. */
const needsTasks = (have: number, min: number) => `needs ${plural(Math.max(1, min - have), "more task")}`;
/** The same for a count that can be enough and still have no reading (nothing to pair). */
const fewTasks = (have: number, min: number) => (have < min ? needsTasks(have, min) : "too few tasks");
/** The smallest change a reading names a direction for when the interval includes 0 (10 points or 10%; the web's READING_MIN_CHANGE). */
const READING_MIN_CHANGE = 10;

/** A change with its 95% interval over n tasks, as the engine writes it in plugin.skills[].*Scores. */
type Est = { value: number; ciLow: number; ciHigh: number; ciHighStrict?: number; n: number };
type Metric = { previous: number | null; new: number | null; change: Est | null } & HeldBack;
const leavesOutZero = (e: Est) => e.ciLow > 0 || e.ciHigh < 0;
const minutes = (ms: number | null) => { if (ms == null) return "n/a"; const t = Math.round(ms / 1000); return t >= 60 ? `${Math.floor(t / 60)}m ${String(t % 60).padStart(2, "0")}s` : `${t}s`; };
const signedPct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x))}%`;
const signedPts = (x: number) => { const v = Math.round(x * 100); return v === 0 ? "0 points" : `${v > 0 ? "+" : "−"}${Math.abs(v)} points`; };

/**
 * How to read a change, as the web's Scores: "proven …" when the 95% interval leaves out 0 (cost, time and steps, read
 * side by side: the 97.5% interval, from the strict upper bound), "…, not proven" from a change of 10 points or 10%,
 * (held, the engine's: the 95% interval is not enough for this number, so not proven, with the reason),
 * "not proven" below that, "no clear change" at 0; cost and time below 5 tasks "needs 2 more tasks"; never better or worse.
 */
const strictEffort = (e: Est): Est => (e.ciHighStrict === undefined || e.ciHighStrict < e.ciHigh ? e
  : { ...e, ciLow: Math.min(e.ciLow, 100 * ((1 + e.value / 100) ** 2 / (1 + e.ciHighStrict / 100) - 1)), ciHigh: e.ciHighStrict });
export function readingOf(e: Est | null | undefined, unit: "pp" | "%", rate = false, held?: HeldBack): string {
  if (!e || typeof e.value !== "number") return "-";
  if (unit === "%" && e.n < MIN_EFFECT_TASKS) return needsTasks(e.n, MIN_EFFECT_TASKS);
  if (e.ciLow === e.ciHigh && e.value !== 0) return "-";
  const [down, up] = rate ? ["drop", "gain"] : ["lower", "higher"];
  const x = unit === "%" ? strictEffort(e) : e;
  const why = heldBack(held);
  if (!why && x.ciLow > 0) return `proven ${up}`;
  if (!why && x.ciHigh < 0) return `proven ${down}`;
  const size = unit === "pp" ? e.value * 100 : e.value;
  if (Math.abs(size) < 1e-7) return "no clear change";
  return `${Math.abs(size) < READING_MIN_CHANGE ? "not proven" : `${size > 0 ? up : down}, not proven`}${why}`;
}

/** The width of a metric's name on a skill's page. */
const NAME = 23;
/** One metric of a skill's row: previous → new and the change; with the interval and its reading on the skill's page. */
function metricText(name: string, m: Metric | undefined, unit: "pp" | "%", f: (x: number | null) => string, full: boolean, rate = false): string | null {
  if (!m) return null;
  const e = m.change;
  const values = m.previous !== null ? `${f(m.previous)} → ${f(m.new)}` : m.new !== null ? f(m.new) : "";
  const ch = !e ? "" : unit === "pp" ? signedPts(e.value) : signedPct(e.value);
  if (!full) return `${name} ${values}${ch ? ` (${ch})` : ""}`.replace(/ +/g, " ");
  const ci = e ? (unit === "pp" ? ` (95% CI ${signedPts(e.ciLow)} to ${signedPts(e.ciHigh)})` : ` (95% CI ${signedPct(e.ciLow)} to ${signedPct(e.ciHigh)})`) : "";
  // the interval shows what is proven; said only: too few tasks, and an interval without 0 that is not enough
  const reading = readingOf(e, unit, rate, m), note = reading.startsWith("needs ") ? reading : e && leavesOutZero(e) && !reading.startsWith("proven") ? `not proven${heldBack(m)}` : "";
  return `${name.padEnd(NAME)} ${values}${ch ? `  ${ch}${ci}` : ""}${note ? `  ${note}` : ""}`;
}

type Scores = { tasks: number; runs: { previous: number | null; new: number }; rules?: Metric; /** the Rules score, from cloud 26 Dec 2026 */ score?: unknown; timePerRun: Metric; costPerRun?: Metric };
const scoresOf = (x: unknown) => obj(x) as unknown as Scores | undefined;
const scoreLines = (s: Scores, full: boolean) => [
  scoreOf(s.score) ? `${full ? "rules score".padEnd(NAME) : "rules score"} ${full ? scoreText(scoreOf(s.score)!) : scorePair(scoreOf(s.score)!)}` : null,
  full || !scoreOf(s.score) ? metricText(KEPT_TESTED.toLowerCase(), s.rules, "pp", (x) => pct(x), full) : null,
  metricText("time per run", s.timePerRun, "%", minutes, full),
  metricText("cost per run", s.costPerRun, "%", (x) => usd(x), full),
].filter((x): x is string => !!x);

/** RESULT of a whole-plugin row: the change of the rules kept, read as the web's Scores; fewer than 2 tasks say how many it needs. */
const wholeResult = (s: Scores | undefined, e: Est | undefined) => ((s?.tasks ?? e?.n ?? 0) < MIN_RULE_TASKS ? needsTasks(s?.tasks ?? e?.n ?? 0, MIN_RULE_TASKS) : readingOf(e, "pp", true, s?.rules));
const usedText = (u: Record<string, unknown> | undefined) => (u ? `used on ${String(u.ownTasks)} of ${String(u.ownTotal)} own tasks${Number(u.otherTasks) ? `, and on ${String(u.otherTasks)} other task${u.otherTasks === 1 ? "" : "s"}` : ""}` : "");

/**
 * The plugin's skills (item 168): changed first; a changed skill's own step and the whole plugin on its tasks as
 * separate lines, never added together. A report from before per-skill scores (23 Dec
 * 2026) prints each skill's gate only.
 */
function pluginSkillsText(p: Record<string, unknown>): string[] {
  const skills = (Array.isArray(p.skills) ? p.skills : []).map((x) => obj(x) ?? {}).sort((a, b) => Number(!!b.changed) - Number(!!a.changed));
  if (!skills.length) return [];
  // with a result per skill the table on top has their rates; the numbers of one skill are on its own page
  if (p.conclusion) return [];
  // An eval from before per-skill scores: the one-line form it always had, in its own order.
  if (!skills.some((sk) => sk.ownScores || sk.wholeScores))
    return (p.skills as unknown[]).map((x) => obj(x) ?? {}).map((sk) => {
      const alone = obj(sk.alone), used = obj(sk.used);
      return `  ${String(sk.name)}${sk.changed ? " (changed)" : ""}: alone ${alone ? verdictText(String(alone.verdict)) : "not run"}; in the whole plugin on its tasks: kept rules ${change(obj(sk.inWhole)?.rulesChange)}`
        + (used ? `; used on ${String(used.ownTasks)} of its ${String(used.ownTotal)} tasks and ${String(used.otherTasks)} other tasks` : "");
    });
  const out = ["", "  Skills (previous → new, the change; each skill's own page: orcanaut report --eval <id> --skill <name>)"];
  for (const sk of skills) {
    const alone = obj(sk.alone), used = obj(sk.used), own = scoresOf(sk.ownScores), whole = scoresOf(sk.wholeScores);
    out.push(`  ${String(sk.skill ?? sk.name)} (${sk.changed ? "changed" : "unchanged"})`);
    if (alone && own) out.push(`    own step: ${verdictText(String(alone.verdict))} · ${own.tasks} tasks · ${scoreLines(own, false).join(" · ")}`);
    if (whole) out.push(`    in the whole plugin: ${wholeResult(whole, whole.rules?.change ?? undefined)} · ${whole.tasks} task${whole.tasks === 1 ? "" : "s"} · ${scoreLines(whole, false).join(" · ")}${used ? ` · ${usedText(used)}` : ""}`);
  }
  return out;
}

/** One skill of a plugin's eval (orcanaut report --skill): both steps with intervals, own step first, never combined; its rules and runs. */
export function pluginSkillText(report: unknown, name: string, names: { cand?: string; prev?: string } = {}): string[] | null {
  const r = obj(report) ?? {};
  const p = obj(r.plugin);
  const sk = (Array.isArray(p?.skills) ? p!.skills : []).map((x) => obj(x) ?? {}).find((x) => x.skill === name || x.name === name);
  if (!p || !sk) return null;
  const skill = String(sk.skill);
  const alone = obj(sk.alone), used = obj(sk.used), own = scoresOf(sk.ownScores), whole = scoresOf(sk.wholeScores);
  const out = [...warnings(r.reliability), `Skill ${skill} of plugin ${String(p.name)} (${sk.changed ? "changed" : "unchanged: no own step"})`];
  // every other skill the agent used, where the table names only the most frequent
  const result = obj(sk.result), why = result?.whyAll ?? result?.why;
  if (result?.kind === "not-used") out.push(`Not used.${typeof why === "string" ? ` ${hostile(why, 2000)}` : ""}`);
  if (!own && !whole) {
    out.push("This eval is from before per-skill scores (23 Dec 2026): it has no numbers per skill.",
      `  alone ${alone ? verdictText(String(alone.verdict)) : "not run"}`);
    return out;
  }
  const shown = shownOf(r, names), runs = whole ? usedRunsOf(r, sk, shown) : [];
  const addStep = (title: string, scores: Scores) => {
    out.push("", title, ...scoreLines(scores, true).map((line) => `  ${line}`));
  };
  // why its own step did not pass: the same words as on the web
  if (typeof alone?.why === "string") out.push("", `Its own step did not pass: ${hostile(alone.why, 2000)}`);
  if (alone && own) addStep(`Own step (told to use ${String(sk.name)}; its gate ${verdictText(String(alone.verdict))}): ${own.tasks} tasks`, own);
  if (whole) addStep(`In the whole plugin (the agent chose${used && !runs.length ? `; ${usedText(used)}` : ""}): ${whole.tasks} task${whole.tasks === 1 ? "" : "s"}`, whole);
  if (runs.length) out.push(...([[USED_OWN, "own"], [USED_OTHER, "other"]] as const).map(([name, on]) => `  ${name.toLowerCase()}: ${runs.map((x) => `${x.version} ${x[on]}`).join(" → ")}`));
  out.push("", `Cost, time and steps need ${MIN_EFFECT_TASKS} tasks or more to prove a change; the two steps are never added together.`);
  const rules = (t: unknown, title: string, checkRulesAdherence:unknown) => {
    const rows = (Array.isArray(obj(t)?.rows) ? (obj(t)!.rows as unknown[]) : []).map((x) => obj(x) ?? {}).filter((x) => x.skill === skill);
    return rows.length ? ruleTestsText({ versions: r.versions, checkRulesAdherence, ruleTests: { rows } }, title, shown).slice(1) : [];
  };
  const ownRules = rules(sk.ownRules, `Rules of ${skill} · own step`, sk.ownCheckRulesAdherence), wholeRules = rules(r.ruleTests, `Rules of ${skill} · in the whole plugin`, r.checkRulesAdherence);
  if (ownRules.length) out.push("", ...ownRules);
  if (wholeRules.length) out.push("", ...wholeRules);
  return out;
}

/** What the plugins did in each version's runs (report plugins.byVersion): loaded, MCP servers, hooks that ran or blocked. */
function pluginRunsText(r: Record<string, unknown>, shown: (label: string) => string = (l) => l): string[] {
  const by = obj(obj(r.plugins)?.byVersion);
  if (!by) return [];
  const n = (x: unknown) => (typeof x === "number" ? x : 0);
  const runs = (k: number) => `${k} run${k === 1 ? "" : "s"}`;
  const out = ["", "  In the runs:"];
  for (const [label, ps] of Object.entries(by)) {
    for (const p of (Array.isArray(ps) ? ps : []).map(obj)) {
      if (!p) continue;
      const total = n(p.runs);
      out.push(`    ${shown(label)}: loaded in ${total - n(p.notLoaded)} of ${runs(total)}${n(p.notLoaded) ? ` (not in ${n(p.notLoaded)}: infra errors)` : ""}`);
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
  if (versions) out.push(`    Claude Code: ${Object.entries(versions).map(([l, v]) => `${shown(l)} ${(Array.isArray(v) ? v : []).join(", ")}`).join("; ")}`);
  return out;
}

/** The criteria of the AI Review in the order and words of the web; a report from before a criterion has none of it. */
const REVIEW_CRITERIA: Record<string, string> = {
  followsSkill: "Follows the skill", correctness: "Correctness", scope: "No unrelated changes",
  conventions: "Follows the project's conventions", readability: "Simplicity", risk: "Safety of the change",
};

/**
 * The blind AI Review in a few lines: the preference for the new version, the tally, the same by criterion and the
 * model's summary with its differences, and what code says about the runs; the other
 * arm is "previous", or "without skill" when the eval had no previous version (the agent without the skill). Without a
 * review, one line why (the report's aiReviewSkipped), or a neutral line for an older report of two arms.
 */
export function aiReviewText(report: unknown, names?: VersionNames): string[] {
  const r = obj(report) ?? {};
  const versions = obj(r.versions);
  const base = obj(versions?.baseline);
  const without = base?.role === "without" || (base?.role === undefined && /\(without\)/.test(String(versions?.compared ?? "")));
  const prev = names?.prev ?? (without ? "without skill" : "previous");
  const cand = names?.cand ?? "new";
  const p = obj(r.aiReview);
  const head = ["", "AI Review (blind comparison, advisory)"];
  if (!p) {
    const why = obj(r.aiReviewSkipped)?.message;
    // a report stored before 28 Dec 2026 has the old spelling
    if (typeof why === "string") return [...head, `  ${why.replace(/\bAI r(?=eview\b)/g, "AI R")}`];
    return base ? [...head, "  This eval has no AI Review."] : [];
  }
  const s = obj(p.summary);
  const n = (x: unknown) => (typeof x === "number" ? x : 0);
  if (!s) {
    const notes = Array.isArray(p.notes) ? p.notes.map(String) : [];
    if (Array.isArray(p.facts)) notes.unshift(...p.facts.map((x) => hostile(x, 300)));
    return [...head, `  ${notes.length ? notes.join(" ") : "The review compared no pairs."}`];
  }
  // the pairs without a side: both answers say there is no difference, or they disagree (a report from before 30 Dec 2026 counts both as ties)
  const undecided = (c: Record<string, unknown>) => `no difference in ${n(c.ties)}${typeof c.cannotTell === "number" ? ` · cannot tell in ${c.cannotTell}` : ""}`;
  const left = n(p.planned) - n(s.previousWins) - n(s.newWins) - n(s.ties) - n(s.cannotTell);
  const facts = Array.isArray(p.facts) ? p.facts.map((x) => hostile(x, 300)).filter(Boolean) : [];
  const est = s.estimate as Estimate | undefined;
  const out = [...head, `  preference for ${cand}: ${pct(est)}${interval(est, (x) => pct(x))} over ${n(s.tasks)} task${n(s.tasks) === 1 ? "" : "s"} (50% = no preference)`,
    `  ${prev} preferred in ${n(s.previousWins)} · ${cand} in ${n(s.newWins)} · ${undecided(s)}${left > 0 ? ` · not compared ${num(left)}` : ""}`];
  for (const [id, label] of Object.entries(REVIEW_CRITERIA)) {
    const c = obj(obj(s.criteria)?.[id]);
    if (c && [c.previousWins, c.newWins, c.ties].every((x) => typeof x === "number")) out.push(`    ${label}: ${prev} in ${n(c.previousWins)} · ${cand} in ${n(c.newWins)} · ${undecided(c)}`);
  }
  const brief = obj(p.summarizeReview);
  const notes = Array.isArray(p.notes) ? p.notes.map(String) : [];
  if (typeof brief?.summary === "string") {
    // empty when code took the sentence out: then the differences stand alone, or nothing does
    const sentence = hostile(brief.summary, 600);
    if (sentence.trim()) out.push(`  ${sentence}`);
    for (const d of Array.isArray(brief.differences) ? brief.differences.map((x) => hostile(x, 300)).filter(Boolean) : []) out.push(`    - ${d}`);
    const caveat = hostile(brief.caveat, 300);
    if (caveat) out.push(`  ${caveat}`);
  } else out.push(`  ${noSummaryText(n(s.newWins) + n(s.previousWins) + n(s.cannotTell), n(s.ties), notes)}`);
  for (const i of Array.isArray(brief?.instructions) ? brief.instructions.map((y) => obj(y) ?? {}) : []) out.push(`  new in the skill${typeof i.path === "string" ? ` (${hostile(i.path)})` : ""}: "${hostile(i.line, 300)}": ${hostile(i.note, 300)}`);
  for (const f of facts) out.push(`  ${f}`);
  const compared = comparedText(notes);
  if (compared) out.push(`  ${compared}`);
  return out;
}

const plainWhy = (why: string) => (/^review budget reached\b/.test(why) || why === "the review budget ran out" ? "the review budget ran out" : why);
const num = (x: number) => x.toLocaleString("en-US");

/** The line where the summary would be when none was written, as on the web: "No difference in any of 3 pairs. No summary: the review budget ran out." */
export function noSummaryText(others: number, ties: number, notes: string[]): string {
  const why = notes.find((x) => /no summary written/.test(x));
  const lead = !others && ties > 0 ? (ties === 1 ? "No difference in the pair. " : `No difference in any of ${num(ties)} pairs. `) : "";
  return `${lead}No summary${why ? `: ${plainWhy(why.replace(/: no summary written$/, ""))}` : " was written"}.`;
}

/** How many pairs the review compared when it stopped early ("Compared 2 of 6 pairs: the review budget ran out."), as on the web. */
export function comparedText(notes: string[]): string | null {
  for (const note of notes) {
    const m = /^(.*): (\d+) of (\d+) pairs (?:compared|judged)/.exec(note);
    if (m) return `Compared ${num(Number(m[2]))} of ${num(Number(m[3]))} pairs: ${plainWhy(m[1]!)}.`;
  }
  return null;
}

/** Minutes and seconds of a duration in ms ("n/a" when it was not measured). */
const minSec = (ms: unknown) => {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "n/a";
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
};
const PARTS = [["setupMs", "setup"], ["modelMs", "model"], ["toolMs", "tools"], ["testsMs", "checks"]] as const;

/**
 * Where the runs' time went (report time.byVersion[..].split and each run's time in testSuccess …perTask[..].runs):
 * per version the mean per run, then every run. Nothing for a report without it (before 2026-12-18).
 */
export function timeSplitText(r: Json, shown: (label: string) => string = (l) => l): string[] {
  const time = obj(obj(r.time)?.byVersion);
  if (!time || !Object.values(time).some((v) => obj(obj(v)?.split))) return [];
  const out = ["", "Time per run (mean): setup · model (waiting for the LLM) · tools (commands the agent ran) · checks"];
  for (const [label, v] of Object.entries(time)) {
    const s = obj(obj(v)?.split);
    if (s) out.push(`  ${shown(label)}: ${minSec(obj(v)?.durationMsPerRun)} = ${PARTS.map(([k, n]) => `${n} ${minSec(s[k])}`).join(" · ")}`);
  }
  for (const [label, v] of Object.entries(obj(obj(r.testSuccess)?.byVersion) ?? {})) {
    for (const t of Array.isArray(obj(v)?.perTask) ? (obj(v)!.perTask as unknown[]) : []) {
      const task = obj(t);
      (Array.isArray(task?.runs) ? task.runs : []).forEach((run: unknown, k: number) => {
        const x = obj(obj(run)?.time);
        if (x) out.push(`  ${shown(label)} · ${String(task?.taskId)} run ${k + 1}: ${minSec(obj(run)?.durationMs)} = ${PARTS.map(([key, n]) => `${n} ${minSec(x[key])}`).join(" · ")}`);
      });
    }
  }
  return out;
}
