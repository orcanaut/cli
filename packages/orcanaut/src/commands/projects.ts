// project list | check | link. Projects are created on the web (picking a repository needs the
// GitHub App); the CLI links an existing one to a repository.
import { seg } from "../api.js";
import { minutes } from "../args.js";
import type { Ctx } from "../context.js";
import { EXIT, ExitError } from "../errors.js";
import { table, usd, webUrl } from "../format.js";
import type { Project, ProjectCheck } from "../types.js";

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;

function checkRepo(repo: string) {
  if (!REPO_RE.test(repo)) throw new ExitError(EXIT.config, `"${repo}" is not owner/repo`);
}

const checkWord = (k: ProjectCheck | null) => (!k ? "-" : k.status !== "done" ? k.status : (k.missing?.length ?? 0) > 0 || k.results?.some((r) => !r.ok) ? "needs work" : "ok");

export async function projectList(ctx: Ctx, o: { json?: boolean }) {
  const org = await ctx.org();
  const items = await ctx.api().all<Project>(`/v1/orgs/${seg(org)}/projects`);
  if (o.json) return ctx.json(items);
  if (!items.length) return ctx.out(`No projects in ${org}. Create one on the web: ${webUrl(`${seg(org)}/projects`)}`);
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

export async function projectLink(ctx: Ctx, repoArg: string | undefined, o: { project?: string; json?: boolean }) {
  const repo = repoArg ?? ctx.gitRepo();
  if (!repo) throw new ExitError(EXIT.config, "Name the repository: orcanaut project link <owner/repo> (this folder has no GitHub remote origin)");
  checkRepo(repo);
  const org = await ctx.org();
  if (!o.project && !ctx.deps.env.ORCANAUT_PROJECT) throw new ExitError(EXIT.config, "Name the project to link: --project <name>");
  const project = await ctx.project(org, o.project);
  const p = await ctx.api().request<Project>("PUT", `/v1/orgs/${seg(org)}/projects/${seg(project)}/repo`, { body: { repo } });
  if (o.json) return ctx.json(p);
  ctx.out(`Project ${p.name} is linked to ${p.repo?.fullName ?? repo}; its eval history stays. A new repo check is ${p.latestCheck?.status ?? "queued"}.`);
}
