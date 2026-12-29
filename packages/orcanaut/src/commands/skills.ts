// push, skill assign | list | show | diff.
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { seg } from "../api.js";
import { versionParam } from "../args.js";
import type { Ctx } from "../context.js";
import { ApiError, EXIT, ExitError, exitCodeOf } from "../errors.js";
import { hostile, table } from "../format.js";
import { checkFolder, leftOutHeader, MAX_COMPRESSED, readFolder, tarGz, UPLOAD_KINDS, type UploadKind } from "../skill.js";
import { inPullRequestJob, pullRequestOf } from "../pull-request.js";
import { LintError, formatIssue } from "../skill-lint.js";
import type { AnalysisAnswer, FileCheck, SkillLint, PreviewPushResult, PluginInfo, PreviewResult, PushResult, SecretFinding, Skill, SkillContents, SkillDiff, SkillFile, SkillFiles, SkillVersion } from "../types.js";

interface PushOptions { name?: string; project?: string; kind?: string; preview?: boolean; wait?: boolean; json?: boolean }
/** Orcanaut ends an analysis after 10 minutes; a little longer, so its own end is seen. */
const ANALYSIS_WAIT_MS = 10.5 * 60_000;


/** The parts the API found in a plugin, one per line. */
function contentsLines(c: SkillContents, shared: PluginInfo["sharedFiles"] = []): string[] {
  const names = (xs: string[]) => xs.join(", ");
  const lines = [`Plugin manifest: ${c.manifest ?? "-"}`, `Skills (${c.skills.length}): ${names(c.skills.map((k) => k.name ?? k.path))}`];
  if (c.agents.length) lines.push(`Agents (${c.agents.length}): ${names(c.agents)}`);
  if (c.commands.length) lines.push(`Commands (${c.commands.length}): ${names(c.commands)}`);
  if (c.hooks.length) lines.push(`Hooks: ${names(c.hooks)}`);
  if (c.mcpServers.length) lines.push(`MCP servers (${c.mcpServers.length}): ${names(c.mcpServers)}`);
  if (c.other.length) lines.push(`Other parts: ${names(c.other)}`);
  if (shared.length) lines.push(`Shared files (${shared.length}): ${names(shared.map((f) => f.path))}`);
  return lines;
}

const listed = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** What changed in a plugin against the version it is compared with, and its skills no task tests. */
function changesLines(p: PluginInfo, label: string): string[] {
  const c = p.changes, rows: [string, string][] = [];
  for (const s of c?.skills ?? []) if (s.change) rows.push([s.name, s.change === "added" ? "new" : s.change]);
  for (const name of c?.removedSkills ?? []) rows.push([name, "removed"]);
  for (const f of c?.sharedFiles ?? []) rows.push([f.path, `${f.change}, used by ${listed(f.skills)}`]);
  for (const f of c?.pluginFiles ?? []) rows.push([f.path, f.change]);
  const width = Math.max(0, ...rows.map(([name]) => name.length));
  return [...(rows.length ? [`Changed in ${label}${p.from ? ` since v${p.from}` : ""}:`, ...rows.map(([name, what]) => `  ${name.padEnd(width)}  ${what}`)] : []),
    ...(p.noTasks.length ? [`No tasks: ${p.noTasks.join(", ")}`] : [])];
}

/** Likely secrets the API found: where and what kind; the value is never sent back. */
function secretLines(found: SecretFinding[] | null | undefined, preview = false): string[] {
  if (!found?.length) return [];
  return [
    ...found.map((f) => `warning: likely a secret (${f.kind.replaceAll("_", " ")}) in ${f.path}${f.line ? `:${f.line}` : ""}`),
    `Every member of the organization can read this ${preview ? "preview" : "version, and it cannot be published to the Skill Registry"}. Replace the key where it was issued, remove it from the skill and push again.`,
  ];
}

/** The serious findings in the pushed files that no admin accepted. Titles and paths can come from the skill. */
function findingLines(check: FileCheck | null | undefined): string[] {
  if (check?.status === "failed") return ["warning: the security check of the files did not finish"];
  const open = (check?.findings ?? []).filter((f) => f.level === "serious" && !f.accepted);
  if (!open.length) return [];
  return [
    ...open.map((f) => `warning: serious security finding in ${hostile(f.path)}${f.line ? `:${f.line}` : ""}: ${hostile(f.title)}${f.state === "same" && check!.previous ? ` (also in v${check!.previous})` : ""}`),
    `Read ${open.length === 1 ? "that file" : "those files"} before anyone uses this skill.`,
  ];
}

