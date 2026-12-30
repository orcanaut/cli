// tasks list, runs, show, archive, restore, generate, cancel, resume. A skill has one list of tasks, and a generation run is a
// process that adds to it (owner, 30 Dec 2026). The API stores each change as a numbered set; nobody meets one here.
import { seg } from "../api.js";
import { minutes } from "../args.js";
import type { Ctx } from "../context.js";
import { EXIT, ExitError } from "../errors.js";
import { follow } from "../follow.js";
import { hostile, resumeOver, stepLine, table, taskWords, untilDay, usd } from "../format.js";
import { PACK_TERMINAL, type ArchiveAnswer, type GenerationEstimate, type GenerationRun, type Pack, type PackTaskDetail, type RestEstimate, type SkillPack } from "../types.js";

const when = (iso: string) => iso.slice(0, 16).replace("T", " ");

/** The rules a run wrote no task for, each with why. */
function showRulesWithoutTask(ctx: Ctx, p: Pack) {
  const rules = (p.meta?.ruleLinks?.without ?? []).filter((r) => r.text);
  if (!rules.length) return;
  ctx.out(`${plural(rules.length, "rule")} without a task:`);
  for (const r of rules) ctx.out(`  ${hostile(r.id)}  ${hostile(r.text!, 300)}\n      ${hostile(r.why, 300)}`);
}

const NO_RUN_ID = "The generation run's ID must not be empty (orcanaut tasks runs <skill> shows it)";

export async function packCancel(ctx: Ctx, id: string, o: { json?: boolean }) {
  if (!id.trim()) throw new ExitError(EXIT.config, NO_RUN_ID);
  const org = await ctx.org();
  const p = await ctx.api().request<Pack>("POST", `/v2/orgs/${seg(org)}/task-sets/${seg(id)}/cancel`, { body: {} });
  if (o.json) return ctx.json(p);
  ctx.out(`Generation run ${id} cancelled permanently. Money already spent stays spent. Evals waiting for its tasks need new tasks and a new start.`);
}

export async function packResume(ctx: Ctx, id: string, o: { json?: boolean; budget?: string; dryRun?: boolean }) {
  if (!id.trim()) throw new ExitError(EXIT.config, NO_RUN_ID);
  const budget = o.budget === undefined ? undefined : Number(o.budget);
  if (budget !== undefined && !(Number.isFinite(budget) && budget > 0)) throw new ExitError(EXIT.config, "--budget: a number of dollars above 0");
  const org = await ctx.org();
  const path = `/v2/orgs/${seg(org)}/task-sets/${seg(id)}/resume`;
  if (o.dryRun) {
    const { estimate: e } = await ctx.api().request<{ estimate: RestEstimate }>("POST", path, { body: { budget, dryRun: true } });
    if (o.json) return ctx.json({ dryRun: true, estimate: e });
    return ctx.out(`Estimate of the rest: ${usd(e.lowUsd)} to ${usd(e.highUsd)}, at most ${usd(e.budgetUsd)} (${e.finished} of ${plural(e.finished + e.tasks, "task")} finished)`);
  }
  const p = await ctx.api().request<Pack>("POST", path, { body: { budget } });
  if (o.json) return ctx.json(p);
  ctx.out(`Generation run ${id} goes on. Follow it: orcanaut tasks runs ${p.skill}`);
}

