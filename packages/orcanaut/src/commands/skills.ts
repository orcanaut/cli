// push, skill assign | list | show | diff.
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { seg } from "../api.js";
import { versionParam } from "../args.js";
import type { Ctx } from "../context.js";
import { ApiError, EXIT, ExitError, exitCodeOf } from "../errors.js";
import { dividedTable, table } from "../format.js";
import { listedScore, scoreText } from "../score.js";
import { checkFolder, leftOutHeader, MAX_COMPRESSED, readFolder, tarGz, UPLOAD_KINDS, type UploadKind } from "../skill.js";
import { inPullRequestJob, pullRequestOf } from "../pull-request.js";
import { LintError, formatIssue } from "../skill-lint.js";
import { byTopic } from "../topics.js";
import type { ExtractRulesAnswer, NotRead, RuleGap, SkillLint, VersionRule, VersionRules, PreviewPushResult, PluginInfo, PreviewResult, PushResult, Skill, SkillContents, SkillDiff, SkillFile, SkillFiles, SkillVersion } from "../types.js";

interface PushOptions { name?: string; project?: string; kind?: string; preview?: boolean; wait?: boolean; json?: boolean }
/** Orcanaut ends Extract Rules after 10 minutes; a little longer, so its own end is seen. */
const EXTRACT_WAIT_MS = 10.5 * 60_000;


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
    const pre = await api.request<{ status: "unchanged" | "upload"; version?: SkillVersion; lint?: SkillLint | null; contents?: SkillContents | null; registry?: PushResult["registry"]; registryStatus?: PushResult["registryStatus"] }>("POST", `${base}/versions/precheck`,
      { body: { sha256: s.sha256, kind } });
    if (pre.status === "unchanged" && pre.version) result = { status: "unchanged", version: pre.version, lint: pre.lint, contents: pre.contents, registry: pre.registry, registryStatus: pre.registryStatus };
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

  const server = result.lint ?? result.version.lint;
  const found = o.wait && result.extractRules?.status !== "off" && (result.extractRules || result.status === "unchanged") ? await extractRulesOf(ctx, `${base}/versions/${result.version.version}/extract-rules`) : null;
  // what Extract Rules found replaces what the push knew
  const extractRules = found?.extractRules ? { status: found.extractRules.status, url: found.url, reason: found.extractRules.reason, costUsd: found.extractRules.costUsd, steps: found.extractRules.steps, rules: found.rules, noRules: found.noRules } : result.extractRules;
  if (o.json) return ctx.json({ ...result, ...(extractRules === undefined ? {} : { extractRules }), lint: mergeLint(s.lint, server), skill, ignored: s.ignored });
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
  if (found?.extractRules) for (const l of extractRulesLines(found, s.name, v.version)) (l.startsWith("warning: ") ? ctx.info(l) : ctx.out(l));
  else if (result.extractRules && ["queued", "running"].includes(result.extractRules.status)) ctx.out(`Extract Rules: running in the background: ${result.extractRules.url}`);
  else if (result.extractRules?.error) { ctx.info(`warning: v${v.version} has no rule list: ${result.extractRules.error}`); ctx.out(`Extract Rules: ${result.extractRules.url}`); }
  else for (const l of rulesLines(v)) ctx.out(l);
  // with --wait each file stands with its reason
  const unseen = found?.extractRules || result.extractRules?.error ? 0 : (result.extractRules?.filesNotRead ?? []).filter((f) => f.unseen).length;
  if (unseen) ctx.out(`NOT READ: ${unseen} file${unseen === 1 ? "" : "s"}. Neither SKILL.md nor a file it leads to names ${unseen === 1 ? "it" : "them"}. See which: ${result.extractRules!.url}`);
  if (!found?.extractRules && result.extractRules?.status === "off") ctx.out(`Extract Rules after a push is off for project ${skill.project}. To find the rules, click Extract Rules: ${result.extractRules.url}`);
  if (result.previewResult) ctx.out(previewResultLine(result.previewResult, v));
  if (kind === "plugin") {
    if (result.contents) for (const l of contentsLines(result.contents, result.plugin?.sharedFiles)) ctx.out(l);
    if (result.plugin) for (const l of changesLines(result.plugin, `v${v.version}`)) ctx.out(l);
    // every skill has tasks: what an eval would run and cost is the next question
    if (result.plugin && !result.plugin.noTasks.length) ctx.out(`Next: orcanaut eval ${s.name} --dry-run`);
    else ctx.out(`Next: its tasks (orcanaut tasks generate ${s.name}), then orcanaut eval ${s.name}`);
  }
  ctx.out(`Project: ${skill.project}`);
  // a new skill nobody named a project for: say how to move it while that is still free
  if (!o.project && v.version === 1 && result.status !== "unchanged") ctx.out(`Another project: orcanaut skill assign ${s.name} --project <project>`);
}

