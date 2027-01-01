// eval, status, report.
import { randomUUID } from "node:crypto";
import { seg } from "../api.js";
import { count, minutes, parseAgainst, parseCandidate } from "../args.js";
import type { Ctx } from "../context.js";
import { EXIT, ExitError } from "../errors.js";
import { follow } from "../follow.js";
import { candidateName, currentPhase, endedText, estimateLines, evalResult, phaseLines, pluginSkillText, progressText, reportText, table, statusWord, usd, versionLabel, versionNames } from "../format.js";
import { gateOf, gateWord, listedScore, scoreCell } from "../score.js";
import { TERMINAL, type Eval } from "../types.js";

/** 0 when the eval finished and measured, whatever it found: the Rules score, the Gate and security findings never fail a build.
 * 4 when it could not measure or did not finish (paused, cancelled, error). */
const evalExitCode = (e: Eval): number => (e.status === "done" && e.result ? EXIT.ok : EXIT.infra);

interface EvalOptions { skillStart?: string; version?: string; against?: string; limit?: string; tasks?: string; runs?: string; harness?: string; model?: string; dryRun?: boolean; fresh?: boolean; skipWithoutSkill?: boolean; wait?: boolean; timeout?: string; budget?: string; json?: boolean }

/** `orcanaut eval <skill>` starts an eval; `orcanaut eval resume <id>` continues one that paused or that an infrastructure error ended. */
export async function evalCommand(ctx: Ctx, skill: string, id: string | undefined, o: EvalOptions): Promise<number | void> {
  // Shell expansion can supply an empty value. Never fall back to another version, org or budget.
  for (const [key, value] of Object.entries({ ...o, org: ctx.global.org })) {
    if (typeof value === "string" && !value.trim()) {
      throw new ExitError(EXIT.config, `--${key === "skillStart" ? "skill-start" : key} must not be empty`);
    }
  }
  if (!skill.trim() || (id !== undefined && !id.trim())) throw new ExitError(EXIT.config, "The skill or eval ID must not be empty");
  if (skill === "cancel" && id) {
    if (Object.keys(o).some((key) => !["org", "json", "timeout"].includes(key)) || o.timeout !== "180") {
      throw new ExitError(EXIT.config, "eval cancel takes only an eval ID, --org and --json");
    }
    const org = await ctx.org();
    const e = await ctx.api().request<Eval>("POST", `/v2/orgs/${seg(org)}/evals/${seg(id)}/cancel`, { body: {} });
    if (o.json) return ctx.json(e);
    ctx.out(`Eval ${id} cancelled permanently, including the tasks it was still making. Evals waiting for those tasks need a new start. Money already spent stays spent.`);
    if (e.partialReport) ctx.out(`Partial report: orcanaut report --eval ${id}`);
    return;
  }
  if (skill === "resume" && id) return resumeEval(ctx, id, o);
  if (id) throw new ExitError(EXIT.config, `Unexpected argument ${id}: start an eval with orcanaut eval <skill>, or continue one that paused or that an infrastructure error ended with orcanaut eval resume <id>`);
  return startEval(ctx, skill, o);
}

/** Options that choose what a new eval runs: a paused one goes on as it was started. */
const START_ONLY = { version: "--version", against: "--against", limit: "--limit", tasks: "--tasks", runs: "--runs", harness: "--harness", model: "--model", fresh: "--fresh", skillStart: "--skill-start" } as const;

function budgetOf(raw: string): number {
  const n = Number(raw);
  if (n < 0.0001 || !Number.isFinite(n)) throw new ExitError(EXIT.config, "--budget: at least 0.0001 US dollars");
  return n;
}

/** "a,b, c" as task ids. An empty name (a lost shell variable) starts nothing. */
function taskIds(raw: string): string[] {
  const ids = raw.split(",").map((s) => s.trim());
  if (ids.some((id) => !id)) throw new ExitError(EXIT.config, "--tasks: task names separated by commas, none of them empty");
  return [...new Set(ids)];
}