/** `--kind`: required, no default (owner, 22 Dec 2026): say what the folder is. */
function kindOf(o: { kind?: string }): UploadKind {
  if (!o.kind) throw new ExitError(EXIT.config, `--kind is required: --kind skill (SKILL.md at the top) or --kind plugin (a manifest and its skills)`);
  if (!UPLOAD_KINDS.includes(o.kind as UploadKind)) throw new ExitError(EXIT.config, `--kind: one of ${UPLOAD_KINDS.join(", ")}`);
  return o.kind as UploadKind;
}

/**
 * The lint of a push without the push: only for who is signed in (owner, 29 Dec 2026), and nothing of the folder is
 * sent. Exit code 1 when a skill breaks the specification; 3 when the folder cannot be checked at all.
 */
export async function validate(ctx: Ctx, dir: string, o: { kind?: string; json?: boolean }): Promise<number> {
  const kind = kindOf(o);
  await ctx.requireSignIn();
  try {
    const { lint } = checkFolder(resolve(ctx.deps.cwd, dir), kind);
    if (o.json) ctx.json({ ok: true, errors: [], lint });
    else ctx.out([...lint.issues.map(formatIssue), `Valid: ${lint.checked} skill${lint.checked === 1 ? "" : "s"} checked`].join("\n"));
    return EXIT.ok;
  } catch (e) {
    const lint = e instanceof LintError ? e.lint : undefined;
    if (o.json) ctx.json({ ok: false, errors: [(e as Error).message.split("\n")[0]], lint });
    else if (lint) ctx.out((e as Error).message);
    else throw e;
    return lint ? EXIT.fail : exitCodeOf(e);
  }
}

export async function push(ctx: Ctx, dir: string, o: PushOptions) {
  let local: SkillLint | undefined;
  try {
    const { kind, folder } = prepare(ctx, dir, o);
    local = folder.lint;
    if (!o.json) for (const issue of local.issues) ctx.info(formatIssue(issue));
    return await upload(ctx, folder, kind, o);
  } catch (e) {
    const server = e instanceof ApiError && e.apiCode === "validation_failed" ? e.details?.lint as SkillLint | undefined : undefined;
    const lint = e instanceof LintError ? e.lint : mergeLint(local, server);
    if (o.json) {
      const errors = e instanceof LintError ? [e.message.split("\n")[0]] : [(e as Error).message];
      ctx.json({ ok: false, errors, lint });
      return exitCodeOf(e);
    }
    if (server) for (const issue of additionalIssues(local, server)) ctx.info(formatIssue(issue));
    throw e;
  }
}

// Only the CLI knows the actual folder name. Keep the version's stored result intact.
function additionalIssues(local: SkillLint | undefined, server?: SkillLint | null) {
  return (server?.issues ?? []).filter(i => !local?.issues.some(l =>
    l.code === i.code && l.path === i.path && l.line === i.line && l.severity === i.severity));
}

function mergeLint(local: SkillLint | undefined, server?: SkillLint | null) {
  if (!local) return server;
  const issues = [...local.issues, ...additionalIssues(local, server)];
  issues.sort((a, b) => Number(a.severity === "warning") - Number(b.severity === "warning"));
  return { checked: server?.checked ?? local.checked, issues: issues.slice(0, 100) };
}

function prepare(ctx: Ctx, dir: string, o: PushOptions) {
  const kind = kindOf(o);
  if (o.preview && o.wait) throw new ExitError(EXIT.config, "--wait is for a version: the rules of a preview are found when an eval of it starts");
  return { kind, folder: readFolder(resolve(ctx.deps.cwd, dir), kind, o.name) };
}