/** `push --wait`: Extract Rules once it is over; the last state seen when it takes too long or cannot be read. The push is done either way. */
async function extractRulesOf(ctx: Ctx, path: string): Promise<ExtractRulesAnswer | null> {
  const until = ctx.now() + EXTRACT_WAIT_MS;
  let seen: ExtractRulesAnswer | null = null, said = false;
  try {
    for (;;) {
      seen = await ctx.api().request<ExtractRulesAnswer>("GET", path);
      if (!seen.extractRules || !["queued", "running"].includes(seen.extractRules.status) || ctx.now() >= until) return seen;
      if (!said) ctx.info("Finding the skill's rules…");
      said = true;
      await ctx.sleep(3000);
    }
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null; // an older API
    ctx.info(`warning: Extract Rules could not be read: ${(e as Error).message}`);
    return seen;
  }
}

/** Files `push --wait` names before it points to `skill rules`. */
const FILES_SHOWN = 5;
const NOT_READ: Record<NotRead, string> = {
  not_text: "It is no text.", not_document: "Only .md and .txt files are read.", not_named: "Neither SKILL.md nor a file it leads to names it.",
  too_large: "The skill is too large to read.", failed: "Extract Rules could not read this skill.",
};

function extractRulesLines({ extractRules: a, rules: r, noRules, url }: ExtractRulesAnswer, name: string, version: number): string[] {
  if (a!.status === "queued" || a!.status === "running") return [`Extract Rules: still running: ${url}`];
  if (a!.status !== "done") return [`warning: ${noRules ? `v${version} has no rule list` : "the rules were not read again"}: ${noRules?.message ?? a!.error ?? "Extract Rules failed."}`, `Extract Rules: ${url}`];
  const first = r.new === r.total;
  const counts = [`${r.total} rule${r.total === 1 ? "" : "s"}`, !first && r.new ? `${r.new} new` : "", r.changed ? `${r.changed} changed` : ""].filter(Boolean).join(", ");
  const list = `orcanaut skill rules ${name} --version ${version}`, files = r.filesNotRead ?? [];
  return [`Extract Rules: ${noRules?.reason === "none_found" ? "NO RULES FOUND" : counts} ($${a!.costUsd.toFixed(2)})`,
    ...(r.incomplete ? [`INCOMPLETE: the list may lack a rule. See why: ${list}`] : []),
    ...files.slice(0, FILES_SHOWN).map((f) => `NOT READ: ${f.path}. ${NOT_READ[f.reason] ?? f.reason}`),
    ...(files.length > FILES_SHOWN ? [`NOT READ: ${files.length - FILES_SHOWN} more files: ${list}`] : [])];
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
  const s = listedScore(r.result);
  if (r.applies) return `Evaluated as preview ${on}: ${s ? `Rules score ${scoreText(s)}` : "no Rules score"} against ${vs} (eval ${r.evalId}, ${when}). The same content, so the result holds for v${v.version}.`;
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

/** What a gap of a rule list says, as on the version's page. */
function gapText(g: RuleGap): string {
  const at = g.file && g.line !== undefined ? `${g.file}:${g.line}: ` : "", skill = g.skill ? `${g.skill}: ` : "";
  const said = g.kind === "not_read" ? "Extract Rules could not read this skill."
    : g.kind === "cost" ? "Extract Rules reached its cost limit for this skill before it was done."
    : g.kind === "refused" ? `Left out, ${g.reason}: ${g.text || "a rule without text"}`
    : g.kind === "not_confirmed" ? `Not compared with the skill: ${(g.ids ?? []).join(", ")}`
    : g.kind === "places" ? `${g.id} stands in 10 places, the most a rule can have.`
    : g.kind === "rules" ? "256 rules, the most a list can have."
    : "Not answered";
  return `${skill}${at}${said}${g.quote ? ` "${g.quote}"` : ""}`;
}

/** The rules by topic when there are many. A plugin's skills each have their own rules and topics, so there each title names its skill. */
function ruleParts(rules: VersionRule[]): { title?: string; rules: VersionRule[] }[] {
  const skills = [...new Set(rules.map((r) => r.skill))].map((skill) => { const own = rules.filter((r) => r.skill === skill); return { skill, own, topics: byTopic(own) }; });
  if (!skills.some((x) => x.topics)) return [{ rules }];
  return skills.flatMap(({ skill, own, topics }) => (topics ?? [{ name: undefined, rules: own }]).map((t) => ({ title: `${[skill, t.name].filter(Boolean).join(": ")} (${t.rules.length})`, rules: t.rules })));
}

/** `skill rules`: the rules of a version with their marks and places, what is unsure, what the list may lack and the files nobody read. */
export async function skillRules(ctx: Ctx, name: string, o: { version?: string; json?: boolean }) {
  const org = await ctx.org();
  const api = ctx.api();
  const base = `/v2/orgs/${seg(org)}/skills/${seg(name)}/versions/${versionParam(o.version, "--version")}`;
  const list = await api.request<VersionRules>("GET", `${base}/rules`);
  if (o.json) return ctx.json(list);
  const at = `${name} v${list.version}`;
  if (!list.rules) {
    const why = await api.request<ExtractRulesAnswer>("GET", `${base}/extract-rules`);
    return ctx.out(`${at} has no rules: ${why.noRules?.message ?? "Extract Rules has not read it."}${why.url ? `\n${why.url}` : ""}`);
  }
  const gaps = list.gaps ?? [], unread = (list.files ?? []).filter((f) => f.notRead);
  const none = !list.rules.length && !gaps.length && !list.retired?.length;
  ctx.info(`${at}, ${none ? "NO RULES FOUND" : `${list.rules.length} rule${list.rules.length === 1 ? "" : "s"}`}${gaps.length ? ", INCOMPLETE" : ""}${list.base ? `, compared with v${list.base}` : ""}`);
  if (list.rules.length) {
    const id = (r: VersionRule) => (r.skill ? `${r.skill}/${r.id}` : r.id);
    const marks = (r: VersionRule) => [r.change === "new" ? "NEW" : r.change === "changed" ? "CHANGED" : "", r.scopeBefore ? "SCOPE CHANGED" : "", r.unsure ? "UNSURE" : ""].filter(Boolean).join(", ");
    const cells = (r: VersionRule) => [id(r), marks(r), (r.quotes ?? []).map((q) => `${q.file}${q.line ? `:${q.line}` : ""}`).join(", ") || "NO SOURCE", r.text ?? ""];
    ctx.out(dividedTable(["RULE", "MARK", "PLACE", "TEXT"], ruleParts(list.rules).map((p) => ({ ...p, rows: p.rules.map(cells) }))));
    const unsure = list.rules.filter((r) => r.unsure);
    if (unsure.length) ctx.out(["", "UNSURE, compare them with the skill:", ...unsure.flatMap((r) => [`  ${id(r)}: ${r.unsure!.why}${r.unsure!.words ? `: "${r.unsure!.words}"` : ""}`, ...(r.unsure!.proposed ? [`    Proposed: ${r.unsure!.proposed}`] : [])])].join("\n"));
  }
  if (gaps.length) ctx.out(["", "INCOMPLETE, the list may lack a rule:", ...gaps.map((g) => `  ${gapText(g)}`)].join("\n"));
  if (unread.length) ctx.out(["", "NOT READ:", ...unread.map((f) => `  ${f.path}. ${NOT_READ[f.notRead!] ?? f.notRead}`)].join("\n"));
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

/** Where the rule list of a new version comes from: found before in a preview, or the parent's, when the rule files are the same. */
function rulesLines(v: SkillVersion): string[] {
  const r = v.rules;
  if (!r) return [];
  if (r.status === "missing") return [`Rules: v${v.version} has no rule list.`];
  const source = r.status === "inherited" ? `the rule files are v${r.base}'s, so its rule list carries over` : "found by Extract Rules before, in a preview with the same files";
  return [`Rules: ${source}.`];
}