/** Continues an eval that paused or that an infrastructure error ended: only its missing runs, on the same commit and pack, within a new budget. */
async function resumeEval(ctx: Ctx, id: string, o: EvalOptions): Promise<number | void> {
  const wrong = (Object.keys(START_ONLY) as (keyof typeof START_ONLY)[]).find((k) => o[k] !== undefined);
  if (wrong) throw new ExitError(EXIT.config, `${START_ONLY[wrong]} does not go with eval resume: the eval goes on as it was started; only its budget can change (--budget), and the runs without the skill can be left out (--skip-without-skill)`);
  const body: Record<string, unknown> = {};
  if (o.budget) body.budget = budgetOf(o.budget);
  if (o.skipWithoutSkill) body.withoutSkill = false;
  if (o.dryRun) body.dryRun = true;
  const timeoutMs = minutes(o.timeout, 180) * 60_000;
  const org = await ctx.org();
  const e = await ctx.api().request<Eval>("POST", `/v2/orgs/${seg(org)}/evals/${seg(id)}/resume`, { body });
  if (o.dryRun) {
    if (o.json) return ctx.json(e);
    ctx.out(`Dry run: resume of eval ${e.id}: ${e.skill} ${versionLabel(e)} on project ${e.project}`);
    for (const l of estimateLines(e)) ctx.out(l);
    if (typeof e.resume?.minBudgetUsd === "number") ctx.out(`It likely finishes with a budget of ${usd(e.resume.minBudgetUsd)} or more (--budget).`);
    ctx.out("Nothing was started.");
    return;
  }
  if (!o.wait) {
    if (o.json) return ctx.json(e);
    ctx.out(`Eval ${e.id} ${e.status} again (resume ${e.resumes ?? 1}): ${e.skill} ${versionLabel(e)} on project ${e.project}; only its missing runs run`);
    for (const l of estimateLines(e)) ctx.out(l);
    if (e.webUrl) ctx.out(e.webUrl);
    ctx.out(`Follow it: orcanaut status --eval ${e.id}`);
    return;
  }
  ctx.info(`Eval ${e.id} resumed: ${e.skill} ${versionLabel(e)} on project ${e.project}${e.webUrl ? ` (${e.webUrl})` : ""}`);
  return waitEval(ctx, org, e, timeoutMs, o.json);
}

/** The agents the cloud runs (the API checks the model against the harness). */
const HARNESSES = ["claude-code", "codex"];

/** What both versions run: "codex · gpt-5.5" (an API without the fields: nothing). */
const agentLabel = (e: Pick<Eval, "harness" | "model">) => [e.harness, e.model].filter(Boolean).join(" · ");
/** "8 vCPU · 8 GB": the size of the eval's sandboxes. */
const sandboxLabel = (s: { cpus: number; memoryMb: number }) => `${s.cpus} vCPU · ${Number((s.memoryMb / 1024).toFixed(1))} GB`;
/** The eval's sandbox size, else the report's (environment.sandbox); undefined for an eval from before it was shown. */
const sandboxOf = (e: Eval, report?: unknown): { cpus: number; memoryMb: number } | undefined => {
  const ok = (x: unknown) => { const s = x as { cpus?: unknown; memoryMb?: unknown } | null | undefined; return typeof s?.cpus === "number" && typeof s.memoryMb === "number" ? { cpus: s.cpus, memoryMb: s.memoryMb } : undefined; };
  return ok(e.sandbox) ?? ok((report as { environment?: { sandbox?: unknown } } | null)?.environment?.sandbox);
};
/** Why a queued eval does not start yet: its rule lists are fixed only after Extract Rules. */
const WAITS = "waiting for Extract Rules, at most 10 minutes";
const waits = (e: Eval) => e.status === "queued" && e.waitsForExtractRules === true;
const agentText = (e: Eval) => (e.harness || e.model ? ` with ${agentLabel(e)}` : "");

