// Plain text output: tables, numbers, phases and the text form of a report.
import { gateLines, limitsSet, listedScore, obj, OLD_NUMBER, plural, percentChange, pointsChange, scoreCell, scoreText, shownScore, type Json } from "./score.js";
import type { EstimateStep, Estimate, Eval, EvalPhase, GenerateStep, Progress, EvalSummary } from "./types.js";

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
  prepare: "Prepare", execute: "Execute", verify: "Verify", verdict: "Results",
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
 * The words of today for a message of the cloud: stored ones say "pack" or "task set 5" for the tasks of an eval, and a reason
 * starts with the machine's label `pack: `. The same as Orcanaut Cloud's web shows (its app/web/src/lib/format.ts).
 */
export const taskWords = (stored: string): string => stored
  .replace(/^pack: /, "tasks: ").replace(/^((?:tasks: )?)(?:pack|task set) \d+: /, (_, label: string) => label || "tasks: ")
  .replace(/^(reused|made|waiting for) (?:pack|task set) \d+(?=$| · )/, "$1 tasks").replace(/^(?:pack|task set) \d+ is ready$/, "the tasks are ready")
  .replace(/ of pack \S+ (could not be checked|failed the check)/, " $1").replace(/^(?:Pack|Task set) \d+ was checked/, "The tasks were checked").replace(/^(?:Pack|Task set) \d+ failed its check/, "The tasks failed their check")
  .replace(/changed since (?:pack|task set) \S+ was made/, "changed since the tasks were made").replace("The pack was made", "The tasks were made")
  .replace(/\borcanaut pack (?=[a-z])/g, "orcanaut tasks ").replace(/([Mm])ake the pack again/, "$1ake the tasks again").replace("runs the pack's hidden tests", "runs their rule checks");

/** How long a phase took, once it ended. */
const took = (p: Pick<EvalPhase, "status" | "startedAt" | "finishedAt" | "pausedMs">): string => ((p.status === "done" || p.status === "failed") && p.startedAt && p.finishedAt
  ? seconds(Date.parse(p.finishedAt) - Date.parse(p.startedAt) - (p.pausedMs ?? 0)) : "");

/**
 * One phase as a line: `[1/4] Prepare  reused tasks · cached (done)`, `[2/4] Execute  31/48 (previous 15/24, new
 * 16/24, $1.20)`. In parentheses: the status unless it runs, runs per version, the cost when there is one, the time an
 * ended phase took.
 */
export function phaseLine(p: EvalPhase, i: number, n: number, names?: VersionNames): string {
  const what = p.id === "execute" && typeof p.total === "number" ? `${p.done ?? 0}/${p.total}`
    : p.id === "verify" && typeof p.total === "number" && p.status !== "waiting" ? verification(p)
    // finished: its detail is the word of the old overall result, which is gone
    : p.id === "verdict" && p.status === "done" ? "" : taskWords(p.detail ?? "");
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

const STEP_NAMES: Record<string, string> = { exploreRepository: "Explore Repository", planTasks: "Plan Tasks", writeTask: "Write Task", confirmTasks: "Confirm Tasks" };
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
  const more = w.runs - w.reusedRuns, price = w.usd + (w.readUsd ?? 0);
  if (w.off) return `, the runs without the skill left out${more > 0 ? ` (about ${usd(price)} less)` : ""}`;
  return more > 0 ? ` plus ${more} runs without the skill, about ${usd(price)}, once for these tasks and then reused` : ` plus ${w.runs} runs without the skill reused from earlier evals (not paid again)`;
};

const SKILL_MARK: Record<string, string> = { helps: "SKILL HELPS", anyway: "KEPT ANYWAY", "mostly-broken": "MOSTLY BROKEN" };
/** "without skill 17%, SKILL HELPS": how often the agent kept a rule without the skill, and the mark the API made of it. */
const withoutSkillText = (x: Json): string => {
  const e = obj(x.skillEffect), w = obj(e?.without), rate = obj(x.without)?.rate ?? (Number(w?.runs) > 0 ? Number(w!.kept) / Number(w!.runs) : undefined), mark = SKILL_MARK[String(e?.mark)];
  return typeof rate === "number" ? `without skill ${pct(rate)}${mark ? `, ${mark}` : ""}` : "";
};

/** Where the price of a run comes from. Runs of another model give a guess only. */
const runBasis = (x: NonNullable<Eval["estimate"]>): string => (BASIS[x.basis] ?? x.basis) + (x.otherModel ? `, made with ${hostile(x.otherModel)}, so a guess` : "");
/** The AI Skill Review's price says when it does not come from this skill's own evals. */
const reviewGuess = (x: NonNullable<Eval["estimate"]>): string => (x.reviewBasis === "organization" ? "a guess from other skills' evals" : x.reviewBasis === "default" ? "a guess, no evals yet" : "");
/** What AI reads after the runs, for an eval without steps (a plugin's steps have rows of their own). */
const aiPrice = (x: NonNullable<Eval["estimate"]>): string => (x.steps?.length ? "" : `${x.verifyUsd ? ` plus ${usd(x.verifyUsd)} for Verify` : ""}${x.reviewUsd ? ` plus ${usd(x.reviewUsd)} for the AI Skill Review${reviewGuess(x) ? ` (${reviewGuess(x)})` : ""}` : ""}`);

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
  if (priced?.length) return p && p.tasksPerSkill !== null && p.tasksPerSkill !== undefined ? [`At most ${plural(p.tasksPerSkill, "task")} per skill`] : [];
  if (!p?.steps?.length) return [];
  const cap = p.tasksPerSkill === null ? "every task of each skill" : `at most ${p.tasksPerSkill} ${p.tasksPerSkill === 1 ? "task" : "tasks"} per skill`;
  return [`Steps: ${p.steps.map((s) => `${stepName(s.id)} (${s.tasks} ${s.tasks === 1 ? "task" : "tasks"})`).join(", then ")}; ${cap}`];
}