/** `orcanaut tasks list <skill>`: the tasks new evals run, or with `--archived` those taken out of use. */
export async function packList(ctx: Ctx, skill: string, o: { archived?: boolean; json?: boolean }) {
  const org = await ctx.org();
  const r = await ctx.api().request<SkillPack>("GET", `/v2/orgs/${seg(org)}/skills/${seg(skill)}/tasks`);
  if (o.archived) {
    const tasks = (r.archived ?? []).map((t) => ({ id: t.id, title: t.title, part: t.part, archivedAt: t.archivedAt }));
    if (o.json) return ctx.json(tasks);
    if (!tasks.length) return ctx.out(`${skill} has no archived tasks.`);
    ctx.out(`${plural(tasks.length, "archived task")} of ${skill}, not in new evals:`);
    return ctx.out(taskTable(tasks, ["ARCHIVED", (t) => when(t.archivedAt)]));
  }
  const states = r.parts?.length ? r.parts : [{ ...r, part: null }];
  const tasks = states.flatMap((s) => (s.current?.tasks ?? []).map((t) => ({ id: t.id, title: t.title, part: s.part })));
  if (o.json) return ctx.json(tasks);
  if (!tasks.length) ctx.out(`${skill} has no tasks yet. Generate them, with credits: orcanaut tasks generate ${skill}`);
  else {
    ctx.out(`${plural(tasks.length, "task")} of ${skill} on project ${r.project}:`);
    ctx.out(taskTable(tasks));
    const without = states.filter((s) => s.part && !s.current?.tasks?.length).map((s) => s.part);
    if (without.length) ctx.out(`Skills without tasks: ${without.join(", ")}`);
  }
  // tasks once pushed that did not pass their check: no run says so
  for (const s of states) if (s.failed?.source === "pushed") ctx.out(`Newer tasks${s.part ? ` of ${s.part}` : ""} pushed from the CLI failed their check; evals do not use them.`);
  if (states.some((s) => s.inProgress)) ctx.out(`A generation run is not done yet: orcanaut tasks runs ${skill}`);
}

type Listed = { id: string; title: string; part: string | null };
/** Tasks by title, each with the ID that archive, restore, show and `eval --tasks` take; of a plugin with the skill. */
function taskTable<T extends Listed>(tasks: T[], more?: [string, (t: T) => string]): string {
  const parts = tasks.some((t) => t.part);
  return table(["TITLE", ...(parts ? ["SKILL"] : []), ...(more ? [more[0]] : []), "ID"], tasks.map((t) => [cell(t.title), ...(parts ? [t.part ?? "-"] : []), ...(more ? [more[1](t)] : []), t.id]));
}

/** `orcanaut tasks runs <skill>`: the newest first; under the table what a run that is not simply done needs. */
export async function packRuns(ctx: Ctx, skill: string, o: { json?: boolean }) {
  const org = await ctx.org();
  const runs = await ctx.api().all<GenerationRun>(`/v2/orgs/${seg(org)}/skills/${seg(skill)}/generation-runs`);
  if (o.json) return ctx.json(runs);
  if (!runs.length) return ctx.out(`${skill} has no generation runs yet. Generate tasks, with credits: orcanaut tasks generate ${skill}`);
  const parts = runs.some((r) => r.part);
  ctx.out(table(["STATE", "TASKS ADDED", ...(parts ? ["SKILL"] : []), "COST", "STARTED", "ID"],
    runs.map((r) => [r.state, r.asked !== null && r.added < r.asked ? `${r.added} of ${r.asked}` : String(r.added), ...(parts ? [r.part ?? "-"] : []), r.costUsd === null ? "-" : usd(r.costUsd), when(r.createdAt), r.id])));
  for (const r of runs) {
    if (r.state === "running") for (const [i, s] of r.steps.entries()) ctx.out(stepLine(s, i, r.steps.length));
    if (r.state === "paused") ctx.out(pausedRun(r));
  }
  // an old failure is history: only the last thing that happened is explained
  if (runs[0]!.state === "failed" && runs[0]!.error) ctx.out(`Generation run ${runs[0]!.id} failed: ${taskWords(runs[0]!.error)}`);
}

/** Why a run paused, and what to do. */
function pausedRun(r: Pick<GenerationRun, "id" | "evalId" | "pauseReason" | "error" | "resumeUntil">): string {
  if (r.evalId) return `Generation run ${r.id} paused. Check its eval: orcanaut status --eval ${r.evalId}`;
  const why = r.pauseReason === "failed" ? (r.error ? `: ${taskWords(r.error).replace(/\.$/, "")}` : "") : ": its limit is used up";
  return `Generation run ${r.id} paused${why}. ${resumeOver(r) ? `It could be resumed until ${r.resumeUntil!.slice(0, 10)}.` : `Continue${untilDay(r)}: orcanaut tasks resume ${r.id} [--budget <usd>].`} Stop permanently: orcanaut tasks cancel ${r.id}. Money already spent stays spent.`;
}

export interface ArchiveOptions { skill: string; part?: string; json?: boolean }