async function startEval(ctx: Ctx, skill: string, o: EvalOptions): Promise<number | void> {
  const body: Record<string, unknown> = {};
  if (o.version) body.version = parseCandidate(o.version, "--version");
  if (o.against) body.against = parseAgainst(o.against);
  // a preview is always compared with the latest version when the eval starts (the API says the same)
  if (typeof body.version === "string" && o.against) throw new ExitError(EXIT.config, "--against does not go with a preview: it is compared with the latest version when the eval starts");
  if (o.limit) body.limit = count(o.limit, "--limit", "a positive number of tasks");
  if (o.tasks) {
    if (o.limit) throw new ExitError(EXIT.config, "--tasks does not go with --limit: --tasks names the tasks, --limit says only how many");
    body.tasks = taskIds(o.tasks);
  }
  if (o.runs) {
    const n = count(o.runs, "--runs", "1 to 20 runs of each task", 1, 20);
    // a score needs 3 runs per task; fewer is for a trial with --limit or --tasks (the API says the same)
    if (n < 3 && !body.limit && !body.tasks) throw new ExitError(EXIT.config, "--runs below 3 is only for a trial run: add --limit <tasks> or --tasks <ids>");
    body.runs = n;
  }
  if (o.harness) {
    if (!HARNESSES.includes(o.harness)) throw new ExitError(EXIT.config, `--harness: ${HARNESSES.join(" or ")} (Claude models with claude-code, OpenAI models with codex)`);
    body.harness = o.harness;
  }
  if (o.model) body.model = o.model;
  if (o.budget) body.budget = budgetOf(o.budget);
  if (o.dryRun) body.dryRun = true;
  // both versions run every task: none of the previous version's runs is taken from earlier evals
  if (o.fresh) body.reuse = false;
  if (o.skipWithoutSkill) {
    // the API says the same of a first version and of a plugin, which only it knows
    if (body.against === "none") throw new ExitError(EXIT.config, "--skip-without-skill does not go with --against none: the runs without the skill are what the version is compared with");
    body.withoutSkill = false;
  }
  if (o.skillStart) {
    if (o.skillStart !== "explicit" && o.skillStart !== "natural") throw new ExitError(EXIT.config, "--skill-start: explicit (every run is told to use the skill) or natural (the agent chooses)");
    body.skillStart = o.skillStart;
  }
  const timeoutMs = minutes(o.timeout, 180) * 60_000;
  const org = await ctx.org();
  const api = ctx.api();
  const e = await api.request<Eval>("POST", `/v2/orgs/${seg(org)}/skills/${seg(skill)}/evals`, {
    body,
    retry: true, // safe: the same Idempotency-Key returns the eval already started
    headers: { "idempotency-key": randomUUID() },
  });

  if (o.dryRun) {
    if (o.json) return ctx.json(e);
    ctx.out(`Dry run: ${e.skill} ${versionLabel(e)} on project ${e.project}${e.commit ? ` at ${e.commit.slice(0, 7)}` : ""}${agentText(e)}`);
    for (const l of estimateLines(e)) ctx.out(l);
    ctx.out("Nothing was started.");
    return;
  }
  if (!o.wait) {
    if (o.json) return ctx.json(e);
    ctx.out(`Eval ${e.id} ${e.status}: ${e.skill} ${versionLabel(e)} on project ${e.project}${e.commit ? ` at ${e.commit.slice(0, 7)}` : ""}${agentText(e)}`);
    if (waits(e)) ctx.out(`It is ${WAITS}.`);
    for (const l of estimateLines(e)) ctx.out(l);
    if (e.webUrl) ctx.out(e.webUrl);
    ctx.out(`Follow it: orcanaut status ${e.skill}`);
    return;
  }

  ctx.info(`Eval ${e.id}: ${e.skill} ${versionLabel(e)} on project ${e.project}${agentText(e)}${e.webUrl ? ` (${e.webUrl})` : ""}`);
  for (const l of estimateLines(e)) ctx.info(l);
  return waitEval(ctx, org, e, timeoutMs, o.json);
}

/** Follows the eval until it ends; prints status and progress changes to stderr. */
async function waitEval(ctx: Ctx, org: string, e: Eval, timeoutMs: number, json = false): Promise<number> {
  const final = await follow(ctx, e, {
    path: `/v2/orgs/${seg(org)}/evals/${seg(e.id)}`,
    terminal: TERMINAL,
    timeoutMs,
    onTimeout: `the eval goes on in the cloud: orcanaut status ${e.skill}`,
    statusLine: (s) => (TERMINAL.includes(s.status) ? endedText(s.status, s.progress) : waits(s) ? `status: ${s.status}, ${WAITS}` : `status: ${s.status}${s.progress ? ` ${progressText(s.progress)}` : ""}`.trim()),
    names: versionNames(e),
  });
  if (json) ctx.json(final);
  else {
    // a plugin's result per skill is in the report; without it the result is still complete
    const report = final.status === "done" && final.summary?.skills
      ? await ctx.api().request<unknown>("GET", `/v2/orgs/${seg(org)}/evals/${seg(final.id)}/report`).catch(() => undefined) : undefined;
    for (const line of evalResult(final, report)) ctx.out(line);
  }
  return evalExitCode(final);
}

