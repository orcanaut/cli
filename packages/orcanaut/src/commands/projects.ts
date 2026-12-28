// project list | check | link | use | settings get|set|unset. Projects are created on the web (picking a repository needs the
// GitHub App); the CLI links an existing one to a repository.
import { seg } from "../api.js";
import { minutes } from "../args.js";
import type { Ctx } from "../context.js";
import { EXIT, ExitError } from "../errors.js";
import { table, usd, webUrl } from "../format.js";
import type { Project, ProjectCheck, ProjectSettings } from "../types.js";
import { bundledSettingsSchema, RENAMED_SETTINGS_KEYS, SETTINGS_SCHEMA_URL, unitAt, validateSettings, withUnit, type JsonSchema } from "../settings-schema.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;

function checkRepo(repo: string) {
  if (!REPO_RE.test(repo)) throw new ExitError(EXIT.config, `"${repo}" is not owner/repo`);
}

const checkWord = (k: ProjectCheck | null) => (!k ? "-" : k.status !== "done" ? k.status : (k.missing?.length ?? 0) > 0 || k.results?.some((r) => !r.ok) ? "needs work" : "ok");

export async function projectList(ctx: Ctx, o: { json?: boolean }) {
  const org = await ctx.org();
  const items = await ctx.api().all<Project>(`/v2/orgs/${seg(org)}/projects`);
  if (o.json) return ctx.json(items);
  if (!items.length) return ctx.out(`No projects in ${org}. Create one on the web: ${webUrl(`${seg(org)}/projects`)}`);
  ctx.out(table(["NAME", "REPO", "REPO STATUS", "CHECK", "BUDGET"],
    items.map((p) => [p.default ? `${p.name} (default)` : p.name, p.repo?.fullName ?? "-", p.repo ? p.repoStatus : "no repo yet", checkWord(p.latestCheck), usd(p.evalBudget)])));
}

export async function projectCheck(ctx: Ctx, o: { project?: string; wait?: boolean; timeout?: string; json?: boolean }) {
  const timeoutMs = minutes(o.timeout, 15) * 60_000; // before the check starts: a bad value starts nothing
  const org = await ctx.org();
  const project = await ctx.project(org, o.project);
  const k = await ctx.api().request<ProjectCheck>("POST", `/v2/orgs/${seg(org)}/projects/${seg(project)}/checks`);
  if (!o.wait) {
    if (o.json) return ctx.json(k);
    return ctx.out(`Check ${k.id} of ${project} is ${k.status}. See its result: orcanaut project list, or ${webUrl(`${seg(org)}/projects/${seg(project)}`)}`);
  }
  const done = await waitCheck(ctx, org, project, k, timeoutMs);
  if (o.json) {
    ctx.json(done);
    return checkExit(ctx, done, true);
  }
  return checkExit(ctx, done);
}

async function waitCheck(ctx: Ctx, org: string, project: string, k: ProjectCheck, timeoutMs: number): Promise<ProjectCheck> {
  const limit = ctx.now() + timeoutMs;
  let last = k.status;
  ctx.info(`Check ${k.id}: ${k.status}`);
  while (k.status === "queued" || k.status === "running") {
    const expired = new ExitError(EXIT.infra, `Timed out waiting for check ${k.id}; it goes on in the cloud: orcanaut project list`);
    const remaining = limit - ctx.now();
    if (remaining <= 0) throw expired;
    await ctx.sleep(Math.min(3000, remaining));
    const readMs = limit - ctx.now();
    if (readMs <= 0) throw expired;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(expired), readMs);
    try {
      k = await ctx.api().request<ProjectCheck>("GET", `/v2/orgs/${seg(org)}/projects/${seg(project)}/checks/${seg(k.id)}`, { signal: ac.signal });
    } finally {
      clearTimeout(timer);
    }
    if (k.status !== last) ctx.info(`Check ${k.id}: ${k.status}`);
    last = k.status;
  }
  return k;
}