/** Why a step of a plugin's eval runs, in the web's words. */
function stepWhy(s: EstimateStep): string {
  const files = (xs: string[] | undefined) => (xs ?? []).map((x) => hostile(x)).join(", ");
  if (s.why === "whole") return `the agent chooses the skills${s.changedFiles?.length ? `; tests ${files(s.changedFiles)}, which changed` : ""}`;
  if (s.why === "shared") return s.sharedFiles?.length ? `uses ${files(s.sharedFiles)}, which changed` : "a shared file changed";
  return s.why === "first" ? "no previous version" : s.why;
}

/** What a plugin's eval runs, in order: each step's tasks, its part of the price and why; with Verify and the AI Skill Review they add up to the estimate. */
function stepPriceLines(x: NonNullable<Eval["estimate"]>): string[] {
  if (!x.steps?.length) return [];
  const rows = x.steps.map((s) => [s.id === "whole" ? "whole plugin" : stepName(s.id), plural(s.tasks, "task"), usd(s.usd), stepWhy(s)]);
  if (x.verifyUsd) rows.push(["Verify", "", usd(x.verifyUsd), "AI reads the rules no check can read"]);
  if (x.reviewUsd) rows.push(["AI Skill Review", "", usd(x.reviewUsd), `why the score changed and how the tasks were done${reviewGuess(x) ? `; ${reviewGuess(x)}` : ""}`]);
  if (x.tasksUsd > 0) rows.push(["tasks", "", usd(x.tasksUsd), "made first"]);
  const w = [0, 1, 2].map((i) => Math.max(...rows.map((r) => r[i]!.length)));
  return rows.map((r) => `  ${r[0]!.padEnd(w[0]!)}  ${r[1]!.padStart(w[1]!)}  ${r[2]!.padStart(w[2]!)}  ${r[3]}`);
}