/** `orcanaut tasks archive <task...>` and `restore`: they change what new evals run; earlier evals stay as they are. */
export async function packArchive(ctx: Ctx, what: "archive" | "restore", ids: string[], o: ArchiveOptions) {
  // an empty value is a lost shell variable: never another skill's tasks
  if (ids.some((id) => !id.trim())) throw new ExitError(EXIT.config, "The task's ID must not be empty (orcanaut tasks list <skill> shows it)");
  if (!o.skill.trim() || (o.part !== undefined && !o.part.trim())) throw new ExitError(EXIT.config, `--${o.skill.trim() ? "part" : "skill"} must not be empty`);
  const org = await ctx.org();
  const r = await ctx.api().request<ArchiveAnswer>("POST", `/v2/orgs/${seg(org)}/skills/${seg(o.skill)}/tasks/${what}`, { body: { tasks: [...new Set(ids)], ...(o.part ? { part: o.part } : {}) } });
  if (o.json) return ctx.json(r);
  ctx.out(`${what === "archive" ? "Archived" : "Restored"} ${plural(r.tasks.length, "task")}: ${r.tasks.map((t) => t.id).join(", ")}`);
  for (const p of r.taskSets) ctx.out(`New evals run ${plural(p.taskCount ?? 0, "task")}${p.part ? ` of ${p.part}` : ""}. Earlier evals keep their tasks.`);
  if (what === "archive") ctx.out(`Put them back: orcanaut tasks restore <task> --skill ${o.skill}`);
}

/** `orcanaut tasks show <task>`: one task new evals run (of a plugin: of any of its skills), what the agent is asked, in its parts. */
export async function packShow(ctx: Ctx, id: string, { skill, json }: { skill: string; json?: boolean }) {
  const org = await ctx.org();
  const r = await ctx.api().request<SkillPack>("GET", `/v2/orgs/${seg(org)}/skills/${seg(skill)}/tasks`);
  const current = (r.parts?.length ? r.parts : [r]).flatMap((p) => p.current ?? []);
  const cur = current.find((p) => p.tasks?.some((t) => t.id === id));
  if (!cur) {
    const ids = current.flatMap((p) => p.tasks ?? []).map((t) => t.id);
    throw new ExitError(EXIT.config, `${skill} has no task ${id}${ids.length ? `; it has ${ids.join(", ")}` : ""}`);
  }
  const d = await ctx.api().request<PackTaskDetail>("GET", `/v2/orgs/${seg(org)}/task-sets/${seg(cur.id)}/tasks/${seg(id)}`);
  if (json) return ctx.json(d);
  const t = d.task;
  ctx.out(`${t.title}\n${t.id}${t.difficulty ? `, ${t.difficulty}` : ""}, ${cur.part ? `skill ${cur.part} of ${skill}` : `a task of ${skill}`}`);
  ctx.out(`\nDescription\n\n${t.description ?? t.instruction}`);
  if (t.acceptanceCriteria?.length) ctx.out(`\nAcceptance criteria\n\n${t.acceptanceCriteria.map((c) => `- ${c.split("\n").join("\n  ")}`).join("\n")}`);
  if (d.webUrl) ctx.out(`\n${d.webUrl}`);
}

// ---- tasks generate: Orcanaut writes the tasks in the cloud.

const COMPLEXITIES = ["simple", "medium", "complex"];
/** What a generation for a plugin answers: a run per skill, and the skills left as they were. */
interface PluginSets { kind: "plugin"; taskSets: Pack[]; unchanged: Pack[] }
interface GenerateOptions { count?: string; complexity?: string; part?: string; budget?: string; dryRun?: boolean; wait?: boolean; timeout?: string; json?: boolean }

function estimateText(e: GenerationEstimate): string {
  const n = e.parts?.length ?? 1;
  const what = `${plural(e.tasks, "task")}${n > 1 ? " per skill" : ""}, ${e.complexity}${e.parts ? `, for ${e.parts.map((p) => hostile(p)).join(", ")}` : ""}`;
  return `Estimate: ${usd(e.lowUsd)} to ${usd(e.highUsd)}, at most ${usd(e.budgetUsd)} (${what})`;
}