async function upload(ctx: Ctx, s: ReturnType<typeof readFolder>, kind: UploadKind, o: PushOptions) {
  for (const w of s.warnings) ctx.info(`warning: ${w}`);
  if (s.ignored.length) {
    const shown = s.ignored.slice(0, 10).join(", ");
    ctx.info(`Left out (default ignore list, .gitignore, .orcanautignore): ${shown}${s.ignored.length > 10 ? `, and ${s.ignored.length - 10} more` : ""}`);
  }
  const org = await ctx.org();
  const api = ctx.api();
  const base = `/v2/orgs/${seg(org)}/skills/${seg(s.name)}`;
  if (o.preview) return pushPreview(ctx, s, kind, base, o);
  if (inPullRequestJob(ctx.deps.env)) {
    ctx.info("warning: this job runs for a pull request, and push makes a new version of the skill from it. To evaluate the pull request without a version, push with --preview (see the CI guide).");
  }

  let result: PushResult | undefined;
  if (!o.project) {
    // Ask first: an unchanged skill uploads nothing.
    const pre = await api.request<{ status: "unchanged" | "upload"; version?: SkillVersion; lint?: SkillLint | null; contents?: SkillContents | null; secrets?: SecretFinding[] | null; fileCheck?: FileCheck | null; registry?: PushResult["registry"]; registryStatus?: PushResult["registryStatus"] }>("POST", `${base}/versions/precheck`,
      { body: { sha256: s.sha256, kind } });
    if (pre.status === "unchanged" && pre.version) result = { status: "unchanged", version: pre.version, lint: pre.lint, contents: pre.contents, secrets: pre.secrets, fileCheck: pre.fileCheck, registry: pre.registry, registryStatus: pre.registryStatus };
  }
  if (!result) {
    const gz = gzipOf(s), leftOut = leftOutHeader(s.ignored);
    result = await api.request<PushResult>("POST", `${base}/versions`, {
      raw: gz,
      retry: true, // safe: the server replays the stored response for the same Idempotency-Key
      headers: {
        "content-type": "application/gzip",
        "idempotency-key": randomUUID(),
        "x-content-sha256": s.sha256,
        "x-source": "cli-push",
        "x-kind": kind,
        "x-folder": encodeURIComponent(s.folder),
        ...(leftOut ? { "x-left-out": leftOut } : {}),
        ...(o.project ? { "x-assign-project": o.project } : {}),
      },
    });
  }

  let skill = await api.request<Skill>("GET", base);
  if (!o.project && !o.json && ctx.deps.interactive) {
    // Without --project the API puts a new skill in the organization's default project. Offer (never
    // require) the project of the current repo instead, while the skill is in the default one.
    const repo = ctx.gitRepo();
    const project = repo ? await ctx.projectOfRepo(org, repo) : null;
    const movable = project && project !== skill.project
      && skill.project === (await api.request<{ defaultProject: string }>("GET", `/v2/orgs/${seg(org)}`)).defaultProject;
    if (movable && (await ctx.confirm(`Move ${s.name} from ${skill.project} to project ${project} (from git remote)?`))) {
      try {
        skill = await api.request<Skill>("PUT", `${base}/project`, { body: { project } });
      } catch (e) {
        // the push itself is done; only an admin moves a skill that has evals
        if (!(e instanceof ApiError) || e.status !== 403) throw e;
        ctx.info(`warning: ${s.name} stays in ${skill.project}: ${e.message}`);
      }
    }
  }

  for (const l of [...secretLines(result.secrets), ...findingLines(result.fileCheck)]) ctx.info(l);
  const server = result.lint ?? result.version.lint;
  const found = o.wait && result.analysis?.status !== "off" && (result.analysis || result.status === "unchanged") ? await analysisOf(ctx, `${base}/versions/${result.version.version}/analysis`) : null;
  // what the analysis found replaces what the push knew
  const analysis = found?.analysis ? { status: found.analysis.status, url: found.url, reason: found.analysis.reason, costUsd: found.analysis.costUsd, steps: found.analysis.steps, rules: found.rules } : result.analysis;
  if (o.json) return ctx.json({ ...result, ...(analysis === undefined ? {} : { analysis }), lint: mergeLint(s.lint, server), skill, ignored: s.ignored });
  for (const issue of additionalIssues(s.lint, server)) ctx.info(formatIssue(issue));
  const v = result.version;
  const what = kind === "plugin" ? "plugin " : "";
  if (result.status === "unchanged") ctx.out(`unchanged, ${what}${s.name} v${v.version}`);
  else ctx.out(`new version: ${what}${s.name} v${v.version}${v.parent ? ` (parent v${v.parent})` : ""}`);
  // The follow-up read (or interactive reassignment) can change which project supplies the gate.
  const registry = skill.registryStatus ?? result.registryStatus;
  if (kind !== "plugin" && registry && registry.status !== "unpublished") {
    ctx.out(`Skill Registry: ${registry.reason}`);
  } else if (!registry && result.registry) {
    ctx.out(`In the Skill Registry: connected agents get v${result.registry.version}.`);
  }
  if (found?.analysis) for (const l of analysisLines(found, s.name, kind, v.version)) (l.startsWith("warning: ") ? ctx.info(l) : ctx.out(l));
  else if (result.analysis && ["queued", "running"].includes(result.analysis.status)) ctx.out(`Analysis: running in the background: ${result.analysis.url}`);
  else for (const l of rulesLines(s.name, kind, v)) ctx.out(l);
  if (!found?.analysis && result.analysis?.status === "off") ctx.out(`Find Rules after a push is off for project ${skill.project}. To find the rules, click Analyze: ${result.analysis.url}`);
  if (result.previewResult) ctx.out(previewResultLine(result.previewResult, v));
  if (kind === "plugin") {
    if (result.contents) for (const l of contentsLines(result.contents, result.plugin?.sharedFiles)) ctx.out(l);
    if (result.plugin) for (const l of changesLines(result.plugin, `v${v.version}`)) ctx.out(l);
    // every skill has tasks: what an eval would run and cost is the next question
    if (result.plugin && !result.plugin.noTasks.length) ctx.out(`Next: orcanaut eval ${s.name} --dry-run`);
    else ctx.out(`Next: its task sets (orcanaut tasks instructions ${s.name} --kind plugin, then orcanaut tasks push), then orcanaut eval ${s.name}`);
  }
  ctx.out(`Project: ${skill.project}`);
  // a new skill nobody named a project for: say how to move it while that is still free
  if (!o.project && v.version === 1 && result.status !== "unchanged") ctx.out(`Another project: orcanaut skill assign ${s.name} --project <project>`);
}