/** A Re-verify (removed in 0.33) from before and its original eval point at each other. A missing source must never hide the result. */
async function provenance(ctx: Ctx, org: string, e: Eval) {
  if (Array.isArray(e.reverifiedBy)) for (const id of e.reverifiedBy) ctx.out(`Reverified by: orcanaut status --eval ${id}`);
  const r = e.reverify;
  if (!r) return;
  ctx.out(`Reverification of ${r.sourceEvalId} with changed tasks. ${r.runs} archived runs, no new agents.`);
  const path = "/v2/orgs/" + seg(org) + "/evals/";
  const [source, usage] = await Promise.all([
    ctx.api().request<Eval>("GET", path + seg(r.sourceEvalId)).catch(() => null),
    ctx.api().request<{ totalUsd: number }>("GET", path + seg(e.id) + "/usage").catch(() => null),
  ]);
  const changed = Array.isArray(r.changedTasks) ? r.changedTasks.join(", ") || "none" : "unknown";
  ctx.out("Changed tasks: " + changed + ". Maximum $" + r.maxCostUsd + (usage?.totalUsd != null ? ", spent $" + usage.totalUsd : ", spend unavailable") + ".");
  ctx.out("Original: orcanaut report --eval " + r.sourceEvalId);
  if (source) for (const line of evalResult(source)) ctx.out(`  ${line}`);
  else ctx.out("  Original result unavailable.");
  ctx.out(`Reverified: orcanaut report --eval ${e.id}`);
}

/** What an eval that is over ran: "12 of 12 runs, $1.32 spent"; "" when the API does not say. */
function ranText(e: Eval): string {
  if (!TERMINAL.includes(e.status)) return "";
  const p = e.progress, done = p?.tasksDone, total = p?.tasksTotal;
  return [typeof done === "number" && typeof total === "number" && total > 0 ? `${done} of ${total} runs` : "", typeof p?.spentUsd === "number" ? `${usd(p.spentUsd)} spent` : ""].filter(Boolean).join(", ");
}

export async function status(ctx: Ctx, skill: string | undefined, o: { eval?: string; limit?: string; json?: boolean }) {
  const org = await ctx.org();
  const api = ctx.api();
  if (o.eval) {
    const e = await api.request<Eval>("GET", `/v2/orgs/${seg(org)}/evals/${seg(o.eval)}`);
    if (o.json) return ctx.json(e);
    ctx.out(`Eval ${e.id}: ${e.skill} ${versionLabel(e)} on ${e.project}`);
    await provenance(ctx, org, e);
    if (!e.reverify && (e.harness || e.model)) ctx.out(`Agent: ${agentLabel(e)}`);
    const box = sandboxOf(e);
    if (box) ctx.out(`Sandbox: ${sandboxLabel(box)}`);
    // the message of an eval that is over is its last step ("Storing the report"): what ran is said instead
    const retry = e.resumes && e.status === "queued";
    const live = !retry && !TERMINAL.includes(e.status) && e.progress && Object.keys(e.progress).length;
    ctx.out(`Status: ${statusWord(e)}${waits(e) ? ` (${WAITS})` : live ? ` (${progressText(e.progress)})` : ranText(e) && ` (${ranText(e)})`}`);
    if (!retry) for (const l of phaseLines(e.phases, versionNames(e))) ctx.out(l);
    if (TERMINAL.includes(e.status)) for (const l of evalResult(e)) ctx.out(l);
    else if (e.webUrl) ctx.out(e.webUrl);
    return;
  }
  const limit = o.limit ? count(o.limit, "--limit", "1 to 200 evals", 1, 200) : 10;
  const path = skill ? `/v2/orgs/${seg(org)}/skills/${seg(skill)}/evals` : `/v2/orgs/${seg(org)}/evals`;
  const page = await api.request<{ items: Eval[] }>("GET", path, { query: { limit } });
  if (o.json) return ctx.json(page.items);
  if (!page.items.length) return ctx.out(skill ? `No evals of ${skill} yet. Start one: orcanaut eval ${skill}` : "No evals yet.");
  ctx.out(table(["EVAL", "SKILL", "VERSIONS", "PROJECT", "STATUS", "PROGRESS", "RULES SCORE", "GATE", "CREATED"],
    page.items.map((e) => {
      const live = !TERMINAL.includes(e.status) && !(e.resumes && e.status === "queued");
      return [e.reverify ? `${e.id} (reverified)` : e.id, e.skill, versionLabel(e), e.project, statusWord(e), live ? currentPhase(e.phases) || progressText(e.progress) : ranText(e),
        `${e.summary?.reliability && e.result ? "WARNING " : ""}${scoreCell(listedScore(e.result))}`, gateWord(gateOf(e.result?.limits)), e.createdAt.slice(0, 16).replace("T", " ")];
    })));
}

