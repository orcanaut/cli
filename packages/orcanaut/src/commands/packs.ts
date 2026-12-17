// pack list, show, generate: the task packs Orcanaut Cloud stores per project × skill. An eval runs the skill's
// current pack; the first eval makes one when there is none. `pack generate --regenerate` makes a new one.
import { seg } from "../api.js";
import { minutes } from "../args.js";
import type { Ctx } from "../context.js";
import { EXIT } from "../errors.js";
import { follow } from "../follow.js";
import { table, usd } from "../format.js";
import { PACK_TERMINAL, type Pack, type PackCalibration, type SkillPack } from "../types.js";

const when = (iso: string | null | undefined) => (iso ? iso.slice(0, 16).replace("T", " ") : "-");
const short = (s: string | null | undefined, n = 7) => (s ? s.slice(0, n) : "-");
const origin = (p: Pack) => (p.source === "repo" ? `imported from ${p.meta?.dir ?? "the repository"}` : "generated in the cloud");

export async function packList(ctx: Ctx, o: { skill: string; json?: boolean }) {
  const org = await ctx.org();
  const page = await ctx.api().request<{ items: Pack[] }>("GET", `/v1/orgs/${seg(org)}/skills/${seg(o.skill)}/packs`, { query: { limit: 50 } });
  if (o.json) return ctx.json(page.items);
  if (!page.items.length) return ctx.out(`No packs of ${o.skill} yet. The first eval makes one, or: orcanaut pack generate --skill ${o.skill}`);
  ctx.out(table(["PACK", "PROJECT", "SOURCE", "STATUS", "TASKS", "COMMIT", "SHA-256", "MADE"],
    page.items.map((p) => [`${p.number}${p.current ? " (current)" : ""}`, p.project, p.source, p.status, p.taskCount == null ? "-" : String(p.taskCount),
      short(p.commit), short(p.sha256, 12), when(p.finishedAt ?? p.createdAt)])));
}

export async function packShow(ctx: Ctx, o: { skill: string; json?: boolean }) {
  const org = await ctx.org();
  const r = await ctx.api().request<SkillPack>("GET", `/v1/orgs/${seg(org)}/skills/${seg(o.skill)}/pack`);
  if (o.json) return ctx.json(r);
  const cur = r.current;
  if (!cur) ctx.out(`${o.skill} has no pack on project ${r.project} yet. The first eval makes one, or: orcanaut pack generate --skill ${o.skill}`);
  else {
    ctx.out(`Pack ${cur.number} of ${o.skill} on project ${r.project}: ${plural(cur.taskCount ?? 0, "task")}, ${origin(cur)} on commit ${short(cur.commit)}, ${when(cur.finishedAt ?? cur.createdAt)}`);
    if (cur.sha256) ctx.out(`SHA-256 ${cur.sha256}`);
    const cal = cur.meta?.calibration;
    if (cal) ctx.out(calibrationLine(cal));
    if (cur.tasks?.length) {
      ctx.out(cal ? table(["TASK", "TITLE", "DIFFICULTY", "SOLVED W/O SKILL"], cur.tasks.map((t) => [t.id, cell(t.title), t.difficulty ?? "-", solved(t)]))
        : table(["TASK", "TITLE", "DIFFICULTY"], cur.tasks.map((t) => [t.id, cell(t.title), t.difficulty ?? "-"])));
    }
  }
  const next = r.inProgress;
  if (next) ctx.out(`Pack ${next.number} is ${next.status}${next.evalId ? ` for eval ${next.evalId}` : ""}${next.progress?.message ? `: ${next.progress.message}` : ""}`);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** A table cell of at most `max` characters (titles in full: --json). */
export const cell = (s: string, max = 60) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** A task's measured solves without the skill: 67% (2/3); - before calibration. */
const solved = (t: NonNullable<Pack["tasks"]>[number]) =>
  typeof t.solveRate === "number" ? `${pct(t.solveRate)}${t.solved ? ` (${t.solved.passed}/${t.solved.runs})` : ""}` : "-";

/** One line on how the pack was calibrated: the runs, the band, what was dropped. */
export function calibrationLine(c: PackCalibration): string {
  const dropped = c.dropped ?? [];
  const label = (fit: string) => (fit === "too-easy" ? "too easy" : fit === "too-hard" ? "too hard" : "beyond the target");
  const counts = new Map<string, number>();
  for (const d of dropped) counts.set(label(d.fit), (counts.get(label(d.fit)) ?? 0) + 1);
  const why = [...counts].map(([l, k]) => `${k} ${l}`).join(", ");
  return `Calibrated: the agent without the skill${c.model ? ` (${c.model})` : ""} ran each task up to ${c.runs}x; dropped tasks it solved in more than ${pct(c.band.max)} of runs, kept the ones it fails`
    + `${dropped.length ? `; dropped ${dropped.length} (${why})` : ""}${c.rounds ? `, ${plural(c.rounds, "round")} of replacements` : ""}`
    + `${c.costUsd != null ? `, ${usd(c.costUsd)}` : ""}.${c.note ? `\nNote: ${c.note}` : ""}`;
}

export interface GenerateOptions { skill: string; regenerate?: boolean; wait?: boolean; timeout?: string; json?: boolean }

export async function packGenerate(ctx: Ctx, o: GenerateOptions): Promise<number | void> {
  const org = await ctx.org();
  const p = await ctx.api().request<Pack>("POST", `/v1/orgs/${seg(org)}/skills/${seg(o.skill)}/packs`, { body: o.regenerate ? { regenerate: true } : {} });
  if (!o.wait) {
    if (o.json) return ctx.json(p);
    ctx.out(`Pack ${p.number} of ${o.skill} on project ${p.project} is ${p.status}: ${p.source === "repo" ? `importing ${p.meta?.dir ?? "the repo's pack"}` : "generated and checked in the cloud"}, budget ${usd(p.budgetUsd)}`);
    if (p.webUrl) ctx.out(p.webUrl);
    ctx.out(`Follow it: orcanaut pack show --skill ${o.skill}`);
    return;
  }
  ctx.info(`Pack ${p.number} of ${o.skill} on project ${p.project}${p.webUrl ? ` (${p.webUrl})` : ""}`);
  const final = await waitPack(ctx, org, p, minutes(o.timeout, 120) * 60_000, o.skill);
  if (o.json) ctx.json(final);
  else if (final.status === "ready") ctx.out(`Pack ${final.number} is ready: ${plural(final.taskCount ?? 0, "task")} on commit ${short(final.commit)}, SHA-256 ${short(final.sha256, 12)}${final.usage?.totalUsd != null ? `, ${usd(final.usage.totalUsd)} spent` : ""}`);
  else ctx.out(`Pack ${final.number} ${final.status}${final.error ? `: ${final.error}` : ""}`);
  return final.status === "ready" ? EXIT.ok : EXIT.infra;
}

/** Follows the pack until it is ready, failed or cancelled; prints progress to stderr. */
function waitPack(ctx: Ctx, org: string, p: Pack, timeoutMs: number, skill: string): Promise<Pack> {
  return follow(ctx, p, {
    path: `/v1/orgs/${seg(org)}/packs/${seg(p.id)}`,
    terminal: PACK_TERMINAL,
    timeoutMs,
    onTimeout: `the pack is still being made in the cloud: orcanaut pack show --skill ${skill}`,
    statusLine: (s) => `status: ${s.status}`,
  });
}