/** `orcanaut tasks generate <skill>`: the estimate, then the start; the most the estimate named goes along as the limit. */
export async function packGenerate(ctx: Ctx, skill: string, o: GenerateOptions): Promise<number | void> {
  const timeoutMs = minutes(o.timeout, 240) * 60_000; // before anything is ordered: a bad value starts nothing
  const count = o.count === undefined ? undefined : Number(o.count);
  if (count !== undefined && !(Number.isInteger(count) && count >= 1 && count <= 50)) throw new ExitError(EXIT.config, "--count: 1 to 50 tasks");
  if (o.complexity !== undefined && !COMPLEXITIES.includes(o.complexity)) throw new ExitError(EXIT.config, `--complexity: ${COMPLEXITIES.join(", ")}, not ${o.complexity}`);
  const budget = o.budget === undefined ? undefined : Number(o.budget);
  if (budget !== undefined && !(Number.isFinite(budget) && budget > 0)) throw new ExitError(EXIT.config, "--budget: a number of dollars above 0");
  const org = await ctx.org();
  const path = `/v2/orgs/${seg(org)}/skills/${seg(skill)}/task-sets`;
  const body = { ...(count !== undefined ? { count } : {}), ...(o.complexity ? { complexity: o.complexity } : {}), ...(o.part ? { part: o.part } : {}), ...(budget !== undefined ? { budget } : {}) };
  const { estimate } = await ctx.api().request<{ estimate: GenerationEstimate }>("POST", path, { body: { ...body, dryRun: true } });
  if (o.dryRun) {
    if (o.json) return ctx.json({ dryRun: true, estimate });
    return ctx.out(estimateText(estimate));
  }
  ctx.info(estimateText(estimate));
  const answer = await ctx.api().request<Pack | PluginSets>("POST", path, { body: { ...body, budget: estimate.budgetUsd } });
  // a plugin: one run per skill
  const plugin = "kind" in answer && answer.kind === "plugin" ? answer : null;
  const made = plugin ? plugin.taskSets : [answer as Pack];
  const name = (p: Pack) => (p.part ? `skill ${p.part} of ${skill}` : skill);
  if (!o.wait) {
    if (o.json) return ctx.json(answer);
    for (const p of made) ctx.out(`Generation run ${p.id} for ${name(p)} on project ${p.project} is ${p.status}. Evals use its tasks once it is done.`);
    if (made[0]?.webUrl) ctx.out(made[0].webUrl);
    ctx.out(`Follow it: orcanaut tasks runs ${skill}`);
    return;
  }
  const deadline = ctx.now() + timeoutMs;
  const finals: Pack[] = [];
  for (const p of made) {
    ctx.info(`Generation run ${p.id} for ${name(p)} on project ${p.project}${p.webUrl ? ` (${p.webUrl})` : ""}`);
    const final = await waitPack(ctx, org, p, deadline - ctx.now(), skill);
    finals.push(final);
    if (o.json) continue;
    if (final.status === "ready") ctx.out(`Generation run ${final.id} is done: ${name(final)} has ${plural(final.taskCount ?? 0, "task")}${final.usage?.totalUsd != null ? `, ${usd(final.usage.totalUsd)} spent` : ""}`);
    else if (final.status === "paused") ctx.out(pausedRun({ ...final, evalId: final.evalId ?? null, pauseReason: final.pauseReason ?? null, error: final.error ?? null, resumeUntil: final.resumeUntil ?? null }));
    else ctx.out(`Generation run ${final.id} for ${name(final)} ${final.status === "error" ? "failed" : final.status}${final.error ? `: ${taskWords(final.error)}` : ""}`);
    showRulesWithoutTask(ctx, final);
  }
  if (o.json) ctx.json(plugin ? { ...plugin, taskSets: finals } : finals[0]);
  return finals.every((p) => p.status === "ready") ? EXIT.ok : EXIT.infra;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** A table cell of at most `max` characters (titles in full: --json). */
const cell = (s: string, max = 60) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
/** Follows the run until it is ready, failed or cancelled; prints progress to stderr. */
function waitPack(ctx: Ctx, org: string, p: Pack, timeoutMs: number, skill: string): Promise<Pack> {
  return follow(ctx, p, {
    path: `/v2/orgs/${seg(org)}/task-sets/${seg(p.id)}`,
    terminal: PACK_TERMINAL,
    timeoutMs,
    onTimeout: `the tasks are still being made in the cloud: orcanaut tasks runs ${skill}`,
    statusLine: (s) => `status: ${s.status}`,
  });
}
