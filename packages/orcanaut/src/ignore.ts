// What `push` leaves out of a skill folder: a safe default list (version control, dependencies, OS
// junk, secrets), then the folder's .gitignore files (at any level, git's rules) and .orcanautignore
// (at the top, same syntax). The last matching rule wins, so `!.env.example` brings a file back.

/** Left out of every push unless a later rule brings it back. `.git` is always left out. */
export const DEFAULT_IGNORE = [
  ".git/", ".hg/", ".svn/", "node_modules/", ".venv/", "venv/", "__pycache__/",
  ".DS_Store", "Thumbs.db", "desktop.ini",
  ".env", ".env.*", "!.env.example", "!.env.sample", "!.env.template",
  ".npmrc", ".pypirc", ".netrc", "*.pem", "*.key", "*.p12", "*.pfx", "id_rsa", "id_dsa", "id_ecdsa", "id_ed25519",
];

/** Files in the skill folder that hold ignore rules for push. */
export const IGNORE_FILES = [".gitignore", ".orcanautignore"];

interface Rule {
  re: RegExp;
  negate: boolean;
  dirOnly: boolean;
  /** Folder of the file the rule came from, relative to the skill folder ("" for the top). */
  base: string;
}

/** A gitignore glob as a regular expression over a path relative to the rule's folder. */
function globToRegExp(glob: string, anchored: boolean): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*") {
      if (glob[i + 1] === "*") {
        const atStart = i === 0 || glob[i - 1] === "/";
        const atEnd = i + 2 === glob.length || glob[i + 2] === "/";
        if (atStart && atEnd) {
          i += 2; // `**/` or a trailing `**`
          re += i >= glob.length ? ".*" : "(?:.*/)?";
          continue;
        }
      }
      re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else if (c === "[") {
      const end = glob.indexOf("]", i + 2);
      if (end < 0) re += "\\[";
      else {
        let cls = glob.slice(i + 1, end).replace(/\\/g, "\\\\");
        if (cls.startsWith("!")) cls = `^${cls.slice(1)}`;
        re += `[${cls}]`;
        i = end;
      }
    } else if (c === "\\" && i + 1 < glob.length) re += `\\${glob[++i]}`;
    else re += /[.+^${}()|\]\\]/.test(c) ? `\\${c}` : c;
  }
  return new RegExp(`^${anchored ? "" : "(?:.*/)?"}${re}$`);
}

/** The rules of one ignore file (gitignore syntax) found in folder `base`. */
export function parseIgnore(text: string, base = ""): Rule[] {
  const rules: Rule[] = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/(?<!\\)\s+$/, "");
    if (!line || line.startsWith("#")) continue;
    let negate = false;
    if (line.startsWith("!")) {
      negate = true;
      line = line.slice(1);
    } else if (line.startsWith("\\!") || line.startsWith("\\#")) line = line.slice(1);
    const dirOnly = line.endsWith("/");
    if (dirOnly) line = line.replace(/\/+$/, "");
    if (!line) continue;
    const anchored = line.includes("/");
    if (line.startsWith("/")) line = line.slice(1);
    rules.push({ re: globToRegExp(line, anchored), negate, dirOnly, base });
  }
  return rules;
}

/** Whether `rel` (a path relative to the skill folder) is left out; the last matching rule decides. */
export function isIgnored(rules: Rule[], rel: string, isDir: boolean): boolean {
  let ignored = false;
  for (const r of rules) {
    if (r.dirOnly && !isDir) continue;
    if (r.base && !rel.startsWith(`${r.base}/`)) continue;
    const p = r.base ? rel.slice(r.base.length + 1) : rel;
    if (r.re.test(p)) ignored = !r.negate;
  }
  return ignored;
}

export const defaultRules = () => parseIgnore(DEFAULT_IGNORE.join("\n"));