/** Prints a finished check and returns its exit code: 0 ok, 3 something to fix, 4 the check failed to run. */
function checkExit(ctx: Ctx, k: ProjectCheck, quiet = false): number {
  const lines: string[] = [];
  for (const r of k.results ?? []) lines.push(`${r.ok ? "ok  " : "FAIL"} ${r.step}${r.message ? `: ${r.message}` : ""}`);
  if (k.missing?.length) lines.push(`Missing: ${k.missing.join(", ")}`);
  if (typeof k.testsPassed === "number") lines.push(`Tests passed at ${k.commit?.slice(0, 7) ?? "HEAD"}: ${k.testsPassed}`);
  if (!quiet) for (const l of lines) ctx.out(l);
  if (k.status === "error") return EXIT.infra;
  return k.results?.some((r) => !r.ok) || k.missing?.length ? EXIT.config : EXIT.ok;
}

export async function projectLink(ctx: Ctx, repoArg: string | undefined, o: { project?: string; json?: boolean }) {
  const repo = repoArg ?? ctx.gitRepo();
  if (!repo) throw new ExitError(EXIT.config, "Name the repository: orcanaut project link <owner/repo> (this folder has no GitHub remote origin)");
  checkRepo(repo);
  const org = await ctx.org();
  if (!o.project && !ctx.deps.env.ORCANAUT_PROJECT && !ctx.chosenProject(org)) throw new ExitError(EXIT.config, "Name the project to link: --project <name> (or choose one with `orcanaut project use <name>`)");
  const project = await ctx.project(org, o.project);
  const p = await ctx.api().request<Project>("PUT", `/v2/orgs/${seg(org)}/projects/${seg(project)}/repo`, { body: { repo } });
  if (o.json) return ctx.json(p);
  ctx.out(`Project ${p.name} is linked to ${p.repo?.fullName ?? repo}; its eval history stays. A new repo check is ${p.latestCheck?.status ?? "queued"}.`);
}

export async function projectUse(ctx: Ctx, name: string) {
  const org = await ctx.org();
  const p = await ctx.api().request<Project>("GET", `/v2/orgs/${seg(org)}/projects/${seg(name)}`);
  const settings = ctx.store.settings();
  ctx.store.saveSettings({ ...settings, projects: { ...settings.projects, [org]: p.name } });
  ctx.out(`Using project ${p.name} in ${org}${p.repo ? ` (${p.repo.fullName})` : " (no repository yet)"}.`);
}

// Project settings: the eval budget is a field of the project (PATCH …/projects/:project); everything
// else is the versioned settings document (GET/PUT …/settings with If-Match), addressed by dotted keys
// such as `taskSets.target`, `taskSets.<skill>.difficulty` or `taskSets.calibration.runs`.

/** Keys for the project's eval budget in USD (not part of the settings document). */
const BUDGET_KEYS = new Set(["evalBudget", "budget"]);
/** A project without its own budget. */
const NO_BUDGET = "not set (the plan's default applies)";
/** The eval budget's name before 18 Dec 2026 (no unit in a key's name since then). */
const OLD_BUDGET_KEY = "evalBudgetUsd";

/** A renamed key (budgetUsd, memoryMb, maxIncreasePct) anywhere in a dotted key: the error names the new key. */
export function refuseRenamed(key: string) {
  if (key === OLD_BUDGET_KEY) throw new ExitError(EXIT.config, `${key} was renamed: use evalBudget (USD), e.g. orcanaut project settings set evalBudget 5`);
  const parts = key.split(".");
  const i = parts.findIndex((p) => RENAMED_SETTINGS_KEYS[p]);
  if (i >= 0) {
    const r = RENAMED_SETTINGS_KEYS[parts[i]!]!;
    const to = [...parts.slice(0, i), r.to, ...parts.slice(i + 1)].join(".");
    throw new ExitError(EXIT.config, `${key} was renamed: use ${to} (${r.unit})`);
  }
}

/** A settings value with its unit (from the schema's title): $5, 8 GB, 20%, 5 points. */
export const showAt = (key: string, v: Json) => withUnit(v, unitAt(key.split(".")));
/** Fields the API adds to the settings document; not settings. */
const META = ["version", "createdAt", "createdBy"] as const;

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type Doc = { [k: string]: Json };