/** `push --wait`: the analysis once it is over; the last state seen when it takes too long or cannot be read. The push is done either way. */
async function analysisOf(ctx: Ctx, path: string): Promise<AnalysisAnswer | null> {
  const until = ctx.now() + ANALYSIS_WAIT_MS;
  let seen: AnalysisAnswer | null = null, said = false;
  try {
    for (;;) {
      seen = await ctx.api().request<AnalysisAnswer>("GET", path);
      if (!seen.analysis || !["queued", "running"].includes(seen.analysis.status) || ctx.now() >= until) return seen;
      if (!said) ctx.info("Finding the skill's rules…");
      said = true;
      await ctx.sleep(3000);
    }
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null; // an older API
    ctx.info(`warning: the analysis could not be read: ${(e as Error).message}`);
    return seen;
  }
}

function analysisLines({ analysis: a, rules: r, url }: AnalysisAnswer, name: string, kind: string, version: number): string[] {
  if (a!.status === "queued" || a!.status === "running") return [`Analysis: still running: ${url}`];
  if (a!.status !== "done") return [`warning: ${r.source === "estimate" ? "the rules are an estimate" : "the rules were not analyzed"}: ${a!.error ?? "the analysis failed."}`, `Analysis: ${url}`];
  const first = r.new === r.total;
  const counts = [`${r.total} rule${r.total === 1 ? "" : "s"}`, !first && r.new ? `${r.new} new` : "", r.changed ? `${r.changed} changed` : "", r.withoutTask ? `${r.withoutTask} without a task` : ""].filter(Boolean).join(", ");
  return [`Analysis: ${counts} ($${a!.costUsd.toFixed(2)})`, ...(r.withoutTask ? [`Add tasks for them: orcanaut tasks instructions ${name} --kind ${kind} --version ${version}`] : [])];
}

function gzipOf(s: { files: Parameters<typeof tarGz>[0] }) {
  const gz = tarGz(s.files);
  if (gz.length > MAX_COMPRESSED) throw new ExitError(EXIT.config, `The skill is ${(gz.length / 1024 / 1024).toFixed(1)} MB compressed; at most ${MAX_COMPRESSED / 1024 / 1024} MB`);
  return gz;
}

/**
 * `push --preview`: the content as a preview, never a version. In a GitHub pull_request job the pull request's number
 * and head commit go with it; the same content in the same pull request is the same preview.
 */
