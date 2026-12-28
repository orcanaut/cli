// orcanaut tasks pull: the skill's or plugin's current pack from Orcanaut into the pack folder of the checkout, so the
// developer's agent can add tasks to it and push it again. It never writes over local work: a folder with other content
// stops it (--replace takes the folder's place, only when it is a pack). Every file is written inside a new folder next
// to the target, which then takes its place; a path that leads out of it, and a link on the way, are refused.
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { parse } from "yaml";
import { seg } from "./api.js";
import type { Ctx } from "./context.js";
import { ApiError, EXIT, ExitError } from "./errors.js";
import { readPackFolder } from "./pack-check.js";
import { PACK_FILE } from "./pack-format.js";
import { insideFolder, packFolder, type Kind } from "./pack-instructions.js";

/** What GET …/skills/:skill/tasks/files answers. */
interface PulledPack {
  skill: string; kind: Kind; project: string;
  taskSets: { id: string; number: number; part: string | null; taskCount: number | null }[];
  files: { path: string; encoding: "utf8" | "base64"; content: string }[];
}

interface PullOptions { out?: string; replace?: boolean; json?: boolean }

const stat = (p: string) => { try { return lstatSync(p); } catch { return null; } };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Why a path of the answer is not written; null when it is a plain relative path inside the folder. */
export function badPath(path: string, dir: string): string | null {
  if (!path || path.startsWith("/") || path.includes("\\") || path.includes("\0") || /^[A-Za-z]:/.test(path)) return "not a relative path";
  const parts = path.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..")) return "it leads out of the tasks' folder";
  if (parts.some((p) => p.toLowerCase() === ".git")) return "it is git's own folder";
  return insideFolder(dir, resolve(dir, ...parts)) ? null : "it leads out of the tasks' folder";
}

/** The first link between `from` (not itself) and `to`, which writing to `to` would follow. */
function linkOnTheWay(from: string, to: string): string | null {
  let at = from;
  for (const part of relative(from, to).split(sep).filter(Boolean)) {
    at = join(at, part);
    if (stat(at)?.isSymbolicLink()) return at;
  }
  return null;
}