/** Advisory only. Older reports have no reliability field. */
function warnings(value: unknown): string[] {
  const w = obj(value);
  if (!w || typeof w.headline !== "string") return [];
  const out = [`WARNING: ${hostile(w.headline, 500)}`];
  const count = (v: unknown) => {
    const n = obj(v);
    return typeof n?.passed === "number" && typeof n.total === "number" ? `${n.passed}/${n.total}` : "unknown";
  };
  const labels = new Map([["rules", "Kept, tested rules only"], ["infrastructure", "Infrastructure"]]);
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

/** What stands instead of numbers: the agent did not use the skill, or no task tested it. */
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

/** What a step of a plugin's eval measured on the tasks of one skill (ownScores, wholeScores). */
type Metric = { previous?: unknown; new?: unknown; change?: unknown };
type Scores = { tasks?: number; result?: unknown; costPerRun?: Metric; timePerRun?: Metric };
const scoresOf = (x: unknown) => obj(x) as unknown as Scores | undefined;

/**
 * A plugin's skills, as the web's table: the Rules score of each alone and in the whole plugin with its change. The two are never
 * added together. The changed skills first, then the largest drop. Nothing without a score.
 */
function skillResultLines(report: unknown, evalId: string, names?: VersionNames): string[] {
  const r = obj(report) ?? {}, p = obj(r.plugin);
  const skills = (Array.isArray(p?.skills) ? p.skills : []).map((x) => obj(x) ?? {});
  const of = (s: Json) => { const own = scoresOf(s.ownScores), all = scoresOf(s.wholeScores); return { own: shownScore(own?.result), all: shownScore(all?.result), tasks: all?.tasks ?? obj(s.inWhole)?.tasks }; };
  if (!skills.some((s) => of(s).own || of(s).all || skillState(obj(s.result)?.kind))) return [];
  const drop = (s: Json) => { const x = of(s).own ?? of(s).all; return (x?.proven === "worse" ? -1000 : 0) + (x?.points ?? 0); };
  skills.sort((a, b) => Number(!!b.changed) - Number(!!a.changed) || drop(a) - drop(b));
  const rows = skills.map((s) => {
    const { own, all, tasks } = of(s), state = skillState(obj(s.result)?.kind);
    return [hostile(s.skill), state || (s.changed ? "changed" : "unchanged"), s.ownScores ? scoreCell(own) : "-", scoreCell(all), typeof tasks === "number" ? String(tasks) : "-"];
  });
  const runs = usedRunsLines(r, skills, shownOf(r, names));
  return ["Rules score of each skill:",
    ...table(["SKILL", "", "ALONE", "IN PLUGIN", "TASKS"], rows).split("\n").map((l) => `  ${l}`.trimEnd()),
    ...notUsedWhy(skills),
    ...runs,
    `One skill: orcanaut report --eval ${evalId} --skill ${hostile(skills[0]!.skill)}`];
}

/** " (until 2027-01-28)": the last day it can be resumed; nothing when the API does not say. */
export const untilDay = (x: { resumeUntil?: string | null }) => (x.resumeUntil ? ` (until ${x.resumeUntil.slice(0, 10)})` : "");
export const resumeOver = (x: { resumeUntil?: string | null }) => !!x.resumeUntil && Date.parse(x.resumeUntil) < Date.now();

/** The Rules score, its change and the Gate of an eval, from `eval.result`. */
function listedResult(e: Eval): string[] {
  const s = listedScore(e.result), of = `(${e.skill} ${versionLabel(e)} on ${e.project})`;
  return [`Rules score: ${s ? scoreText(s) : NO_RULE_TESTED} ${of}`, ...(s?.older ? [`  ${OLD_NUMBER}`] : []), ...gateLines(e.result!.limits)];
}
const NO_RULE_TESTED = "No rule tested";

/** How an eval stands, for the list: one that ended without a result could not be measured. */
export const statusWord = (e: Eval) => (e.status === "error" || (e.status === "done" && e.result === null) ? "could not measure" : e.status);

/** The lines `eval --wait` prints for a finished eval; a plugin's with its report have a table of its skills. */
export function evalResult(e: Eval, report?: unknown): string[] {
  const out: string[] = [];
  if (e.status === "cancelled") e = { ...e, summary: null };
  out.push(...warnings(e.summary?.reliability));
  const sec = obj(obj(e.summary)?.security);
  if (typeof sec?.open === "number" && sec.open > 0) out.push(`Security: ${plural(sec.open, "new serious finding")}${e.webUrl ? `: ${e.webUrl}/security` : ""}`);
  else if (typeof sec?.newSerious === "number" && sec.newSerious > 0) out.push(`Security: ${plural(sec.newSerious, "new serious finding")}, accepted by an admin`);
  if (e.status === "done" && e.result) {
    out.push(...listedResult(e));
    const skills = skillResultLines(report, e.id);
    out.push(...skills);
    const states = (Array.isArray(e.summary?.skills?.results) ? e.summary.skills.results : []).filter((x) => skillState(x.kind));
    if (!skills.length && states.length) out.push(`Skills: ${states.map((x) => `${hostile(x.skill)} ${skillState(x.kind).toLowerCase()}`).join(", ")}`);
    out.push(...skillStartLines(e));
  } else if (e.status === "paused" && e.reverify) {
    // stopped at its maximum cost: never continued, so nothing about resuming or cancelling it
    out.push("The re-verification stopped at its maximum cost.");
    for (const r of e.stopped?.reasons ?? []) out.push(`  - ${taskWords(r)}`);
    out.push(`Original eval: orcanaut report --eval ${e.reverify.sourceEvalId}`);
  } else if (e.status === "paused" || (e.status === "error" && e.blockedByTaskSet)) {
    const block = e.blockedByTaskSet;
    if (block) {
      const org = e.webUrl?.split("/evals/")[0];
      if (org) out.push(block.evalId ? `${org}/evals/${block.evalId}` : `${org}/${e.plugin || e.kind === "plugin" ? "plugins" : "skills"}/${e.skill}/tasks#task-set-${block.taskSetId}`);
      const next = block.evalId ? `eval resume ${block.evalId}` : `tasks resume ${block.taskSetId}`;
      out.push(`Waiting for a generation run that is paused (${block.taskSetId}). First run orcanaut ${next}, then check orcanaut status --eval ${e.id}.`);
    } else if (e.resume) {
      // paused in the AI Skill Review: every run and reading is there, so it has its result
      if (e.result) out.push("The eval paused in the AI Skill Review. The Rules score is complete.", ...listedResult(e));
      else out.push("The eval paused. It has no Rules score until it is resumed.");
      for (const r of e.stopped?.reasons ?? []) out.push(`  - ${taskWords(r)}`);
      out.push(`Continue it${untilDay(e)}: orcanaut eval resume ${e.id} [--budget <usd>]`);
    } else out.push(resumeOver(e) ? `The eval paused. It could be resumed until ${e.resumeUntil!.slice(0, 10)}. Start a new eval.` : "The eval paused. Continue is unavailable.");
    if (e.status === "paused") out.push(`To stop permanently: orcanaut eval cancel ${e.id}. This also stops the tasks it was still making. Money already spent stays spent.`);
  } else {
    out.push(`The eval ${e.status === "cancelled" ? "was canceled" : e.status === "done" ? "could not measure" : `ended with status ${e.status}`}${e.stopped?.reasons.length ? `: ${e.stopped.reasons.map(taskWords).join("; ")}` : ""}`);
    if (e.status === "cancelled" && e.partialReport) out.push(`Partial report: orcanaut report --eval ${e.id}`);
    if (typeof e.stopped?.next?.text === "string") out.push(`Next: ${taskWords(e.stopped.next.text)}`);
    if (providerRefused(e)) out.push("The model provider refused the agent's calls on Orcanaut's side; nothing on your side needs to change, and this says nothing about the skill.");
    else if (e.status === "error" && e.resume) out.push(`An infrastructure error says nothing about the skill. Continue the eval${untilDay(e)} (runs only the missing runs): orcanaut eval resume ${e.id} [--budget <usd>]`);
  }
  out.push(...summaryLines(e.summary));
  if (e.webUrl) out.push(`Report: ${e.webUrl}`);
  return out;
}

/** The model provider refused the agent's calls on Orcanaut's side (its quota or billing): Continue would meet it again. */
const providerRefused = (e: Eval) => e.status === "error" && !!e.stopped?.reasons[0]?.startsWith("infra: the model provider refused");

function summaryLines(s: EvalSummary | null | undefined): string[] {
  if (!s) return [];
  const out: string[] = [];
  if (typeof s.tasks === "number") out.push(`Tasks: ${s.tasks}${typeof s.runs === "number" ? `, runs: ${s.runs}` : ""}`);
  return out;
}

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
 * The text form of an `orcanaut.report/v1` report: the Rules score with its change, the Gate, cost and time,
 * the rules and the AI Skill Review. The whole report is `--json`; the full sections are on the web.
 */
/** The web app's words at a run that reached its time limit, and at one whose environment failed. */
const TIMED_OUT = "Timed out: a run has a time limit, and one that reaches it gives no result for its rules";
const INFRA_ERROR = "Infrastructure error: the environment failed, so the run gives no result for its rules";
/** Why AI did not read a rule, for its author. */
const TOO_LONG = "Not read: the rule has over 2,000 characters. Shorten its text";
const NOT_READABLE = "Not read: this version has no words of this rule that AI can read";
const RULE_MARK: Record<string, string> = { new: " [new]", changed: " [changed]", removed: " [removed]", unknown: " [not known]" };
/** Why a rule has no result, in the web's words, the most useful to act on first. */
const NOT_TESTED_GROUPS = [["no-task", "No task"], ["no-clear-result", "No clear result"], ["not-come-up", "Did not come up in any run"], ["told", "Told in every task"], ["not-run", "Not run"], ["not-applicable", "Did not apply in any run"], ["cannot-check", "Cannot be checked"]] as const;
/** A rule is compared from this many tasks with a clear result in both versions (SCORE_TASKS of the engine). */
const SCORE_TASKS = 3;

/** Why a rule with a result was not compared. `tasks`: how many test it. */
function notComparedText(x: Json, now: string, prev: string, tasks: number): string {
  const n = typeof x.clearTasks === "number" ? x.clearTasks : undefined;
  switch (x.notCompared) {
    case "not-in-previous": return `new in ${now}`;
    case "not-in-new": return `not in ${now}`;
    case "no-result-previous": return `no clear result in ${prev}`;
    case "no-result-new": return `no clear result in ${now}`;
    case "few-tasks": return n === undefined ? `tested by too few tasks, needs ${SCORE_TASKS}` : n >= tasks ? `tested by ${plural(n, "task")}, needs ${SCORE_TASKS}` : `clear in both versions on ${plural(n, "task")}, needs ${SCORE_TASKS}`;
    default: return "";
  }
}

/** A rule no check can see, in plain words; reports written before 23 Dec 2026 may hold the raw value. */
const notTestableText = (s: string) => s === "testable: trajectory" ? "it shows only in the agent's steps, not in the code it leaves" : s === "testable: no" ? "a test of the code cannot see it" : s;

function reportLabels(r: Json): string[] {
  const versions = obj(r.versions);
  return [obj(versions?.baseline)?.label, obj(versions?.candidate)?.label].filter((x): x is string => typeof x === "string");
}

/**
 * The rules of a report or of one step of a plugin's eval, as the web lists them: the ones with a result first, the largest change on
 * top, with the runs that kept each in both versions; then the ones not tested, by why. `score`: the step's `result`, absent in an old
 * report, which has only each rule's rate. A first version has one column: the agent without the skill is no version.
 */
export function ruleTestsText(r: Record<string, unknown>, title?: string, shown: (label: string) => string = (l) => l, score: unknown = r.result): string[] {
  const t = obj(r.ruleTests);
  if (!t) return [];
  const rows = Array.isArray(t.rows) ? t.rows.map((x) => obj(x) ?? {}) : [];
  if (!rows.length) return typeof t.noLinks === "string" ? ["", `Rules: ${t.noLinks}`] : [];
  const baseline = obj(obj(r.versions)?.baseline), first = baseline?.role === "without", all = reportLabels(r);
  const candLabel = String(obj(obj(r.versions)?.candidate)?.label ?? ""), prevLabel = first || !baseline ? undefined : String(baseline.label);
  const labels = prevLabel === undefined ? [candLabel] : [prevLabel, candLabel], now = shown(candLabel), prev = prevLabel === undefined ? "" : shown(prevLabel);
  const out = ["", title ?? "Rules (how many runs kept each, the largest change first)"];
  const adherence = obj(r.checkRulesAdherence), read = adherence?.rows, aiRows = Array.isArray(read) ? read.map((x) => obj(x)) : [];
  const s = obj(score), results = (Array.isArray(s?.results) ? s.results : []).map((x) => obj(x) ?? {});
  // each result with its row; an id can stand twice, as a rule of the new version and one that is gone
  const found = new Map<Json, Json>();
  for (const x of results) {
    const same = rows.filter((y) => y.id === x.id && y.skill === x.skill && !found.has(y));
    const row = same.find((y) => (y.change === "removed") === (x.notCompared === "not-in-new")) ?? same[0];
    if (row) found.set(row, x);
  }
  const ran = (x: Json) => labels.some((l) => Number(obj(obj(x.byVersion)?.[l])?.runs) > 0);
  const listed = results.length ? [...found.keys()] : rows.filter((x) => x.change !== "removed" && ran(x));
  // a plugin's rules by skill (rule ids belong to their skill), in the order of the changes
  const grouped = !!r.plugin && rows.some((x) => typeof x.skill === "string");
  const inOrder = (xs: Json[]) => (grouped ? [...xs].sort((a, b) => String(a.skill ?? "").localeCompare(String(b.skill ?? ""))) : xs);
  let group: unknown;
  const print = (x: Json, facts: string[]) => {
    if (grouped && x.skill !== group) out.push(`  ${String(x.skill ?? "the plugin")}:`);
    group = x.skill;
    // a version without its own rule list: not known whether a rule is new, changed or the same; an older report says "same" without text
    const taskText = x.textSource === "task";
    const change = taskText || (t.version === undefined && x.change === "same" && typeof x.text !== "string") ? "unknown" : String(x.change);
    const source = taskText ? " (from task.yaml)" : typeof x.textFrom === "number" ? ` (from v${x.textFrom}'s rule list)` : "";
    const text = typeof x.text === "string" ? `${x.text}${source}` : "(no text in the rule list)";
    out.push(`  ${String(x.id)}${!taskText && typeof x.from === "string" ? ` (was ${x.from})` : ""}${RULE_MARK[change] ?? ""} ${text}`);
    if (facts.length) out.push(`      ${facts.join(" · ")}`);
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
  };
  const compact = (xs: (string | false | null | undefined)[]) => xs.filter((x): x is string => !!x);
  for (const x of inOrder(listed)) {
    const y = found.get(x), counted = obj(y?.compared) ?? y, by = obj(x.byVersion), tasks = Array.isArray(x.tasks) ? new Set(x.tasks).size : 0;
    const side = (l: string) => {
      const v = obj(y ? counted?.[l === candLabel ? "new" : "previous"] : by?.[l]), runs = Number(v?.runs), kept = Number(y ? v?.kept : v?.followed);
      return `${labels.length > 1 ? `${shown(l)} ` : ""}${runs > 0 ? `${Number.isFinite(kept) ? `${kept} of ` : ""}${plural(runs, "run")}` : "-"}`;
    };
    const points = obj(y?.compared)?.points;
    print(x, compact([...labels.map(side), typeof points === "number" ? (points ? pointsChange(Number(points.toFixed(1))) : "") : y && prevLabel !== undefined && notComparedText(y, now, prev, tasks),
      withoutSkillText(x),
      ...all.flatMap((l) => { const n = Number(obj(by?.[l])?.timedOut); return n > 0 ? [`${all.length > 1 ? `${shown(l)}: ` : ""}${plural(n, "run")} timed out`] : []; }),
      x.checkedBy === "steps" && "checked by the agent's steps", Array.isArray(x.aiTasks) && x.aiTasks.length > 0 && "by AI"]));
  }
  // the rules without a result: they do not change the score
  const same = (n: Json) => rows.find((x) => x.id === n.id && x.skill === n.skill && x.change !== "removed");
  const untested: [Json, string, boolean][] = s ? (Array.isArray(s.notTested) ? s.notTested : []).flatMap((n) => { const y = obj(n), x = y && same(y); return x ? [[x, String(y.why), y.before === true]] : []; })
    : t.version === undefined ? [] : rows.filter((x) => x.change !== "removed" && x.change !== "unknown" && !(Number(obj(obj(x.byVersion)?.[candLabel])?.runs) > 0)).map((x) => [x, x.notTestable ? "cannot-check" : Array.isArray(x.tasks) && x.tasks.length ? "not-run" : "no-task", false]);
  if (untested.length) out.push(`  Not tested (${plural(untested.length, "rule")}, without a result in ${now}; they do not change the score):`);
  for (const [why, name] of NOT_TESTED_GROUPS) {
    const of = inOrder(untested.filter(([, w]) => w === why).map(([x]) => x)), before = new Set(untested.filter(([, , b]) => b).map(([x]) => x));
    if (of.length) { out.push(`  ${name}:`); group = undefined; }
    for (const x of of) print(x, compact([before.has(x) && prev && `tested in ${prev}`, typeof x.notTestable === "string" && notTestableText(x.notTestable)]));
  }
  return out;
}

/** A report's numbers are not all there: it paused before the AI Skill Review. One that paused in the AI Skill Review has its score. */
const unmeasured = (r: Json) => !!obj(r.paused) && obj(r.paused)!.phase !== "verdict";

/** "Cost per run: $0.10 → $0.12, +20%"; the change is the one the Gate compared, else the paired one, else that of the two means. Nothing without a number. */
function effortLine(name: string, f: (x: number) => string, m: Metric | undefined, mark?: unknown): string[] {
  const a = m?.previous, b = m?.new, e = obj(m?.change), said = (x: unknown) => (typeof x === "number" ? f(x) : "n/a"), given = obj(mark)?.change;
  if (typeof a !== "number" && typeof b !== "number") return [];
  // an interval this wide says nothing about the ratio
  const paired = typeof e?.value === "number" && Number(e.ciLow) > -99 && Number(e.ciHigh) < 1000 ? Math.round(e.value) : undefined;
  const change = typeof given === "number" ? given : paired ?? (typeof a === "number" && a && typeof b === "number" ? Math.round(100 * (b / a - 1)) : undefined);
  return [`${name}: ${a === undefined ? "" : `${said(a)} → `}${said(b)}${a !== undefined && change !== undefined ? `, ${percentChange(change)}` : ""}`];
}

/** The Rules score of a report or a step, or why there is none; an old report has only a number. */
function scoreLines(result: unknown, older: unknown, table: unknown): string[] {
  const s = shownScore(result), n = obj(older);
  if (s) return [`Rules score: ${scoreText(s)}`];
  if (typeof n?.new === "number") return [`Rules score: ${typeof n.previous === "number" ? `${pct(n.previous)} → ` : ""}${pct(n.new)}`, `  ${OLD_NUMBER}`];
  return [`Rules score: ${obj(table)?.version === undefined ? "Rules not read" : NO_RULE_TESTED}`];
}

/** The numbers of the eval, as the card on the web: the Rules score with its change, the Gate, then cost, time and steps per run. */
function measuredText(r: Json): string[] {
  const c = obj(r.conclusion), why = typeof c?.why === "string" ? ` ${c.why}` : "";
  if (c?.kind === "invalid") {
    const reasons = obj(r.stopped)?.reasons;
    return [`No reliable result.${why}`, ...(Array.isArray(reasons) ? reasons.map((x) => `  - ${taskWords(String(x))}`) : [])];
  }
  const out: string[] = [];
  if (c?.kind === "not-finished") out.push(`${unmeasured(r) ? "Partial result." : "The AI Skill Review is not finished."}${why}`);
  const v = obj(r.versions), cand = String(obj(v?.candidate)?.label ?? ""), base = obj(v?.baseline), first = base?.role === "without", prev = base && !first ? String(base.label) : undefined;
  if (!unmeasured(r)) {
    const n = obj(c?.rules), s = obj(r.result);
    out.push(...scoreLines(s, n && (Number(n.checked) > 0 || n.unknown) ? n : undefined, r.ruleTests));
    if (first && shownScore({ new: s?.without })) out.push(`  Without the skill: ${shownScore({ new: s?.without })!.now}%, for information: a first version has nothing to compare with`);
    const set = r.cancelled === true ? undefined : limitsSet(r);
    out.push(...gateLines(r.limits, obj(r.limits) && !set ? undefined : set));
  }
  const marks = obj(r.limits), cost = obj(r.cost), time = obj(r.time);
  const metric = (by: unknown, key: string, change: unknown): Metric => ({ ...(prev === undefined ? {} : { previous: obj(obj(by)?.[prev])?.[key] ?? null }), new: obj(obj(by)?.[cand])?.[key], change });
  out.push(...effortLine("Cost per run", usd, metric(cost?.byVersion, "usdPerRun", obj(cost?.effect)?.perRunPct), marks?.costPerRun),
    ...effortLine("Time per run", minutes, metric(time?.byVersion, "durationMsPerRun", obj(time?.effect)?.durationPct), marks?.timePerRun),
    ...effortLine("Steps per run", (x) => x.toFixed(1), metric(time?.byVersion, "stepsPerRun", obj(time?.effect)?.stepsPct)));
  // how the agent did without the skill: beside the versions, compared with nothing
  const plain = obj(r.withoutSkill), alone = obj(plain?.rules)?.rate, from = obj(plain?.reused);
  if (plain && plain.runs) out.push(`Without the skill: ${typeof alone === "number" ? `${pct(alone)} of the tested rules kept` : "no rule checked"} · ${plural(Number(plain.runs), "run")}${from ? `, ${String(from.runs)} reused from earlier evals` : ""} · for information`);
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

/** A report's arm label (its skill's name, "previous") as the web names the version; unchanged without names. The runs without the skill are labelled by their agent ("claude"). */
function shownOf(r: Json, names?: Partial<VersionNames>): (label: string) => string {
  const c = obj(obj(r.versions)?.candidate)?.label, p = obj(obj(r.versions)?.baseline)?.label;
  const others = obj(r.versions)?.others, plain = (Array.isArray(others) ? others : []).map(obj).find((x) => x?.role === "without")?.label ?? obj(r.withoutSkill)?.label;
  return (l) => (l === c && names?.cand ? names.cand : l === p && names?.prev ? names.prev : l === plain && l !== c ? "Without the skill" : l);
}

export function reportText(report: unknown, at: { evalId?: string; version?: string; webUrl?: string; names?: VersionNames } = {}): string[] {
  const r = obj(report) ?? {};
  const table = skillResultLines(r, at.evalId ?? "<id>", at.names);
  const out: string[] = [...warnings(r.reliability), ...securityText(r, at)];
  if (r.cancelled === true) out.push("Eval cancelled: a partial report.");
  const notUsed = notUsedText(r);
  if (notUsed) out.push(`Not used: ${notUsed}`);
  out.push(...measuredText(r), ...table);
  const versions = obj(r.versions);
  const shown = shownOf(r, at.names);
  if (at.names) out.push(`Compared: ${at.names.prev} → ${at.names.cand}`);
  else if (typeof versions?.compared === "string") out.push(`Compared: ${versions.compared}`);
  out.push(...reusedText(r, at.webUrl));
  out.push(...reportSkillStartText(r));
  // in the order of the eval's page: why the score changed, the rules, then how the tasks were done
  const reviewed = !obj(r.reverify);
  if (reviewed) out.push(...(obj(r.aiSkillReview) ? aiSkillReviewText(r, at.names) : aiReviewText(r, at.names)));
  out.push(...ruleTestsText(r, undefined, shown));
  if (reviewed) out.push(...taskQualityText(r, at.names));
  out.push(...pluginReportText(r, shown));
  out.push(...timeSplitText(r, shown));
  if (!reviewed) out.push("Reverification used archived runs. No new AI Skill Review was performed.");
  return out;
}

/**
 * When no run of the new version whose trajectory shows its skills used any skill under test (skillUsage), the eval says nothing
 * about them. The same rule as skillUseIn in the cloud engine.
 */
function notUsedText(r: Json): string | undefined {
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

/** A plugin eval's report: how each step's runs reached the skills, and what the plugin did in them. */
function pluginReportText(r: Record<string, unknown>, shown: (label: string) => string = (l) => l): string[] {
  const p = obj(r.plugin);
  if (!p) return [];
  const out = ["", `Plugin ${String(p.name ?? "")}`.trim()];
  for (const s of Array.isArray(p.steps) ? p.steps : []) {
    const st = obj(s) ?? {};
    const start = obj(st.skillStart);
    const how = start ? (start.mode === "explicit" ? ` (told to use ${String(start.skill)}${typeof start.notLoaded === "number" && start.notLoaded > 0 ? `; did not load in ${start.notLoaded} of ${String(start.runs)} runs` : ""})` : " (the agent chose the skills)") : "";
    out.push(`  ${stepName(String(st.id))}${how}`);
  }
  out.push(...pluginRunsText(r, shown));
  return out;
}

const minutes = (ms: number) => { const t = Math.round(ms / 1000); return t >= 60 ? `${Math.floor(t / 60)}m ${String(t % 60).padStart(2, "0")}s` : `${t}s`; };

/** One skill of a plugin's eval (orcanaut report --skill): its own step first, then the whole plugin on its tasks, never combined; its rules and runs. */
export function pluginSkillText(report: unknown, name: string, names: { cand?: string; prev?: string } = {}): string[] | null {
  const r = obj(report) ?? {};
  const p = obj(r.plugin);
  const sk = (Array.isArray(p?.skills) ? p!.skills : []).map((x) => obj(x) ?? {}).find((x) => x.skill === name || x.name === name);
  if (!p || !sk) return null;
  const skill = String(sk.skill), own = scoresOf(sk.ownScores), whole = scoresOf(sk.wholeScores);
  const out = [...warnings(r.reliability), `Skill ${skill} of plugin ${String(p.name)} (${sk.changed ? "changed" : "unchanged: no own step"})`];
  // every other skill the agent used, where the table names only the most frequent
  const result = obj(sk.result), why = result?.whyAll ?? result?.why;
  if (result?.kind === "not-used") out.push(`Not used.${typeof why === "string" ? ` ${hostile(why, 2000)}` : ""}`);
  if (!own && !whole) return [...out, "This eval is from before per-skill scores (23 Dec 2026): it has no numbers per skill."];
  const shown = shownOf(r, names), runs = whole ? usedRunsOf(r, sk, shown) : [];
  const addStep = (title: string, s: Scores, table: unknown) => out.push("", `${title}: ${plural(s.tasks ?? 0, "task")}`,
    ...[...scoreLines(s.result, obj(s)?.rules, table), ...effortLine("Cost per run", usd, s.costPerRun), ...effortLine("Time per run", minutes, s.timePerRun)].map((l) => `  ${l}`));
  if (own) addStep(`Own step (told to use ${String(sk.name)})`, own, sk.ownRules);
  if (whole) addStep("In the whole plugin (the agent chose)", whole, r.ruleTests);
  if (runs.length) out.push(...([[USED_OWN, "own"], [USED_OTHER, "other"]] as const).map(([name, on]) => `  ${name.toLowerCase()}: ${runs.map((x) => `${x.version} ${x[on]}`).join(" → ")}`));
  const rules = (t: unknown, title: string, checkRulesAdherence: unknown, score: unknown) => {
    const rows = (Array.isArray(obj(t)?.rows) ? (obj(t)!.rows as unknown[]) : []).map((x) => obj(x) ?? {}).filter((x) => x.skill === skill);
    return rows.length ? ruleTestsText({ versions: r.versions, checkRulesAdherence, ruleTests: { version: obj(t)?.version, rows } }, title, shown, score) : [];
  };
  out.push(...rules(sk.ownRules, `Rules of ${skill} · own step`, sk.ownCheckRulesAdherence, own?.result), ...rules(r.ruleTests, `Rules of ${skill} · in the whole plugin`, r.checkRulesAdherence, whole?.result));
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

/** Task implementation quality in the web's order and words. */
const QUALITY: Record<string, string> = { correctness: "Does what the task asks", risk: "Safe change", scope: "No unrelated changes" };

/** How a change of the skill's text touches a rule, in the web's words. */
const touches = (x: Json): string => x.relation === "against" ? "Goes against the rule" : x.relation === "adds" ? (x.status === "changed" ? "Changes the rule" : "Adds the rule")
  : x.status === "gone" ? "Removes the rule" : "No longer explains the rule";

/**
 * AI Skill Review as the card on the web: what the change did to the rules and the changes of the skill's text that say why.
 */
export function aiSkillReviewText(report: unknown, names?: VersionNames): string[] {
  const r = obj(report) ?? {}, x = obj(r.aiSkillReview), heading = obj(x?.heading), versions = obj(r.versions);
  if (!x || !heading) return [];
  const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map((y) => obj(y) ?? {}) : []), n = (v: unknown) => (typeof v === "number" ? v : 0);
  const prev = names?.prev ?? hostile(obj(versions?.baseline)?.label), cand = names?.cand ?? hostile(obj(versions?.candidate)?.label);
  const out = ["", "AI Skill Review", `  ${hostile(heading.text, 300)}`], changes = list(x.changes), moved = n(heading.broke) + n(heading.helped);
  const gap = !Array.isArray(x.changes) ? hostile(x.changesMissing, 300)
    : x.unexplained ? (changes.length ? "No change of the skill's text touches the other rules." : `No change of the skill's text touches ${moved === 1 ? "that rule" : "those rules"}.`)
    : changes.length ? "" : "No change of the skill's text touches a rule.";
  if (changes.length || gap) out.push(`  ${moved ? "Why the score changed" : "What changed in the skill"}`);
  for (const c of changes) {
    out.push(`    ${c.in === "new" ? "Added" : "Removed"} in ${cand}${typeof c.path === "string" ? ` (${hostile(c.path)})` : ""}: "${hostile(c.line, 300).trim()}"`);
    for (const y of list(c.rules)) {
      const was = obj(y.previous), now = obj(y.new);
      out.push(`      ${touches(y)}: ${typeof y.skill === "string" ? `${hostile(y.skill)}/` : ""}${hostile(y.text, 300)}`);
      if (y.status === "new" && was && now) out.push(`      Kept in ${n(was.kept)} of ${n(was.runs)} runs of ${prev}, ${n(now.kept)} of ${n(now.runs)} of ${cand}`);
    }
  }
  if (gap) out.push(`    ${gap}`);
  return out;
}

/**
 * Task implementation quality as the section on the web: per criterion in how many pairs of runs each version was better. No version is
 * preferred as a whole. Nothing when the project has it off. The notes to each pair are on the web and in `--json`.
 */
export function taskQualityText(report: unknown, names?: VersionNames): string[] {
  const r = obj(report) ?? {}, x = obj(r.aiSkillReview), versions = obj(r.versions), out: string[] = [];
  const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map((y) => obj(y) ?? {}) : []), n = (v: unknown) => (typeof v === "number" ? v : 0);
  const prev = names?.prev ?? hostile(obj(versions?.baseline)?.label), cand = names?.cand ?? hostile(obj(versions?.candidate)?.label);
  const q = obj(x?.quality), skipped = obj(x?.qualitySkipped);
  if (q) {
    out.push("", `Task implementation quality in ${plural(Array.isArray(q.pairs) ? q.pairs.length : 0, "pair")} of runs`);
    for (const c of list(q.criteria)) {
      const label = QUALITY[String(c.criterion)];
      const differs = n(c.previous) + n(c.new) + n(c.cannotTell) > 0;
      if (label) out.push(`  ${label}: ${differs ? `${prev} better in ${n(c.previous)} · ${cand} better in ${n(c.new)} · no difference in ${n(c.same)}${n(c.cannotTell) ? ` · cannot tell in ${n(c.cannotTell)}` : ""}` : "no difference"}`);
    }
    for (const f of Array.isArray(q.facts) ? q.facts.map((y) => hostile(y, 300)).filter(Boolean) : []) out.push(`  ${f}`);
  } else if (skipped && skipped.reason !== "off") out.push("", "Task implementation quality", `  ${hostile(skipped.message, 300)}`);
  return out;
}

/** The criteria of the AI Skill Review in evals from before 30 Dec 2026, in the order and words of the web; a report from before a criterion has none of it. */
const REVIEW_CRITERIA: Record<string, string> = {
  followsSkill: "Follows the skill", correctness: "Correctness", scope: "No unrelated changes",
  conventions: "Follows the project's conventions", readability: "Simplicity", risk: "Safety of the change",
};

/**
 * The AI Skill Review of an eval from before 30 Dec 2026 in a few lines: the preference for the new version, the tally, the same by criterion and the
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
  const head = ["", "AI Skill Review (blind comparison, advisory)"];
  if (!p) {
    const why = obj(r.aiReviewSkipped)?.message;
    // a report stored before 28 Dec 2026 has the old spelling
    if (typeof why === "string") return [...head, `  ${why.replace(/\bAI [Rr]eview\b/g, "AI Skill Review")}`];
    // a first version has nothing to compare with
    return base && base.role !== "without" ? [...head, "  This eval has no AI Skill Review."] : [];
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