export async function report(ctx: Ctx, skill: string | undefined, version: string | undefined, o: { eval?: string; json?: boolean; skill?: string }) {
  const org = await ctx.org();
  const api = ctx.api();
  let id = o.eval;
  let e: Eval | undefined;
  if (!id) {
    if (!skill) throw new ExitError(EXIT.config, "Name the skill (orcanaut report <skill> [version]) or pass --eval <id>");
    const n = version ? parseCandidate(version, "version") : undefined;
    const page = await api.request<{ items: Eval[] }>("GET", `/v2/orgs/${seg(org)}/skills/${seg(skill)}/evals`, { query: { version: n, status: "done", limit: 1 } });
    e = page.items[0];
    if (!e) throw new ExitError(EXIT.config, `No finished eval of ${skill}${n === undefined ? "" : typeof n === "number" ? ` v${n}` : ` ${n}`} yet: orcanaut status ${skill}`);
    id = e.id;
  }
  // an older eval's marks NO CHANGES are read from its kept runs, once
  const r = await api.request<unknown>("GET", `/v2/orgs/${seg(org)}/evals/${seg(id)}/report`, { query: { changes: "read" } });
  if (o.skill) {
    // the versions as the web names them: vN or "preview", and the previous version or "without skill"
    e ??= o.json ? undefined : await api.request<Eval>("GET", `/v2/orgs/${seg(org)}/evals/${seg(id)}`);
    return reportSkill(ctx, r, o.skill, id, !!o.json, e ? versionNames(e) : {});
  }
  if (o.json) return ctx.json(r);
  e ??= await api.request<Eval>("GET", `/v2/orgs/${seg(org)}/evals/${seg(id)}`);
  ctx.out(`Eval ${e.id}: ${e.skill} ${versionLabel(e)} on project ${e.project}${e.commit ? ` at ${e.commit.slice(0, 7)}` : ""}`);
  await provenance(ctx, org, e);
  const box = sandboxOf(e, r);
  if (box) ctx.out(`Sandbox: ${sandboxLabel(box)}`);
  for (const l of reportText(r, { evalId: e.id, version: candidateName(e.candidate), webUrl: e.webUrl, names: versionNames(e) })) ctx.out(l);
  if (e.webUrl) ctx.out(`\nFull report: ${e.webUrl}`);
}

/** One skill of a plugin's eval (report --skill): its own step and the whole plugin on its tasks, never combined. */
function reportSkill(ctx: Ctx, r: unknown, name: string, id: string, json: boolean, names: { cand?: string; prev?: string }) {
  const p = (r as { plugin?: { skills?: { skill: string; name: string }[] } } | null)?.plugin;
  if (!p) throw new ExitError(EXIT.config, `Eval ${id} is not a plugin's eval: --skill picks a skill of a plugin`);
  const sk = p.skills?.find((x) => x.skill === name || x.name === name);
  if (!sk) throw new ExitError(EXIT.config, `No skill ${name} in this plugin's eval; its skills: ${(p.skills ?? []).map((x) => x.skill).join(", ") || "none"}`);
  if (json) {
    const rows = ((r as { ruleTests?: { rows?: { skill?: string }[] } }).ruleTests?.rows ?? []).filter((x) => x.skill === sk.skill);
    const reliability = (r as { reliability?: unknown }).reliability;
    return ctx.json({ ...sk, wholeRules: rows, ...(reliability ? { reliability } : {}) });
  }
  for (const l of pluginSkillText(r, name, names) ?? []) ctx.out(l);
}