/** `orcanaut tasks pull <skill>`: writes the current pack to its folder. */
export async function packPull(ctx: Ctx, skill: string, o: PullOptions): Promise<void> {
  const org = await ctx.org();
  let pack: PulledPack;
  try {
    pack = await ctx.api().request<PulledPack>("GET", `/v2/orgs/${seg(org)}/skills/${seg(skill)}/tasks/files`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) throw new ExitError(EXIT.config, `${e.message}. To write tasks: orcanaut tasks instructions ${skill} --kind <skill|plugin>`);
    throw e;
  }

  // its name becomes a folder's name
  if (pack.skill !== skill || !/^[a-z0-9][a-z0-9-]*$/.test(pack.skill)) throw new ExitError(EXIT.infra, `The API answered with the tasks of ${JSON.stringify(pack.skill)}, not of ${skill}. Nothing was written`);

  // where it goes: the pack folder of this checkout, as tasks instructions writes it, or --out
  let dir: string;
  let link: string | null;
  if (o.out !== undefined) {
    dir = resolve(ctx.deps.cwd, o.out);
    link = stat(dir)?.isSymbolicLink() ? dir : null;
  } else {
    const top = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: ctx.deps.cwd, encoding: "utf8" });
    if (top.status !== 0) throw new ExitError(EXIT.config, `${ctx.deps.cwd} is not a git repository: run in your checkout of the project's repository, or pass --out <dir>`);
    const root = top.stdout.trim();
    dir = join(root, packFolder(pack.kind === "plugin" ? "plugin" : "skill", pack.skill));
    link = linkOnTheWay(root, dir);
  }
  if (link) throw new ExitError(EXIT.config, `${link} is a symbolic link; the tasks are written to real folders only. Nothing was written`);

  const seen = new Set<string>();
  for (const f of pack.files) {
    const why = badPath(f.path, dir) ?? (seen.has(f.path) ? "it comes twice" : null);
    if (why) throw new ExitError(EXIT.infra, `The answer holds ${JSON.stringify(f.path)}: ${why}. Nothing was written`);
    seen.add(f.path);
  }
  const files = new Map(pack.files.map((f) => [f.path, Buffer.from(f.content, f.encoding)]));
  if (!files.has(PACK_FILE)) throw new ExitError(EXIT.infra, `The answer has no ${PACK_FILE}. Nothing was written`);
  const tasks = pack.taskSets.reduce((n, p) => n + (p.taskCount ?? 0), 0);
  const name = pack.taskSets.length === 1 ? `Task set ${pack.taskSets[0]!.number} of ${pack.skill}` : `The tasks of ${pack.skill} (${plural(pack.taskSets.length, "part")})`;
  const done = (written: boolean) => {
    if (o.json) return ctx.json({ skill: pack.skill, kind: pack.kind, project: pack.project, taskSets: pack.taskSets, dir, files: files.size, tasks, written });
    ctx.out(written ? `${name}, ${plural(tasks, "task")}, is in ${dir}` : `${dir} already holds ${name.replace(/^T/, "t")}, ${plural(tasks, "task")}: nothing to write`);
    ctx.out(`Add tasks: give your coding agent the output of orcanaut tasks instructions ${pack.skill} --kind ${pack.kind}, then orcanaut tasks push ${relative(ctx.deps.cwd, dir) || "."}`);
  };

  const there = stat(dir);
  if (there && !there.isDirectory()) throw new ExitError(EXIT.config, `${dir} is a file, not a folder. Nothing was written`);
  if (there && readdirSync(dir).length) {
    // links and special files are refused here, as push does
    const local = new Map(readPackFolder(dir).map((f) => [f.path, f.data]));
    const changed = [...new Set([...local.keys(), ...files.keys()])].filter((p) => !(local.has(p) && files.has(p) && files.get(p)!.equals(local.get(p)!))).sort();
    if (!changed.length && stat(join(dir, "pack.yaml"))) {
      throw new ExitError(EXIT.config, "Rename the existing root manifest to tasks.yaml before pulling into this folder. Nothing was written");
    }
    if (!changed.length) return done(false);
    if (!o.replace) {
      throw new ExitError(EXIT.config, `${dir} has other content than ${name.replace(/^T/, "t")}: ${changed.slice(0, 5).join(", ")}${changed.length > 5 ? ` and ${changed.length - 5} more` : ""}. Nothing was written. `
        + "Keep your work: push it, move it away or pull into another folder with --out <dir>. To delete the folder's content and take the current tasks instead: --replace");
    }
    const own = local.get(PACK_FILE);
    let of: unknown;
    try { of = own && (parse(own.toString("utf8")) as { skill?: unknown } | null)?.skill; } catch { of = undefined; }
    if (of !== pack.skill || stat(join(dir, ".git"))) throw new ExitError(EXIT.config, `${dir} does not hold the tasks of ${pack.skill}, so --replace does not delete it. Nothing was written`);
  }

  const parent = dirname(dir);
  mkdirSync(parent, { recursive: true });
  const next = mkdtempSync(join(parent, `.${basename(dir)}-pull-`));
  try {
    for (const [path, data] of files) {
      const target = join(next, ...path.split("/"));
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, data, { flag: "wx" });
    }
    // the old folder steps aside until the new one is in place
    const old = there ? mkdtempSync(join(parent, `.${basename(dir)}-old-`)) : null;
    replacePack(dir, next, old);
  } finally { rmSync(next, { recursive: true, force: true }); }
  done(true);
}

export function replacePack(dir: string, next: string, old: string | null, move = renameSync) {
  if (!old) return move(next, dir);
  const backup = join(old, "taskSet");
  move(dir, backup);
  try {
    move(next, dir);
  } catch (installError) {
    try {
      move(backup, dir);
    } catch (restoreError) {
      throw new ExitError(EXIT.infra, `Could not install or restore ${dir}. Your original folder is in ${backup}. ${String(restoreError)}`);
    }
    rmSync(old, { recursive: true, force: true });
    throw installError;
  }
  rmSync(old, { recursive: true, force: true });
}
