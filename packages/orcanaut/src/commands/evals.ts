// eval, status, report.
import { randomUUID } from "node:crypto";
import { seg } from "../api.js";
import { count, minutes, parseAgainst, parseCandidate } from "../args.js";
import type { Ctx } from "../context.js";
import { ApiError, EXIT, ExitError } from "../errors.js";
import { follow } from "../follow.js";
import { candidateName, currentPhase, endedText, estimateLines, evalResult, phaseLines, pluginSkillText, progressText, reportText, table, usd, verdictWord, versionLabel, versionNames } from "../format.js";
import { TERMINAL, type Eval, type Reverification, type Verdict } from "../types.js";

/** The exit code of a finished eval: 0 pass or no gate rules, 1 fail, 2 inconclusive (README, --help, OpenAPI), also while it is
 * paused (with or without gate rules: it did not finish measuring); 4 for error or cancel. */
function evalExitCode(e: Eval): number {
  if (e.status === "paused") return EXIT.inconclusive;
  if (e.status !== "done") return EXIT.infra;
  return verdictExit(e.verdict);
}

const VERDICT_EXIT: Record<string, number> = { pass: EXIT.ok, no_gate: EXIT.ok, fail: EXIT.fail, inconclusive: EXIT.inconclusive, error: EXIT.infra };

/**
 * The verdict word decides: the server's `exitCode` is the engine gate's, which exits 1 for an
 * inconclusive gate (its `onInconclusive: fail` policy), so CI could not tell "not enough data" from a
 * regression. `exitCode` is used only for a verdict word this client does not know.
 */
export function verdictExit(v: Verdict | null): number {
  if (!v) return EXIT.infra;
  const byWord = VERDICT_EXIT[v.verdict];
  if (byWord !== undefined) return byWord;
  return typeof v.exitCode === "number" ? v.exitCode : EXIT.infra;
}

interface EvalOptions { tasks?: string; /** the old name of --tasks */ pack?: string | true; confirm?: string; maxCost?: string; skillStart?: string; version?: string; against?: string; limit?: string; runs?: string; harness?: string; model?: string; dryRun?: boolean; fresh?: boolean; wait?: boolean; timeout?: string; budget?: string; gate?: string[]; json?: boolean }

/** `orcanaut eval <skill>` starts an eval; `orcanaut eval resume <id>` continues one that paused or that an infrastructure error ended. */
export async function evalCommand(ctx: Ctx, skill: string, id: string | undefined, o: EvalOptions): Promise<number | void> {
  if (o.pack !== undefined) throw new ExitError(EXIT.config, "--pack is now --tasks. Use: orcanaut eval re-verify <eval-id> --tasks <id>");
  // Shell expansion can supply an empty value. Never fall back to another version, org or budget.
  for (const [key, value] of Object.entries({ ...o, org: ctx.global.org })) {
    if (typeof value === "string" && !value.trim()) {
      throw new ExitError(EXIT.config, `--${key === "skillStart" ? "skill-start" : key} must not be empty`);
    }
  }
  if (!skill.trim() || (id !== undefined && !id.trim())) throw new ExitError(EXIT.config, "The skill or eval ID must not be empty");
  if (skill === "re-verify") {
    try {
      return await reverify(ctx, id, o);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const existing = error.status === 409 && error.apiCode === "conflict" ? error.details?.evalId : undefined;
      const evalId = typeof existing === "string" && /^[A-Za-z0-9_-]+$/.test(existing) ? existing : undefined;
      if (o.json) {
        ctx.json({ error: { code: error.apiCode, message: error.message, ...(evalId ? { details: { evalId } } : {}) } });
        return error.code;
      }
      if (evalId) throw new ExitError(error.code, `${error.message}\nExisting result: orcanaut status --eval ${evalId}`);
      throw error;
    }
  }
  if (o.tasks || o.confirm || o.maxCost) throw new ExitError(EXIT.config, "--tasks, --confirm and --max-cost require eval re-verify <eval-id>");
  if (skill === "cancel" && id) {
    if (Object.keys(o).some((key) => !["org", "json", "timeout"].includes(key)) || o.timeout !== "180") {
      throw new ExitError(EXIT.config, "eval cancel takes only an eval ID, --org and --json");
    }
    const org = await ctx.org();
    const e = await ctx.api().request<Eval>("POST", `/v1/orgs/${seg(org)}/evals/${seg(id)}/cancel`, { body: {} });
    if (o.json) return ctx.json(e);
    ctx.out(`Eval ${id} cancelled permanently, including the tasks it was still making. Evals waiting for those tasks need a new start. Money already spent stays spent.`);
    return;
  }
  if (skill === "resume" && id) return resumeEval(ctx, id, o);
  if (id) throw new ExitError(EXIT.config, `Unexpected argument ${id}: start an eval with orcanaut eval <skill>, or continue one that paused or that an infrastructure error ended with orcanaut eval resume <id>`);
  return startEval(ctx, skill, o);
}

