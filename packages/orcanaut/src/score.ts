// The Rules score, its change and the Gate as text, the same in report, status, eval --wait and push. Every number and mark is the
// API's; nothing is rated here. Only `result` is read, never a report's older count, so the CLI says what the web says.
import type { EvalResult } from "./types.js";

export type Json = Record<string, unknown>;
export const obj = (x: unknown): Json | undefined => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : undefined);
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** At least `digits` decimals, or as many as the number was given with. */
function signed(x: number, digits: number, unit: string): string {
  const own = (String(Number(x.toFixed(9))).split(".")[1] ?? "").length, text = Math.abs(x).toFixed(Math.max(digits, own));
  return `${Number(text) === 0 ? "" : x > 0 ? "+" : "−"}${text}${unit}`;
}
/** "+8.0 points", "−10.04 points" */
export const pointsChange = (x: number) => signed(x, 1, " points");
/** "+25%", "−10.04%", "0%" */
export const percentChange = (x: number) => signed(x, 0, "%");

/** The rules that are new or changed in the new version: the average of those with a result (null: none has one), how many they are, and from a report those, the worst first, with their hostile text. */
export interface NewAndChanged { kept: number | null; tested: number; rules?: { text: string; kept: number; runs: number }[] }

/** A Rules score as it is shown: whole percents, and the change in points with one decimal. */
interface Shown { previous: number | null; now: number; points?: number; proven?: "better" | "worse" | null; newAndChanged?: NewAndChanged; /** an older eval stored only this number */ older?: boolean }

const list = (x: unknown): Json[] => (Array.isArray(x) ? x.map((y) => obj(y) ?? {}) : []);
/** The new and changed rules of a report, their average as Orcanaut Cloud counted it. Undefined without any and for a first version. */
function newAndChangedOf(s: Json | undefined, table: unknown): NewAndChanged | undefined {
  if (s?.newAndChanged === undefined) return undefined;
  const all = obj(s.newAndChanged), kept = obj(all?.percent)?.kept, rows = list(obj(table)?.rows);
  if (!num(kept)) return { kept: null, tested: 0 };
  const rules = list(s.results).flatMap((x) => {
    const n = obj(x.new), text = rows.find((y) => y.id === x.id && y.skill === x.skill && y.change !== "removed")?.text;
    return (x.change === "new" || x.change === "changed") && num(n?.kept) && num(n.runs) && n.runs > 0 ? [{ text: typeof text === "string" ? text : "", kept: n.kept, runs: n.runs }] : [];
  }).sort((a, b) => a.kept / a.runs - b.kept / b.runs);
  return { kept, tested: num(all?.tested) ? all.tested : rules.length, rules };
}

/** How many rules the new version changed and removed, tested or not, counted from the rule table as the web counts them: "Changed rules: 2, removed rules: 2", only the kinds that exist. */
export function ruleChangesLine(table: unknown): string | undefined {
  const rows = list(obj(table)?.rows);
  // a row whose words are the task's or an earlier version's is no changed rule of this one
  const changed = rows.filter((x) => x.change === "changed" && x.textSource !== "task" && x.textFrom === undefined).length, removed = rows.filter((x) => x.change === "removed").length;
  const text = [changed && `changed rules: ${changed}`, removed && `removed rules: ${removed}`].filter(Boolean).join(", ");
  return text ? text[0]!.toUpperCase() + text.slice(1) : undefined;
}

/** The score of a report or of one skill's step (`result`, with its rule table); undefined without one. */
export function shownScore(x: unknown, table?: unknown): Shown | undefined {
  const s = obj(x), now = obj(obj(s?.new)?.percent)?.kept, before = obj(obj(s?.previous)?.percent)?.kept, c = obj(s?.change);
  if (!num(now)) return undefined;
  const touched = newAndChangedOf(s, table);
  return { previous: num(before) ? before : null, now, ...(touched ? { newAndChanged: touched } : {}), ...(num(c?.points) ? { points: Number(c.points.toFixed(1)) || 0, proven: provenOf(c.proven) } : {}) };
}
const provenOf = (x: unknown) => (x === "better" || x === "worse" ? x : null);

/** The score of an eval in a list (`eval.result`); undefined when no rule was tested. */
export const listedScore = (r: EvalResult | null | undefined): Shown | undefined => (r?.score
  ? { previous: r.score.previous, now: r.score.new, ...(num(r.changePoints) ? { points: r.changePoints, proven: provenOf(r.proven) } : {}), ...(r.newAndChanged ? { newAndChanged: { kept: r.newAndChanged.kept, tested: r.newAndChanged.tested } } : {}), ...(r.older ? { older: true } : {}) } : undefined);

