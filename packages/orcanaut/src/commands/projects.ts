// project add | list | check | repo set.
import { seg } from "../api.js";
import { minutes } from "../args.js";
import type { Ctx } from "../context.js";
import { EXIT, ExitError } from "../errors.js";
import { table, usd } from "../format.js";
import type { Project, ProjectCheck } from "../types.js";

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;

function checkRepo(repo: string) {
  if (!REPO_RE.test(repo)) throw new ExitError(EXIT.config, `"${repo}" is not owner/repo`);
}

const checkWord = (k: ProjectCheck | null) => (!k ? "-" : k.status !== "done" ? k.status : (k.missing?.length ?? 0) > 0 || k.results?.some((r) => !r.ok) ? "needs work" : "ok");

export async function projectAdd(ctx: Ctx, name: string | undefined, o: { repo?: string; wait?: boolean; timeout?: string; json?: boolean }) {
  const org = await ctx.org();
  const repo = o.repo ?? ctx.gitRepo();
  if (!repo) throw new ExitError(EXIT.config, "Pass --repo owner/repo (this folder has no GitHub remote origin)");
  checkRepo(repo);
  const p = await ctx.api().request<Project>("POST", `/v1/orgs/${seg(org)}/projects`, { body: { repo, ...(name ? { name } : {}) } });
  if (!o.json) {
    ctx.out(`Project ${p.name} added for ${p.repo?.fullName ?? repo}${p.repo?.defaultBranch ? ` (branch ${p.repo.defaultBranch})` : ""}.`);
    if (p.evalBudgetUsd == null) ctx.out("Set its eval budget on the web (Project settings) before running evals.");
  }
  const check = p.latestCheck;
  if (o.wait && check) {
    const k = await waitCheck(ctx, org, p.name, check, o.timeout);
    if (o.json) return ctx.json({ ...p, latestCheck: k });
    return checkExit(ctx, k);
  }
  if (o.json) return ctx.json(p);
  if (check) ctx.out(`A repo check is ${check.status}: orcanaut project check --project ${p.name} --wait`);
}

export async function projectList(ctx: Ctx, o: { json?: boolean }) {
  const org = await ctx.org();
  const items = await ctx.api().all<Project>(`/v1/orgs/${seg(org)}/projects`);
  if (o.json) return ctx.json(items);
  if (!items.length) return ctx.out(`No projects in ${org}. Add one: orcanaut project add`);
  ctx.out(table(["NAME", "REPO", "REPO STATUS", "CHECK", "BUDGET"],
    items.map((p) => [p.default ? `${p.name} (default)` : p.name, p.repo?.fullName ?? "-", p.repo ? p.repoStatus : "no repo yet", checkWord(p.latestCheck), usd(p.evalBudgetUsd)])));
}

export async function projectCheck(ctx: Ctx, o: { project?: string; wait?: boolean; timeout?: string; json?: boolean }) {
  const org = await ctx.org();
  const project = await ctx.project(org, o.project);
  const k = await ctx.api().request<ProjectCheck>("POST", `/v1/orgs/${seg(org)}/projects/${seg(project)}/checks`);
  if (!o.wait) {
    if (o.json) return ctx.json(k);
    return ctx.out(`Check ${k.id} of ${project} is ${k.status}. Follow it: orcanaut project check --project ${project} --wait`);
  }
  const done = await waitCheck(ctx, org, project, k, o.timeout);
  if (o.json) {
    ctx.json(done);
    return checkExit(ctx, done, true);
  }
  return checkExit(ctx, done);
}

async function waitCheck(ctx: Ctx, org: string, project: string, k: ProjectCheck, timeout?: string): Promise<ProjectCheck> {
  const limit = ctx.now() + minutes(timeout, 15) * 60_000;
  let last = k.status;
  ctx.info(`Check ${k.id}: ${k.status}`);
  while (k.status === "queued" || k.status === "running") {
    if (ctx.now() > limit) throw new ExitError(EXIT.infra, `Timed out waiting for check ${k.id}; it goes on in the cloud: orcanaut project list`);
    await ctx.sleep(3000);
    k = await ctx.api().request<ProjectCheck>("GET", `/v1/orgs/${seg(org)}/projects/${seg(project)}/checks/${seg(k.id)}`);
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

export async function projectRepoSet(ctx: Ctx, repo: string, o: { project?: string; json?: boolean }) {
  checkRepo(repo);
  const org = await ctx.org();
  if (!o.project && !ctx.deps.env.ORCANAUT_PROJECT) throw new ExitError(EXIT.config, "Name the project whose repo changes: --project <name>");
  const project = await ctx.project(org, o.project);
  const p = await ctx.api().request<Project>("PUT", `/v1/orgs/${seg(org)}/projects/${seg(project)}/repo`, { body: { repo } });
  if (o.json) return ctx.json(p);
  ctx.out(`Project ${p.name} now uses ${p.repo?.fullName ?? repo}; its eval history stays. A new repo check is ${p.latestCheck?.status ?? "queued"}.`);
}