/** Only a quote from a separate preview can authorize a charge. Never fall back to an agent run. */
async function reverify(ctx: Ctx, id: string | undefined, o: EvalOptions): Promise<number | void> {
  if (!id || !o.tasks || /^\.{1,2}$/.test(id)) throw new ExitError(EXIT.config, "Use orcanaut eval re-verify <eval-id> --tasks <id> (see orcanaut tasks list --skill <name>)");
  if (o.budget || Object.keys(START_ONLY).some(k => k in o)) throw new ExitError(EXIT.config, "Reverification keeps the archived runs and their settings");
  const maxCostUsd = Number(o.maxCost);
  if (o.confirm || o.maxCost) {
    if (o.dryRun || !o.confirm || !/^[a-f0-9]{64}$/.test(o.confirm) || !o.maxCost || !/^\d+(?:\.\d+)?$/.test(o.maxCost) || !Number.isFinite(maxCostUsd)) {
      throw new ExitError(EXIT.config, "Starting requires --confirm <quote> and --max-cost <usd> from the preview, without --dry-run");
    }
  } else if (o.wait) throw new ExitError(EXIT.config, "--wait requires a confirmed start");
  const timeoutMs = minutes(o.timeout, 180) * 60_000;
  const org = await ctx.org();
  const path = `/v1/orgs/${seg(org)}/evals/${seg(id)}/reverify`;
  if (!o.confirm) {
    const preview = await ctx.api().request<{ reverify: Reverification; quote: string; estimateUsd: number }>("POST", path,
      { body: { packId: o.tasks, dryRun: true } });
    if (o.json) return ctx.json(preview);
    const r = preview.reverify;
    ctx.out(`Compatible: task set ${r.previousPackNumber} → ${r.packNumber}. ${r.runs} archived runs on ${r.tasks} tasks. No agents will run.`);
    ctx.out(`Changed tasks: ${r.changedTasks.join(", ") || "none"}`);
    ctx.out(`Sandbox estimate $${preview.estimateUsd}, maximum $${r.maxCostUsd}. Nothing started.`);
    ctx.out(`To approve, repeat with --confirm ${preview.quote} --max-cost ${r.maxCostUsd} [--wait]`);
    return;
  }
  const e = await ctx.api().request<Eval>("POST", path, {
    body: { packId: o.tasks, confirm: true, quote: o.confirm, maxCostUsd },
    retry: true, headers: { "idempotency-key": randomUUID() },
  });
  const links = `Reverification ${e.id} (${e.status}) of ${id}. No new agents.\norcanaut status --eval ${e.id}\norcanaut report --eval ${e.id}${e.webUrl ? "\n" + e.webUrl : ""}`;
  if (!o.wait) return o.json ? ctx.json(e) : ctx.out(links);
  ctx.info(links);
  return waitEval(ctx, org, e, timeoutMs, o.json);
}

/** Options that choose what a new eval runs: a paused one goes on as it was started. */
const START_ONLY = { version: "--version", against: "--against", limit: "--limit", runs: "--runs", harness: "--harness", model: "--model", fresh: "--fresh", skillStart: "--skill-start", gate: "--gate" } as const;

function budgetOf(raw: string): number {
  const n = Number(raw);
  if (n < 0.0001 || !Number.isFinite(n)) throw new ExitError(EXIT.config, "--budget: at least 0.0001 US dollars");
  return n;
}

/** The number of each gate limit an eval may make stricter. */
const LIMIT_FIELDS: Record<string, "maxDrop" | "maxIncrease" | "successRate"> = {
  rulesFollowed: "maxDrop", taskWorks: "maxDrop", costPerRun: "maxIncrease", timePerRun: "maxIncrease",
  success: "maxDrop", floor: "successRate", passHatK: "maxDrop", tokens: "maxIncrease",
};

/** `--gate taskWorks=10 --gate costPerRun=20`: stricter limits for this eval; the API refuses a looser one. */
function limitsOf(list: string[]) {
  return Object.fromEntries(list.map((raw) => {
    const [, name, value] = /^(\w+)=(\d+(?:\.\d+)?)$/.exec(raw.trim()) ?? [];
    const field = name && Object.hasOwn(LIMIT_FIELDS, name) ? LIMIT_FIELDS[name] : undefined;
    if (!name || !field) throw new ExitError(EXIT.config, `--gate ${raw}: a limit and its number, e.g. taskWorks=10; limits: ${Object.keys(LIMIT_FIELDS).join(", ")}`);
    return [name, { [field]: Number(value) }];
  }));
}