/** "−39.2 points, proven worse", "+8.0 points, not proven", "0.0 points"; "" without a change. */
const changeText = (s: Pick<Shown, "points" | "proven">) => (s.points === undefined ? ""
  : `${pointsChange(s.points)}${s.proven ? `, proven ${s.proven}` : s.points ? ", not proven" : ""}`);
/** "99% → 60%, −39.2 points, proven worse" */
export const scoreText = (s: Shown) => [`${s.previous === null ? "" : `${s.previous}% → `}${s.now}%`, changeText(s)].filter(Boolean).join(", ");
/** The score in a table: the new version's with its change, "60% (−39.2 points, proven worse)". */
export const scoreCell = (s: Shown | undefined) => (s ? `${s.now}%${s.points === undefined ? "" : ` (${changeText(s)})`}` : "-");
export const OLD_NUMBER = "This old eval stored only this number. Do not compare it with a newer score.";

/** The averages of a group of rules or of one topic: "v1 86% · v2 41% · −45.0 points, proven worse"; a group has only its points, a topic says whether its change is proven. "" when nothing of it was tested. */
export function averagesText(x: Json, labels: { previous: string | undefined; now: string }): string {
  const kept = (v: unknown) => obj(obj(v)?.percent)?.kept, before = kept(x.previous), now = kept(x.new), c = obj(x.change);
  return [num(before) && labels.previous !== undefined ? `${labels.previous} ${before}%` : "", num(now) ? `${labels.previous === undefined ? "" : `${labels.now} `}${now}%` : "",
    num(c?.points) ? changeText({ points: Number(c.points.toFixed(1)) || 0, proven: provenOf(c.proven) }) : num(x.points) ? pointsChange(Number(x.points.toFixed(1)) || 0) : ""].filter(Boolean).join(" · ");
}

const LIMITS = [["rulesScore", "Rules score"], ["costPerRun", "Cost per run"], ["timePerRun", "Time per run"]] as const;
type Mark = "pass" | "fail";
const markOf = (x: unknown): Mark | undefined => { const m = obj(x)?.mark; return m === "pass" || m === "fail" ? m : undefined; };
/** One word made of the marks, as Orcanaut Cloud makes it: FAIL when a limit was passed, PASS when none was; undefined without a mark. */
export const gateOf = (x: unknown): Mark | undefined => { const marks = obj(x) ?? {}, all = LIMITS.map(([k]) => markOf(marks[k])); return all.includes("fail") ? "fail" : all.includes("pass") ? "pass" : undefined; };
export const gateWord = (g: Mark | null | undefined) => (g ? g.toUpperCase() : "-");

/** A limit as it is said: "−10 points", "+20%"; one from before 30 Dec 2026 is in percent of the score and gives no mark. */
function limitText(key: string, set: unknown, mark: Json | undefined): string | undefined {
  const g = obj(set), points = mark?.maxDropPoints ?? g?.maxDropPoints, up = mark?.limit ?? g?.maxIncreasePct;
  if (key !== "rulesScore") return num(up) ? `+${up}%` : undefined;
  return num(points) ? `−${points} ${points === 1 ? "point" : "points"}` : num(g?.maxDrop) ? `−${Number((100 * g.maxDrop).toPrecision(12))}%` : undefined;
}

/**
 * The Gate in one line, PASS or FAIL, and under it each limit with the change it was compared with. Nothing when a limit had nothing to
 * compare. `set`: the limits of the eval's settings, which a report has (`null`: it ran without any, and says so).
 */
export function gateLines(marks: unknown, set?: Json | null): string[] {
  if (set === null) return ["Gate: no limits set"];
  const m = obj(marks) ?? {}, gate = gateOf(m);
  if (!gate) return [];
  const rows = LIMITS.flatMap(([key, name]) => {
    const x = obj(m[key]), limit = limitText(key, set?.[key], x), mark = markOf(x);
    if (!limit) return [];
    const change = num(x?.points) ? pointsChange(x.points) : num(x?.change) ? percentChange(x.change) : "nothing to compare";
    return [`  ${name}: ${change}, limit ${limit}${mark ? `, ${mark.toUpperCase()}` : ""}`];
  });
  return [`Gate: ${gate.toUpperCase()}`, ...rows];
}

/** What stands among a gate's settings and is no limit of it. */
const NO_LIMIT = ["requiredRules", "maxInfraErrorRate", "minSkillUsageTasks", "security", "cost"];
/** The limits a report's eval ran with; null: none. An older one may have had a limit that is no longer shown. */
export function limitsSet(r: Json): Json | null {
  const gate = obj(obj(obj(r.thresholds)?.values)?.gate) ?? {};
  return Object.entries(gate).every(([k, v]) => v == null || NO_LIMIT.includes(k)) ? null : gate;
}