async function pushPreview(ctx: Ctx, s: ReturnType<typeof readFolder>, kind: UploadKind, base: string, o: PushOptions) {
  const pr = pullRequestOf(ctx.deps.env), leftOut = leftOutHeader(s.ignored);
  // outside a pull request, the commit a GitHub job runs on (a push or a manual run), if any
  const sha = ctx.deps.env.GITHUB_SHA ?? "";
  const commit = pr ? pr.commit : /^[0-9a-f]{40}$/i.test(sha) ? sha.toLowerCase() : null;
  const result = await ctx.api().request<PreviewPushResult>("POST", `${base}/previews`, {
    raw: gzipOf(s),
    retry: true, // safe: the server replays the stored response for the same Idempotency-Key
    headers: {
      "content-type": "application/gzip",
      "idempotency-key": randomUUID(),
      "x-content-sha256": s.sha256,
      "x-source": "cli-push",
      "x-kind": kind,
      "x-folder": encodeURIComponent(s.folder),
      ...(leftOut ? { "x-left-out": leftOut } : {}),
      ...(pr ? { "x-pull-request": String(pr.number) } : {}),
      ...(commit ? { "x-commit": commit } : {}),
      ...(o.project ? { "x-assign-project": o.project } : {}),
    },
  });
  for (const l of [...secretLines(result.secrets, true), ...findingLines(result.fileCheck)]) ctx.info(l);
  const server = result.lint ?? result.preview.lint;
  if (o.json) return ctx.json({ ...result, lint: mergeLint(s.lint, server), ignored: s.ignored });
  for (const issue of additionalIssues(s.lint, server)) ctx.info(formatIssue(issue));
  const p = result.preview;
  const where = [p.pullRequest ? `pull request #${p.pullRequest}` : "", p.commit ? `commit ${p.commit.slice(0, 7)}` : ""].filter(Boolean).join(", ");
  ctx.out(`${result.status === "created" ? "new preview" : "unchanged preview"}: ${kind === "plugin" ? "plugin " : ""}${s.name} ${p.label}${where ? ` (${where})` : ""}`);
  if (result.plugin) for (const l of changesLines(result.plugin, p.label)) ctx.out(l);
  if (result.project) ctx.out(`Project: ${result.project}`);
  ctx.out(`Not a version: it is kept until ${p.deletesAfter.slice(0, 10)} (30 days after its last push or eval).`);
  ctx.out(`Next: orcanaut eval ${s.name} --version ${p.label} (compared with the latest version when the eval starts)`);
}

