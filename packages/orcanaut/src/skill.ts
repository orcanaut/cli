// A skill folder on disk: its SKILL.md frontmatter (Agent Skills format), its files, the content
// hash the API checks (per folder level the entries sorted with localeCompare, each file as
// `<relative path>\0<bytes>\0`, one SHA-256) and the .tar.gz the API takes.
import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";
import { EXIT, ExitError } from "./errors.js";
import { defaultRules, IGNORE_FILES, isIgnored, parseIgnore } from "./ignore.js";

/** Org and skill names in API paths (openapi.yaml `Name`). */
export const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const NAME_MAX = 63;
/** Limits of the API (413 payload_too_large above them). */
export const MAX_COMPRESSED = 10 * 1024 * 1024;
export const MAX_UNPACKED = 50 * 1024 * 1024;

export interface SkillFile {
  path: string;
  data: Buffer;
}

export interface Frontmatter {
  name?: string;
  description?: string;
}

/** The `name` and `description` of a SKILL.md's YAML frontmatter (plain, quoted or block scalars). */
export function parseFrontmatter(text: string): Frontmatter | null {
  const m = /^﻿?---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/.exec(text);
  if (!m) return null;
  const lines = m[1]!.split(/\r?\n/);
  const out: Frontmatter = {};
  for (let i = 0; i < lines.length; i++) {
    const kv = /^(name|description):\s*(.*)$/.exec(lines[i]!);
    if (!kv) continue;
    const key = kv[1] as keyof Frontmatter;
    let value = kv[2]!.trim();
    if (/^[|>][+-]?$/.test(value)) {
      const block: string[] = [];
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]!) || lines[i + 1] === "")) block.push(lines[++i]!.trim());
      value = block.join(value.startsWith(">") ? " " : "\n").trim();
    } else if (/^(["']).*\1$/.test(value)) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/** Every regular file under dir, paths relative with `/`. Symbolic links and special files are refused. */
export function listFiles(dir: string): SkillFile[] {
  const out: SkillFile[] = [];
  const walk = (abs: string, rel: string) => {
    for (const e of readdirSync(abs, { withFileTypes: true })) {
      const p = join(abs, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) throw new ExitError(EXIT.config, `${r} is a symbolic link; a skill holds regular files and folders only`);
      if (e.isDirectory()) walk(p, r);
      else if (e.isFile()) out.push({ path: r, data: readFileSync(p) });
      else throw new ExitError(EXIT.config, `${r} is not a regular file; a skill holds regular files and folders only`);
    }
  };
  walk(dir, "");
  return out;
}

/**
 * The files push uploads: every regular file except what the default ignore list, the folder's
 * .gitignore files and .orcanautignore leave out (`ignored`: those paths, folders with a trailing `/`).
 * The top SKILL.md is always kept (and `alwaysKeep`: a plugin's manifest). Symbolic links and special files that are not ignored are refused.
 */
export function collectFiles(dir: string, alwaysKeep: readonly string[] = []): { files: SkillFile[]; ignored: string[] } {
  const files: SkillFile[] = [];
  const ignored: string[] = [];
  const rules = defaultRules();
  const walk = (abs: string, rel: string) => {
    for (const name of IGNORE_FILES) {
      if (name === ".orcanautignore" && rel) continue; // only at the top
      try {
        const st = lstatSync(join(abs, name));
        if (st.isFile()) rules.push(...parseIgnore(readFileSync(join(abs, name), "utf8"), rel));
      } catch {
        // no such file
      }
    }
    const entries = readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) {
      const p = join(abs, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      const isDir = e.isDirectory();
      const keep = r === "SKILL.md" || alwaysKeep.includes(r) || alwaysKeep.some((k) => isDir && k.startsWith(`${r}/`)) || (!(isDir && e.name === ".git") && !isIgnored(rules, r, isDir));
      if (!keep) {
        ignored.push(isDir ? `${r}/` : r);
        continue;
      }
      if (e.isSymbolicLink()) throw new ExitError(EXIT.config, `${r} is a symbolic link; a skill holds regular files and folders only (or leave it out with .orcanautignore)`);
      if (isDir) walk(p, r);
      else if (e.isFile()) files.push({ path: r, data: readFileSync(p) });
      else throw new ExitError(EXIT.config, `${r} is not a regular file; a skill holds regular files and folders only`);
    }
  };
  walk(dir, "");
  return { files, ignored };
}

const LEFT_OUT_PATHS = 50;

/**
 * The X-Left-Out header: the names of what push does not upload, so an eval's security check can say what it did not
 * see. Names only, at most 50 and 4 KB, dependency folders first; undefined when nothing was left out.
 */
export function leftOutHeader(ignored: readonly string[]): string | undefined {
  if (!ignored.length) return undefined;
  const isDeps = (p: string) => /(?:^|\/)(?:node_modules|\.?venv)\/$/.test(p);
  const paths = [...ignored.filter(isDeps), ...ignored.filter((p) => !isDeps(p))].slice(0, LEFT_OUT_PATHS);
  const text = () => encodeURIComponent(JSON.stringify({ count: ignored.length, paths }));
  while (paths.length && text().length > 4096) paths.pop();
  return paths.length ? text() : undefined;
}

/** The SHA-256 the API recomputes from the unpacked tarball. */
export function hashFiles(files: SkillFile[]): string {
  interface Dir { dirs: Map<string, Dir>; files: Map<string, Buffer> }
  const root: Dir = { dirs: new Map(), files: new Map() };
  for (const f of files) {
    const parts = f.path.split("/");
    let d = root;
    for (const p of parts.slice(0, -1)) {
      if (!d.dirs.has(p)) d.dirs.set(p, { dirs: new Map(), files: new Map() });
      d = d.dirs.get(p)!;
    }
    d.files.set(parts.at(-1)!, f.data);
  }
  const h = createHash("sha256");
  const walk = (d: Dir, rel: string) => {
    for (const n of [...d.dirs.keys(), ...d.files.keys()].sort((a, b) => a.localeCompare(b))) {
      const sub = d.dirs.get(n);
      if (sub) walk(sub, `${rel}${n}/`);
      else h.update(`${rel}${n}\0`).update(d.files.get(n)!).update("\0");
    }
  };
  walk(root, "");
  return h.digest("hex");
}

// ---- tar (POSIX ustar, with a pax header for long paths), gzipped

function octal(n: number, width: number): string {
  return n.toString(8).padStart(width - 1, "0") + "\0";
}

function header(name: string, size: number, type: "0" | "x", prefix = ""): Buffer {
  const b = Buffer.alloc(512);
  b.write(name, 0, 100, "utf8");
  b.write(octal(0o644, 8), 100, "ascii");
  b.write(octal(0, 8), 108, "ascii");
  b.write(octal(0, 8), 116, "ascii");
  b.write(octal(size, 12), 124, "ascii");
  b.write(octal(0, 12), 136, "ascii"); // mtime 0: the same folder gives the same bytes
  b.fill(" ", 148, 156);
  b.write(type, 156, "ascii");
  b.write("ustar\0", 257, "ascii");
  b.write("00", 263, "ascii");
  b.write(prefix, 345, 155, "utf8");
  let sum = 0;
  for (const x of b) sum += x;
  b.write(octal(sum, 7) + " ", 148, "ascii");
  return b;
}

const pad = (n: number) => Buffer.alloc((512 - (n % 512)) % 512);

/** A ustar name/prefix split for paths that fit, else null (needs a pax header). */
function split(path: string): { name: string; prefix: string } | null {
  if (Buffer.byteLength(path) <= 100) return { name: path, prefix: "" };
  for (let i = path.indexOf("/"); i >= 0; i = path.indexOf("/", i + 1)) {
    const prefix = path.slice(0, i);
    const name = path.slice(i + 1);
    if (Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(name) <= 100) return { name, prefix };
  }
  return null;
}

function paxRecord(key: string, value: string): string {
  const body = ` ${key}=${value}\n`;
  let len = Buffer.byteLength(body) + 1;
  while (String(len).length + Buffer.byteLength(body) !== len) len = String(len).length + Buffer.byteLength(body);
  return `${len}${body}`;
}

export function tarFiles(files: SkillFile[]): Buffer {
  const parts: Buffer[] = [];
  for (const f of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    const s = split(f.path);
    if (s) parts.push(header(s.name, f.data.length, "0", s.prefix));
    else {
      const pax = Buffer.from(paxRecord("path", f.path));
      parts.push(header("PaxHeader", pax.length, "x"), pax, pad(pax.length));
      parts.push(header(f.path.slice(-100).replace(/^[^/]*\//, ""), f.data.length, "0"));
    }
    parts.push(f.data, pad(f.data.length));
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}

export const tarGz = (files: SkillFile[]) => gzipSync(tarFiles(files));

export interface SkillFolder {
  name: string;
  files: SkillFile[];
  sha256: string;
  warnings: string[];
  /** Paths left out by the ignore rules (folders end with `/`). */
  ignored: string[];
}

/** What an upload is: one skill, or a plugin (a manifest and its skills). The API checks it again. */
export type UploadKind = "skill" | "plugin";
export const UPLOAD_KINDS: readonly UploadKind[] = ["skill", "plugin"];
/** Where a plugin's manifest may be, in the order the API looks them up. */
export const MANIFEST_PATHS = [".claude-plugin/plugin.json", ".codex-plugin/plugin.json", ".cursor-plugin/plugin.json", "plugin.json"];

function isFile(p: string): boolean {
  try {
    return lstatSync(p).isFile();
  } catch {
    return false;
  }
}

/** Checks a SKILL.md's frontmatter as a skill push does; `where` names it in messages. */
function checkSkillMd(text: string, where: string): Frontmatter {
  const fm = parseFrontmatter(text);
  if (!fm) throw new ExitError(EXIT.config, `${where} must start with YAML frontmatter (--- name: …, description: … ---)`);
  if (!fm.description) throw new ExitError(EXIT.config, `${where} frontmatter has no description`);
  if (fm.description.length > 1024) throw new ExitError(EXIT.config, `${where} description is ${fm.description.length} characters; at most 1024`);
  return fm;
}

function checkName(name: string, what: string) {
  if (!NAME_RE.test(name) || name.length > NAME_MAX) {
    throw new ExitError(EXIT.config, `${what} name "${name}" is not allowed: lowercase letters, digits and single dashes, at most ${NAME_MAX} characters`);
  }
}

/**
 * Reads and checks a plugin folder (`push --kind plugin`): a manifest that is a JSON object, and at least one
 * skill (`skills/<name>/SKILL.md`, folders the manifest's `skills` adds, or a root SKILL.md when there is neither),
 * each with a description. The name is `--name` or the manifest's `name`.
 */
export function readPlugin(dir: string, nameOverride?: string): SkillFolder {
  let st;
  try {
    st = statSync(dir);
  } catch {
    throw new ExitError(EXIT.config, `${dir} does not exist`);
  }
  if (!st.isDirectory()) throw new ExitError(EXIT.config, `${dir} is not a folder; push --kind plugin takes the plugin's folder`);
  const { files, ignored } = collectFiles(dir, MANIFEST_PATHS);
  const byPath = new Map(files.map((f) => [f.path, f.data]));
  const manifestPath = MANIFEST_PATHS.find((p) => byPath.has(p));
  if (!manifestPath) {
    const hint = byPath.has("SKILL.md") ? "; to push a single skill, use --kind skill" : "";
    throw new ExitError(EXIT.config, `${dir} is declared a plugin, but has no plugin manifest (${MANIFEST_PATHS[0]})${hint}`);
  }
  let manifest: unknown;
  try {
    manifest = JSON.parse(byPath.get(manifestPath)!.toString("utf8"));
  } catch {
    manifest = undefined;
  }
  if (typeof manifest !== "object" || manifest === null || Array.isArray(manifest)) throw new ExitError(EXIT.config, `${manifestPath} is not a JSON object`);
  const m = manifest as Record<string, unknown>;
  const extra = (typeof m.skills === "string" ? [m.skills] : Array.isArray(m.skills) ? m.skills : [])
    .filter((x): x is string => typeof x === "string").map((p) => p.replace(/^\.\//, "").replace(/\/+$/, ""));
  const skills = new Set<string>();
  for (const d of ["skills", ...extra]) {
    if (d !== "skills" && byPath.has(`${d}/SKILL.md`)) skills.add(`${d}/SKILL.md`);
    for (const p of byPath.keys()) if (p.startsWith(`${d}/`) && /^[^/]+\/SKILL\.md$/.test(p.slice(d.length + 1))) skills.add(p);
  }
  if (!skills.size && !extra.length && ![...byPath.keys()].some((p) => p.startsWith("skills/")) && byPath.has("SKILL.md")) skills.add("SKILL.md");
  if (!skills.size) throw new ExitError(EXIT.config, `The plugin has no skills (skills/<name>/SKILL.md); Orcanaut tests a plugin's skills`);
  for (const p of skills) checkSkillMd(byPath.get(p)!.toString("utf8"), p);
  const fromManifest = typeof m.name === "string" ? m.name : undefined;
  const name = nameOverride ?? fromManifest;
  if (!name) throw new ExitError(EXIT.config, `${manifestPath} has no name; add one or pass --name`);
  checkName(name, "Plugin");
  const warnings: string[] = [];
  if (nameOverride && fromManifest && fromManifest !== nameOverride) warnings.push(`--name ${nameOverride} differs from the name in ${manifestPath} (${fromManifest})`);
  const size = files.reduce((n, f) => n + f.data.length, 0);
  if (size > MAX_UNPACKED) throw new ExitError(EXIT.config, `The plugin is ${(size / 1024 / 1024).toFixed(1)} MB; at most ${MAX_UNPACKED / 1024 / 1024} MB`);
  return { name, files, sha256: hashFiles(files), warnings, ignored };
}

/** Reads and checks a skill folder (Agent Skills format: SKILL.md with `name` and `description`). */
export function readSkill(dir: string, nameOverride?: string): SkillFolder {
  let st;
  try {
    st = statSync(dir);
  } catch {
    throw new ExitError(EXIT.config, `${dir} does not exist`);
  }
  if (!st.isDirectory()) throw new ExitError(EXIT.config, `${dir} is not a folder; push takes the skill's folder (with SKILL.md at the top)`);
  if (!isFile(join(dir, "SKILL.md"))) {
    const manifest = MANIFEST_PATHS.find((p) => isFile(join(dir, p)));
    if (manifest) throw new ExitError(EXIT.config, `${dir} has no SKILL.md at the top, but a plugin manifest (${manifest}); to push a plugin, use --kind plugin`);
    throw new ExitError(EXIT.config, `${dir} has no SKILL.md at the top; a skill folder needs one (Agent Skills format)`);
  }
  const fm = checkSkillMd(readFileSync(join(dir, "SKILL.md"), "utf8"), "SKILL.md");
  const warnings: string[] = [];
  const name = nameOverride ?? fm.name;
  if (!name) throw new ExitError(EXIT.config, "SKILL.md frontmatter has no name; add one or pass --name");
  checkName(name, "Skill");
  if (nameOverride && fm.name && fm.name !== nameOverride) warnings.push(`--name ${nameOverride} differs from the name in SKILL.md (${fm.name})`);
  const folder = basename(dir.replace(/[\\/]+$/, "")) || dir;
  if (!nameOverride && fm.name && folder !== fm.name) warnings.push(`The folder name (${folder}) differs from the skill name (${fm.name}); the Agent Skills format expects them to match`);
  const { files, ignored } = collectFiles(dir);
  const size = files.reduce((n, f) => n + f.data.length, 0);
  if (size > MAX_UNPACKED) throw new ExitError(EXIT.config, `The skill is ${(size / 1024 / 1024).toFixed(1)} MB; at most ${MAX_UNPACKED / 1024 / 1024} MB`);
  return { name, files, sha256: hashFiles(files), warnings, ignored };
}
