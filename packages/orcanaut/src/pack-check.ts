import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { assertChecks } from "./change-check.js";
import { EXIT, ExitError } from "./errors.js";
import { yamlLimits, BOUNDARY_PART, checkPackFiles, checkPluginPackFiles, PACK_FILE, type PackFileCheck } from "./pack-format.js";
import { MAX_COMPRESSED, uploadReader, tarGz, type SkillFile } from "./skill.js";
import { stepRuleProblems } from "./step-rules.js";

/** Every regular file of a pack folder (paths relative, with /). Links and special files are refused; dot folders (.git) left out. */
export function readPackFolder(dir: string, read = uploadReader()): SkillFile[] {
  let st;
  try { st = lstatSync(dir); } catch { throw new ExitError(EXIT.config, `${dir} does not exist`); }
  if (!st.isDirectory()) throw new ExitError(EXIT.config, `${dir} is not a folder; eval tasks are a folder with tasks.yaml at the top`);
  // Refuse ambiguous directories before reading any task files, including on pull --replace.
  if (lstatSync(join(dir, "pack.yaml"), { throwIfNoEntry: false })) {
    throw new ExitError(EXIT.config, "Supply only one root manifest (tasks.yaml). Nothing was written.");
  }
  const out: SkillFile[] = [];
  const walk = (abs: string, rel: string) => {
    for (const e of readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && e.name.startsWith(".")) continue; // .git, .DS_Store at the top
      if (e.name === ".DS_Store") continue;
      if (e.isSymbolicLink()) throw new ExitError(EXIT.config, `${r} is a symbolic link; a folder of eval tasks holds regular files and folders only`);
      if (e.isDirectory()) walk(join(abs, e.name), r);
      else if (e.isFile()) out.push({ path: r, data: read(join(abs, e.name)) });
      else throw new ExitError(EXIT.config, `${r} is not a regular file; a folder of eval tasks holds regular files and folders only`);
    }
  };
  walk(dir, "");
  return out;
}

/** One part of a pack on disk: the whole pack of a skill (part null), or one part of a plugin's pack (its folder). */
interface LocalPart { part: string | null; prefix: string; dir: string; check: PackFileCheck }
export interface LocalPack { errors: string[]; manifest?: Record<string, unknown>; kind: "skill" | "plugin"; parts: LocalPart[]; files: SkillFile[] }

/**
 * A pack folder checked against the format, a skill's pack or a plugin's (kind: plugin in tasks.yaml): a plugin's pack is
 * split into its parts (skills/<skill>/, boundary/), each checked as a pack. Here the plugin's skills are the parts
 * tasks.yaml names; the API checks them against the uploaded version again.
 */
export function checkLocalPack(dir: string, o: { skill?: string } = {}): LocalPack {
  const pack = readLocalPack(dir, o);
  // the author's own patterns, tried on their own records
  const rules = pack.manifest?.rules;
  if (!pack.errors.length && Array.isArray(rules)) pack.errors.push(...rules.flatMap((r) => (r && typeof r === "object" ? stepRuleProblems(r as Record<string, unknown>) : [])).map((p) => `${PACK_FILE}: ${p}`));
  return pack;
}

function readLocalPack(dir: string, o: { skill?: string }): LocalPack {
  const files = readPackFolder(dir);
  const map = new Map<string, Buffer | string>(files.map((f) => [f.path, f.data]));
  const errors = yamlLimits(map);
  if (errors.length) return { errors, kind: "skill", parts: [], files };
  const top = checkPackFiles(new Map([...map].filter(([p]) => p === PACK_FILE)), o);
  if (top.manifest?.kind === "plugin") {
    const listed = Array.isArray(top.manifest.parts) ? top.manifest.parts.map(String) : [];
    const r = checkPluginPackFiles(map, { ...o, skills: listed.filter((p) => p !== BOUNDARY_PART) });
    const parts = r.parts.map((p) => {
      const prefix = p.part === BOUNDARY_PART ? `${BOUNDARY_PART}/` : `skills/${p.part}/`;
      return { part: p.part, prefix, dir: join(dir, prefix), check: p.check };
    });
    return { errors: r.errors, ...(r.manifest ? { manifest: r.manifest } : {}), kind: "plugin", parts, files };
  }
  const check = checkPackFiles(map, o);
  return { errors: check.errors, ...(check.manifest ? { manifest: check.manifest } : {}), kind: "skill", parts: [{ part: null, prefix: "", dir, check }], files };
}

/** The tarball `tasks push` uploads (at most 10 MB). */
export function packTarball(files: SkillFile[]): Buffer {
  const gz = tarGz(files);
  if (gz.length > MAX_COMPRESSED) throw new ExitError(EXIT.config, `The tasks are ${(gz.length / 1024 / 1024).toFixed(1)} MB compressed; at most ${MAX_COMPRESSED / 1024 / 1024} MB`);
  return gz;
}

const git = (cwd: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
  spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...env, GIT_TERMINAL_PROMPT: "0" } });
const gitOk = (cwd: string, args: string[]) => git(cwd, args).status === 0;

export interface TaskOutcome {id:string; status:"passed"|"failed"; reason?:string; seconds:number}
export interface CheckOptions {
  /** the user's checkout of the project's repository */
  repo: string;
  say: (line: string) => void;
  /** tasks to check (default all) */
  only?: string[];
}
/** The repository's problems before any task runs: not a git repo, starting commits it lacks or never pushed. */
export function repoProblems(repo: string, commits: string[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  if (!gitOk(repo, ["rev-parse", "--git-dir"])) return { errors: [`${repo} is not a git repository: run validate in your checkout of the project's repository, or pass --repo <path>`], warnings };
  for (const c of [...new Set(commits)]) {
    if (!gitOk(repo, ["cat-file", "-e", `${c}^{commit}`])) { errors.push(`commit ${c.slice(0, 10)} is not in ${repo} (fetch it, or fix baseCommit)`); continue; }
    const remote = git(repo, ["branch", "-r", "--contains", c]);
    if (remote.status === 0 && !remote.stdout.trim()) warnings.push(`commit ${c.slice(0, 10)} is on no remote branch: push it to GitHub, or Orcanaut cannot check out the task`);
  }
  return { errors, warnings };
}

export async function checkTasks(_tasksDir: string, check: PackFileCheck, o: CheckOptions): Promise<TaskOutcome[]> {
  return check.tasks.filter(id => !o.only || o.only.includes(id)).map((id): TaskOutcome => {
    const start = Date.now(), spec = check.specs[id]!;
    try {
      // a boundary task may have no rules
      if (spec.rules || !check.boundary.includes(id)) assertChecks(spec.rules);
      o.say(id+" · valid definition");
      return {id,status:"passed",seconds:(Date.now()-start)/1000};
    } catch (e) {
      return {id,status:"failed",reason:(e as Error).message,seconds:(Date.now()-start)/1000};
    }
  });
}