/** What a new version's push says about an earlier eval of a preview with the same content. */
function previewResultLine(r: PreviewResult, v: SkillVersion): string {
  const on = `${r.label}${r.pullRequest ? ` (pull request #${r.pullRequest})` : ""}`;
  const when = `${r.finishedAt ? r.finishedAt.slice(0, 10) : "unfinished"}, settings v${r.settingsVersion}`;
  const vs = r.baseline === null ? "without skill" : `v${r.baseline}`;
  if (r.applies) return `Evaluated as preview ${on}: ${r.verdict ?? "no verdict"} against ${vs} (eval ${r.evalId}, ${when}). The same content, so the result holds for v${v.version}.`;
  const why = r.differs === "project" ? "it ran on another project" : `it was compared with ${vs}, not with v${v.version}'s parent ${v.parent ? `v${v.parent}` : "(none)"}`;
  return `Evaluated as preview ${on} (eval ${r.evalId}, ${when}), but ${why}: the result does not hold for v${v.version}. Run: orcanaut eval ${v.skill}`;
}

export async function skillAssign(ctx: Ctx, name: string, o: { project: string; json?: boolean }) {
  const org = await ctx.org();
  const api = ctx.api();
  const base = `/v2/orgs/${seg(org)}/skills/${seg(name)}`;
  const before = await api.request<Skill>("GET", base);
  const skill = await api.request<Skill>("PUT", `${base}/project`, { body: { project: o.project } });
  if (o.json) return ctx.json(skill);
  if (before.project !== skill.project) {
    ctx.out(`Moved ${name} from ${before.project} to ${skill.project}. Earlier evals stay with ${before.project}.`);
  } else {
    ctx.out(`${name} is in ${skill.project} already.`);
  }
}

export async function skillList(ctx: Ctx, o: { project?: string; json?: boolean }) {
  const org = await ctx.org();
  const items = await ctx.api().all<Skill>(`/v2/orgs/${seg(org)}/skills`, { project: o.project });
  if (o.json) return ctx.json(items);
  if (!items.length) return ctx.out("No skills. Push one: orcanaut push <folder> --kind skill");
  ctx.out(table(["NAME", "LATEST", "SKILL REGISTRY", "PROJECT"], items.map((s) => [s.name, s.latestVersion ? `v${s.latestVersion.version}` : "-", s.published ? "published" : "-", s.project])));
}

interface ShowOptions { version?: string; file?: string; files?: boolean; json?: boolean }

/** `skill show`: SKILL.md (or `--file`) of a version as it was pushed, or its files with `--files`. */
export async function skillShow(ctx: Ctx, name: string, o: ShowOptions) {
  const org = await ctx.org();
  const api = ctx.api();
  const v = versionParam(o.version, "--version");
  const base = `/v2/orgs/${seg(org)}/skills/${seg(name)}/versions/${v}`;
  if (o.files) {
    const list = await api.request<SkillFiles>("GET", `${base}/files`);
    if (o.json) return ctx.json(list);
    ctx.info(`${name} v${list.version}, ${list.files.length} file${list.files.length === 1 ? "" : "s"}`);
    return ctx.out(table(["PATH", "SIZE", ""], list.files.map((f) => [f.path, bytes(f.size), f.binary ? "binary" : ""])));
  }
  const path = o.file ?? "SKILL.md";
  const f = await api.request<SkillFile>("GET", `${base}/file`, { query: { path } });
  if (o.json) return ctx.json(f);
  if (f.content === null) {
    throw new ExitError(EXIT.config, f.omitted === "binary"
      ? `${path} in ${name} v${f.version} is a binary file (${bytes(f.size)}); only text files are shown`
      : `${path} in ${name} v${f.version} is ${bytes(f.size)}; files over 512 KB are not shown`);
  }
  ctx.info(`${name} v${f.version}: ${path}`);
  ctx.out(f.content.replace(/\n$/, ""));
}

/** `skill diff`: unified diff of every changed file from version `a` to version `b`. */
export async function skillDiff(ctx: Ctx, name: string, a: string, b: string, o: { json?: boolean }) {
  const org = await ctx.org();
  const d = await ctx.api().request<SkillDiff>("GET", `/v2/orgs/${seg(org)}/skills/${seg(name)}/diff`, {
    query: { from: versionParam(a, "first version"), to: versionParam(b, "second version") },
  });
  if (o.json) return ctx.json(d);
  const pair = `${name} v${d.from.version} and v${d.to.version}`;
  if (d.files.length === 0) return ctx.info(`${pair} have the same content`);
  for (const f of d.files) {
    if (f.patch) ctx.out(f.patch.replace(/\n$/, ""));
    else ctx.out(f.omitted === "binary" ? `Binary file ${f.path} ${f.status}` : `${f.path} ${f.status}: too large to compare`);
  }
  const add = d.files.reduce((s, f) => s + f.additions, 0);
  const del = d.files.reduce((s, f) => s + f.deletions, 0);
  ctx.info(`${pair}: ${d.files.length} file${d.files.length === 1 ? "" : "s"} changed, +${add} -${del}${d.unchanged ? `, ${d.unchanged} unchanged` : ""}`);
}

const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/**
 * What a new version means for the task set: its rules may have changed (SKILL.md or a file it names differs from the
 * parent, and an earlier version has a rule list), so the agent tops the pack up; or the rule files are the parent's,
 * so the parent's list carries over.
 */
function rulesLines(name: string, kind: string, v: SkillVersion): string[] {
  const r = v.rules;
  if (!r) return [];
  if (r.extracted) {
    const source = r.status === "inherited" ? `inherited the extracted list${r.base == null ? "" : ` from v${r.base}`}` : "extracted from the uploaded files";
    const action = r.topUp ? "Top up tasks for new or changed rules with" : "Check task coverage with";
    return [`Rules: ${source}. ${action} orcanaut tasks instructions ${name} --kind ${kind} --version ${v.version}`];
  }
  if (r.status === "inherited") return [`Rules: the rule files are v${r.base}'s, so v${r.base}'s rule list carries over (every rule the same); the task set needs no top-up.`];
  if (!r.topUp) return [];
  return [
    `The rules may have changed since v${r.base} (SKILL.md or a file it references differs), so the task set needs a top-up: tasks for new and changed rules.`,
    `Give your coding agent the output of: orcanaut tasks instructions ${name} --kind ${kind} --version ${v.version}`,
    "If the rules turn out the same, pushing the tasks with every rule marked same clears this without new tasks.",
  ];
}