export function keyPath(key: string): string[] {
  const parts = key.split(".");
  if (parts.some((p) => !p) || META.includes(parts[0] as (typeof META)[number])) throw new ExitError(EXIT.config, `"${key}" is not a settings key (e.g. taskSets.target, taskSets.<skill>.difficulty)`);
  return parts;
}

/** A value as typed: JSON when it parses (numbers, true/false, null, objects, arrays), else the text. */
export function parseValue(raw: string): Json {
  try {
    return JSON.parse(raw) as Json;
  } catch {
    return raw;
  }
}

const isObj = (v: Json | undefined): v is Doc => typeof v === "object" && v !== null && !Array.isArray(v);

export function getAt(doc: Doc, path: string[]): Json | undefined {
  let cur: Json | undefined = doc;
  for (const k of path) cur = isObj(cur) ? cur[k] : undefined;
  return cur;
}

export function setAt(doc: Doc, path: string[], value: Json | undefined) {
  let cur = doc;
  for (const k of path.slice(0, -1)) {
    if (!isObj(cur[k])) {
      if (value === undefined) return;
      cur[k] = {};
    }
    cur = cur[k] as Doc;
  }
  const last = path.at(-1)!;
  if (value === undefined) delete cur[last];
  else cur[last] = value;
}

/** Dotted `key = value` lines of a settings document (arrays stay whole). */
export function flatten(doc: Doc, prefix = ""): [string, Json][] {
  return Object.entries(doc).flatMap(([k, v]) => (isObj(v) && Object.keys(v).length ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v] as [string, Json]]));
}


async function readSettings(ctx: Ctx, org: string, project: string) {
  const r = await ctx.api().send<ProjectSettings>("GET", `/v2/orgs/${seg(org)}/projects/${seg(project)}/settings`);
  const doc = { ...r.data } as Doc;
  for (const m of META) delete doc[m];
  return { doc, version: r.data.version, etag: r.headers.get("etag") ?? `"${r.data.version}"` };
}

export async function settingsGet(ctx: Ctx, key: string | undefined, o: { project?: string; json?: boolean }) {
  const org = await ctx.org();
  const project = await ctx.project(org, o.project);
  const base = `/v2/orgs/${seg(org)}/projects/${seg(project)}`;
  if (key) key = currentKey(key);
  if (key) refuseRenamed(key);
  if (key && BUDGET_KEYS.has(key)) {
    const p = await ctx.api().request<Project>("GET", base);
    if (o.json) return ctx.json(p.evalBudget);
    return ctx.out(p.evalBudget == null ? NO_BUDGET : usd(p.evalBudget));
  }
  const [p, s] = await Promise.all([ctx.api().request<Project>("GET", base), readSettings(ctx, org, project)]);
  if (key) {
    const v = getAt(s.doc, keyPath(key));
    if (v === undefined) throw new ExitError(EXIT.config, `${key} is not set in the settings of ${project} (v${s.version})`);
    return o.json ? ctx.json(v) : ctx.out(showAt(key, v));
  }
  if (o.json) return ctx.json({ project, evalBudget: p.evalBudget, version: s.version, settings: s.doc });
  ctx.info(`Settings of ${project}, version ${s.version} (schema: ${SETTINGS_SCHEMA_URL}; add "$schema" to a settings file for editor help)`);
  const rows: string[][] = [["evalBudget", p.evalBudget == null ? NO_BUDGET : usd(p.evalBudget)], ...flatten(s.doc).map(([k, v]) => [k, showAt(k, v)])];
  ctx.out(table(["KEY", "VALUE"], rows));
}

export async function settingsSet(ctx: Ctx, key: string, raw: string, o: { project?: string; json?: boolean }) {
  return changeSetting(ctx, key, parseValue(raw), o);
}

export async function settingsUnset(ctx: Ctx, key: string, o: { project?: string; json?: boolean }) {
  return changeSetting(ctx, key, undefined, o);
}

function currentKey(key: string) {
  return key.replace(/^packs(?=\.|$)/, "taskSets");
}