/** Continues an eval that paused or that an infrastructure error ended: only its missing runs, on the same commit and pack, within a new budget. */
async function resumeEval(ctx: Ctx, id: string, o: EvalOptions): Promise<number | void> {
  const wrong = (Object.keys(START_ONLY) as (keyof typeof START_ONLY)[]).find((k) => o[k] !== undefined);
  if (wrong) throw new ExitError(EXIT.config, `${START_ONLY[wrong]} does not go with eval resume: the eval goes on as it was started, only its budget can change (--budget)`);
  const body: Record<string, unknown> = {};
  if (o.budget) body.budget = budgetOf(o.budget);
  if (o.dryRun) body.dryRun = true;
  const timeoutMs = minutes(o.timeout, 180) * 60_000;
  const org = await ctx.org();
  const e = await ctx.api().request<Eval>("POST", `/v1/orgs/${seg(org)}/evals/${seg(id)}/resume`, { body });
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
/** Why a queued eval does not start yet: its rule lists are fixed only after the analysis. */
const WAITS = "waiting for the analysis of the rules, at most 10 minutes";
const waits = (e: Eval) => e.status === "queued" && e.waitsForAnalysis === true;
const agentText = (e: Eval) => (e.harness || e.model ? ` with ${agentLabel(e)}` : "");

async function startEval(ctx: Ctx, skill: string, o: EvalOptions): Promise<number | void> {
  const body: Record<string, unknown> = {};
  if (o.version) body.version = parseCandidate(o.version, "--version");
  if (o.against) body.against = parseAgainst(o.against);
  // a preview is always compared with the latest version when the eval starts (the API says the same)
  if (typeof body.version === "string" && o.against) throw new ExitError(EXIT.config, "--against does not go with a preview: it is compared with the latest version when the eval starts");
  if (o.limit) body.limit = count(o.limit, "--limit", "a positive number of tasks");
  if (o.runs) {
    const n = count(o.runs, "--runs", "1 to 20 runs of each task", 1, 20);
    // the gate needs 3 runs per task; fewer is for a trial with --limit (the API says the same)
    if (n < 3 && !body.limit) throw new ExitError(EXIT.config, "--runs below 3 is only for a trial run: add --limit <tasks>");
    body.runs = n;
  }
  if (o.harness) {
    if (!HARNESSES.includes(o.harness)) throw new ExitError(EXIT.config, `--harness: ${HARNESSES.join(" or ")} (Claude models with claude-code, OpenAI models with codex)`);
    body.harness = o.harness;
  }
  if (o.model) body.model = o.model;
  if (o.budget) body.budget = budgetOf(o.budget);
  if (o.gate) body.gate = limitsOf(o.gate);
  if (o.dryRun) body.dryRun = true;
  // both versions run every task: none of the previous version's runs is taken from earlier evals
  if (o.fresh) body.reuse = false;
  if (o.skillStart) {
    if (o.skillStart !== "explicit" && o.skillStart !== "natural") throw new ExitError(EXIT.config, "--skill-start: explicit (every run is told to use the skill) or natural (the agent chooses)");
    body.skillStart = o.skillStart;
  }
  const timeoutMs = minutes(o.timeout, 180) * 60_000;
  const org = await ctx.org();
  const api = ctx.api();
  const e = await api.request<Eval>("POST", `/v1/orgs/${seg(org)}/skills/${seg(skill)}/evals`, {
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
    path: `/v1/orgs/${seg(org)}/evals/${seg(e.id)}`,
    terminal: TERMINAL,
    timeoutMs,
    onTimeout: e.reverify ? `check orcanaut status --eval ${e.id}` : `the eval goes on in the cloud: orcanaut status ${e.skill}`,
    statusLine: (s) => (TERMINAL.includes(s.status) ? endedText(s.status, s.progress) : waits(s) ? `status: ${s.status}, ${WAITS}` : `status: ${s.status}${s.progress ? ` ${progressText(s.progress)}` : ""}`.trim()),
    names: versionNames(e),
  });
  if (json) ctx.json(final);
  else {
    await provenance(ctx, org, final);
    // a plugin's result per skill is in the report; without it the result is still complete
    const report = final.status === "done" && final.summary?.skills
      ? await ctx.api().request<unknown>("GET", `/v1/orgs/${seg(org)}/evals/${seg(final.id)}/report`).catch(() => undefined) : undefined;
    for (const line of evalResult(final, report)) ctx.out(line);
  }
  return evalExitCode(final);
}

/** A missing source must never hide the new result or change its exit code. */
async function provenance(ctx: Ctx, org: string, e: Eval) {
  if (Array.isArray(e.reverifiedBy)) for (const id of e.reverifiedBy) ctx.out(`Reverified by: orcanaut status --eval ${id}`);
  const r = e.reverify;
  if (!r) return;
  ctx.out(`Reverification of ${r.sourceEvalId}, task set ${r.previousPackNumber} → ${r.packNumber}. ${r.runs} archived runs, no new agents.`);
  const path = "/v1/orgs/" + seg(org) + "/evals/";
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

export async function status(ctx: Ctx, skill: string | undefined, o: { eval?: string; limit?: string; json?: boolean }) {
  const org = await ctx.org();
  const api = ctx.api();
  if (o.eval) {
    const e = await api.request<Eval>("GET", `/v1/orgs/${seg(org)}/evals/${seg(o.eval)}`);
    if (o.json) return ctx.json(e);
    ctx.out(`Eval ${e.id}: ${e.skill} ${versionLabel(e)} on ${e.project}`);
    await provenance(ctx, org, e);
    if (!e.reverify && (e.harness || e.model)) ctx.out(`Agent: ${agentLabel(e)}`);
    const box = sandboxOf(e);
    if (box) ctx.out(`Sandbox: ${sandboxLabel(box)}`);
    // a finished eval's progress is its last message ("Storing the report"): not shown
    const retry = e.resumes && e.status === "queued";
    const live = !retry && !TERMINAL.includes(e.status) && e.progress && Object.keys(e.progress).length;
    ctx.out(`Status: ${e.status}${waits(e) ? ` (${WAITS})` : live ? ` (${progressText(e.progress)})` : ""}`);
    if (!retry) for (const l of phaseLines(e.phases, versionNames(e))) ctx.out(l);
    if (TERMINAL.includes(e.status)) for (const l of evalResult(e)) ctx.out(l);
    else if (e.webUrl) ctx.out(e.webUrl);
    return;
  }
  const limit = o.limit ? count(o.limit, "--limit", "1 to 200 evals", 1, 200) : 10;
  const path = skill ? `/v1/orgs/${seg(org)}/skills/${seg(skill)}/evals` : `/v1/orgs/${seg(org)}/evals`;
  const page = await api.request<{ items: Eval[] }>("GET", path, { query: { limit } });
  if (o.json) return ctx.json(page.items);
  if (!page.items.length) return ctx.out(skill ? `No evals of ${skill} yet. Start one: orcanaut eval ${skill}` : "No evals yet.");
  ctx.out(table(["EVAL", "SKILL", "VERSIONS", "PROJECT", "STATUS", "PROGRESS", "VERDICT", "CREATED"],
    page.items.map((e) => {
      const live = !TERMINAL.includes(e.status) && !(e.resumes && e.status === "queued");
      return [e.reverify ? `${e.id} (reverified)` : e.id, e.skill, versionLabel(e), e.project, e.status, live ? currentPhase(e.phases) || progressText(e.progress) : "",
        e.summary?.reliability ? `WARNING ${verdictWord(e.verdict)}` : verdictWord(e.verdict), e.createdAt.slice(0, 16).replace("T", " ")];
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
    const page = await api.request<{ items: Eval[] }>("GET", `/v1/orgs/${seg(org)}/skills/${seg(skill)}/evals`, { query: { version: n, status: "done", limit: 1 } });
    e = page.items[0];
    if (!e) throw new ExitError(EXIT.config, `No finished eval of ${skill}${n === undefined ? "" : typeof n === "number" ? ` v${n}` : ` ${n}`} yet: orcanaut status ${skill}`);
    id = e.id;
  }
  const r = await api.request<unknown>("GET", `/v1/orgs/${seg(org)}/evals/${seg(id)}/report`);
  if (o.skill) {
    // the versions as the web names them: vN or "preview", and the previous version or "without skill"
    e ??= o.json ? undefined : await api.request<Eval>("GET", `/v1/orgs/${seg(org)}/evals/${seg(id)}`);
    return reportSkill(ctx, r, o.skill, id, !!o.json, e ? versionNames(e) : {});
  }
  if (o.json) return ctx.json(r);
  e ??= await api.request<Eval>("GET", `/v1/orgs/${seg(org)}/evals/${seg(id)}`);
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