async function changeSetting(ctx: Ctx, key: string, value: Json | undefined, o: { project?: string; json?: boolean }) {
  key = currentKey(key);
  refuseRenamed(key);
  const path = BUDGET_KEYS.has(key) ? null : keyPath(key);
  if (!path && value !== undefined && value !== null && (typeof value !== "number" || !Number.isFinite(value) || value < 0.0001)) throw new ExitError(EXIT.config, `${key}: at least 0.0001 US dollars, or null to unset`);
  const org = await ctx.org();
  const project = await ctx.project(org, o.project);
  const base = `/v2/orgs/${seg(org)}/projects/${seg(project)}`;
  if (!path) {
    const p = await ctx.api().request<Project>("PATCH", base, { body: { evalBudget: value ?? null } });
    if (o.json) return ctx.json(p);
    return ctx.out(`Eval budget of ${p.name}: ${p.evalBudget == null ? NO_BUDGET : usd(p.evalBudget)}.`);
  }
  const s = await readSettings(ctx, org, project);
  if (value === undefined && getAt(s.doc, path) === undefined) {
    if (o.json) return ctx.json({ ...s.doc, version: s.version });
    return ctx.out(`${key} is not set in ${project}; nothing changed.`);
  }
  setAt(s.doc, path, value);
  const saved = await ctx.api().request<ProjectSettings>("PUT", `${base}/settings`, { body: s.doc, headers: { "if-match": s.etag } });
  if (o.json) return ctx.json(saved);
  ctx.out(value === undefined
    ? `Removed ${key} from the settings of ${project} (version ${saved.version}).`
    : `Set ${key} = ${showAt(key, value)} in the settings of ${project} (version ${saved.version}).`);
}

/**
 * Checks a settings document against the project settings' JSON Schema: a file (JSON), or without one the project's
 * current settings. The schema is the API's (GET /v2/schemas/project-settings, no sign-in) unless --offline or the
 * API cannot be reached; then the one bundled with this CLI version.
 */
export async function settingsValidate(ctx: Ctx, file: string | undefined, o: { project?: string; offline?: boolean; json?: boolean }) {
  let doc: unknown, source: string;
  if (file) {
    let text: string;
    try { text = readFileSync(resolve(ctx.deps.cwd, file), "utf8"); } catch (e) { throw new ExitError(EXIT.config, `Cannot read ${file}: ${(e as Error).message}`); }
    try { doc = JSON.parse(text); } catch (e) { throw new ExitError(EXIT.config, `${file} is not valid JSON: ${(e as Error).message}`); }
    if (doc && typeof doc === "object" && !Array.isArray(doc) && Object.hasOwn(doc, "packs")) {
      if (Object.hasOwn(doc, "taskSets")) throw new ExitError(EXIT.config, "Duplicate task settings. Merge them under taskSets.");
      const { packs: taskSets, ...other } = doc as Record<string, unknown>;
      doc = { ...other, taskSets };
    }
    source = file;
  } else {
    const org = await ctx.org();
    const project = await ctx.project(org, o.project);
    const s = await readSettings(ctx, org, project);
    doc = s.doc;
    source = `the settings of ${project} (version ${s.version})`;
  }
  let schema: JsonSchema = bundledSettingsSchema(), from = `bundled with orcanaut ${ctx.deps.version}`;
  if (!o.offline) {
    try {
      schema = await ctx.api(null).request<JsonSchema>("GET", "/v2/schemas/project-settings", { anonymous: true });
      from = "the API";
    } catch {
      ctx.info(`The API's schema could not be read; using the one bundled with orcanaut ${ctx.deps.version}.`);
    }
  }
  const issues = doc && typeof doc === "object" && !Array.isArray(doc) ? validateSettings(doc, schema) : [{ path: "(settings)", message: "the settings are a JSON object" }];
  if (o.json) {
    ctx.json({ valid: issues.length === 0, source, schema: { id: schema.$id ?? SETTINGS_SCHEMA_URL, from }, issues });
    return issues.length ? EXIT.config : undefined;
  }
  if (!issues.length) {
    ctx.out(`${source}: valid (project settings ${schema.$id ?? SETTINGS_SCHEMA_URL}, schema from ${from}).`);
    return undefined;
  }
  ctx.out(`${source}: ${issues.length} problem${issues.length === 1 ? "" : "s"} (schema from ${from}):`);
  for (const i of issues) ctx.out(`  ${i.path}: ${i.message}`);
  return EXIT.config;
}
