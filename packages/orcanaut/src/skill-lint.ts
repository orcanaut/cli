import { posix } from "node:path";
import { isMap, isScalar, LineCounter, parseDocument } from "yaml";
import { EXIT, ExitError } from "./errors.js";
import type { LintIssue, SkillLint } from "./types.js";

export function formatIssue(i: LintIssue) {
  return `${i.severity}: ${i.path}${i.line ? ":" + i.line : ""} [${i.code}] ${i.message}`;
}

export class LintError extends ExitError {
  constructor(readonly lint: SkillLint, hint = "") {
    super(EXIT.config, "Skill validation failed." + hint + "\n" + lint.issues.map(formatIssue).join("\n"));
  }
}

type Report = (code: string, message: string, line?: number) => void;

const generic = /^(?:a skill|this is a skill|test|test skill|example skill|does things|helps with tasks)\.?$/i;
const namePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A comma between tools; one inside a pattern such as `Bash(a, b)` belongs to the tool. */
function commaBetweenTools(tools: string) {
  let depth = 0;
  for (const c of tools) {
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === "," && !depth) return true;
  }
  return false;
}

/** A value in metadata that is no text but can be written as one: a number, a boolean, null or a date without quotes. */
function simpleValues(metadata: Map<unknown, unknown>, source: string) {
  const values = [...metadata.values()];
  if (values.some(v => typeof v !== "string")) return true;
  if (!values.some(v => /^\d{4}-\d/.test(v as string))) return false;
  // YAML 1.2 reads a date as text, YAML 1.1 (many agents) as a date; only a second reading knows whether it had quotes.
  const again: Map<unknown, unknown> = parseDocument(source, { customTags: ["timestamp"] }).toJS({ mapAsMap: true, maxAliasCount: 100 });
  return [...(again.get("metadata") as Map<unknown, unknown>).values()].some(v => v instanceof Date);
}

// An error is a break of the Agent Skills specification (https://agentskills.io/specification); our own advice is
// a warning, and so is a simple value without quotes in metadata. The cases are in test/agent-skills/cases.ts.
function header(source: string, folder: string | undefined, error: Report, warn: Report) {
  if (Buffer.byteLength(source) > 1024 * 1024) {
    error("invalid_frontmatter", "Reduce the YAML frontmatter to at most 1 MiB.", 1);
    return undefined;
  }
  const counter = new LineCounter();
  const invalid = (line = 1) => {
    error("invalid_frontmatter", "Use a YAML mapping between --- lines and remove duplicate keys.", line);
    return undefined;
  };
  try {
    const doc = parseDocument(source, { lineCounter: counter, prettyErrors: false, version: "1.2" });
    const first = doc.errors[0];
    if (first) return invalid(counter.linePos(first.pos[0]).line + 1);
    const root = doc.contents;
    if (!isMap(root)) return invalid();
    const fields: Map<unknown, unknown> = doc.toJS({ mapAsMap: true, maxAliasCount: 100 });
    const line = (key: string) => {
      const node = root.items.find(p => isScalar(p.key) && p.key.value === key)?.key;
      return isScalar(node) && node.range ? counter.linePos(node.range[0]).line + 1 : 1;
    };
    const name = fields.get("name");
    if (typeof name !== "string" || name.length > 64 || !namePattern.test(name)) {
      error("invalid_name", "Set name to 1–64 lowercase letters or digits, with single hyphens between groups.", line("name"));
    } else if (folder && name !== folder) {
      error("folder_mismatch", "Make the skill's folder and its name the same.", line("name"));
    }
    const description = fields.get("description");
    if (typeof description !== "string" || !description.trim() || description.length > 2048 || [...description].length > 1024) {
      error("invalid_description", "Set description to a nonblank string of at most 1024 characters.", line("description"));
    } else if (generic.test(description.trim())) {
      warn("generic_description", "Describe what the skill does and when to use it.", line("description"));
    }
    const metadata = fields.get("metadata");
    if (fields.has("metadata") && (!(metadata instanceof Map) || [...metadata].some(([k, v]) => typeof k !== "string" || (v !== null && typeof v === "object")))) {
      error("invalid_metadata", "Make metadata a mapping of strings to strings, without lists or mappings inside.", line("metadata"));
    } else if (metadata instanceof Map && simpleValues(metadata, source)) {
      warn("metadata_not_text", "The specification wants text in metadata. Put numbers, booleans and dates in quotes.", line("metadata"));
    }
    const compatibility = fields.get("compatibility");
    if (fields.has("compatibility") && (typeof compatibility !== "string" || !compatibility || compatibility.length > 1000 || [...compatibility].length > 500)) {
      error("invalid_compatibility", "Set compatibility to a string of 1 to 500 characters.", line("compatibility"));
    }
    if (fields.has("license") && typeof fields.get("license") !== "string") {
      error("invalid_license", "Set license to a string: the name of a license or of its file.", line("license"));
    }
    const tools = fields.get("allowed-tools");
    if (fields.has("allowed-tools") && typeof tools !== "string") {
      error("invalid_allowed_tools", "Set allowed-tools to one string with spaces between the tools, not a list.", line("allowed-tools"));
    } else if (typeof tools === "string" && commaBetweenTools(tools)) {
      warn("comma_separated_tools", "Separate the tools in allowed-tools with spaces, not commas.", line("allowed-tools"));
    }
    return { name: typeof name === "string" ? name : undefined, fields, line };
  } catch {
    // Parser exceptions may contain arbitrary source text.
    invalid();
  }
}

const word = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : typeof value === "boolean" || typeof value === "number" ? String(value) : "";

// How Claude Code starts the skill: a setting closes a way, or it replaces a dollar with a number by a word of the
// request. Only the forms it replaces: not $1.50, $5k or awk '{print $1}'. Never an error.
function starting(source: string, start: number, { fields, line }: { fields: Map<unknown, unknown>; line: (key: string) => number }, warn: Report) {
  const byName = !/^(?:false|no|off|0)$/.test(word(fields.get("user-invocable")));
  const byAgent = !/^(?:true|yes|on|1)$/.test(word(fields.get("disable-model-invocation")));
  if (!byName && !byAgent) warn("cannot_start", "Nothing can start this skill: neither a user nor the agent.", line("user-invocable"));
  else if (!byName) warn("not_started_by_name", "This skill cannot be started by name. An eval asks the agent to use it instead.", line("user-invocable"));
  else if (!byAgent) warn("not_started_by_agent", "The agent never picks this skill itself, so an eval that lets the agent choose proves nothing.", line("disable-model-invocation"));
  const body = source.slice(start);
  if (fields.has("argument-hint") || fields.has("arguments") || body.includes("$ARGUMENTS")) return;
  const first = source.slice(0, start).split("\n").length;
  for (const [index, row] of body.split("\n").entries()) {
    const found = /(?<!\\)\$\d+(?!\w|[.,]\d)/.exec(row.replace(/awk '\{\s*print [^']*'/g, ""))?.[0];
    if (!found) continue;
    warn("replaced_dollar", `Claude Code replaces "${found}" on line ${first + index} when the skill is started by name. Write "\\${found}" to keep it.`, first + index);
    return;
  }
}

// Match command positions, including commands in shell fences and inline code.
// Never open a target or include it in diagnostics.
const script = /(?:(?:^|[`;&|$>]|\b[Rr]un\b)\s*|(?:^|[\s`;&|$>])(?:python[23]?|node|bash|sh|zsh|ruby|perl|deno run|bun|uv run)\s+)["']?((?:\.\.?\/)*scripts\/[\w./$*{}-]+)/g;
const definition = /^ {0,3}\[[^\]]+\]:\s*(?:<([^>]+)>|(\S+))/;
const link = /\]\(\s*(?:<([^>\n]+)>|((?:[^()\s]|\([^()\s]*\))+))\s*(?:["'][^"']*["']\s*)?\)/g;

// Scan the body without allocating an array per file proportional to its line count.
function references(source: string, start: number, path: string, uploaded: Set<string>, warn: Report) {
  let fence = "", shell = false;
  let line = 0;
  for (let offset = 0; offset < source.length;) {
    const end = source.indexOf("\n", offset);
    const from = offset;
    offset = end < 0 ? source.length : end + 1;
    if (++line === 501) warn("too_many_lines", "Move supporting detail into linked files to keep SKILL.md within 500 lines.", line);
    if (from < start || end === from) continue;
    const text = source.slice(from, end < 0 ? source.length : end).replace(/\r$/, "");
    const marker = /^ {0,3}(`{3,}|~{3,})\s*(\S*)/.exec(text);
    if (marker && !fence) {
      fence = marker[1];
      shell = /^(?:bash|sh|zsh|shell|console|terminal|fish)?$/i.test(marker[2]);
      continue;
    }
    if (marker && marker[1].startsWith(fence) && !marker[2]) { fence = ""; continue; }
    if (fence && !shell) continue;
    const missing = new Set<string>();
    function check(raw: string) {
      let target = raw.split(/[?#]/, 1)[0];
      if (!target || /[$*{}]/.test(target) || /^(?:[a-z][\w+.-]*:|\/|~|\$)/i.test(target)) return;
      try { target = decodeURIComponent(target); } catch { /* literal percent */ }
      const resolved = posix.join(posix.dirname(path), target).replace(/\/$/, "");
      if (uploaded.has(resolved)) return;
      missing.add(/(?:^|\/)scripts\//.test(target) ? "missing_script" : "missing_link");
    }
    if (!fence && !/^(?: {4}|\t)/.test(text)) {
      const prose = text.replace(/`+[^`]*`+/g, "");
      const ref = definition.exec(prose);
      if (ref) check(ref[1] ?? ref[2]);
      for (const match of prose.matchAll(link)) check(match[1] ?? match[2]);
    }
    for (const match of text.matchAll(script)) check(match[1].replace(/\.$/, ""));
    for (const code of missing) warn(code, code === "missing_script" ?
      "Include the referenced script in the upload or fix the command or link." :
      "Fix the local link or include its target in the upload.", line);
  }
}

/** Inputs are the exact upload and discovered skill paths. Root folder is unknown in API fixtures. */
export function lintSkills(files: Map<string, Buffer>, paths: string[], rootFolder?: string) {
  const errors: LintIssue[] = [], warnings: LintIssue[] = [];
  const uploaded = new Set(files.keys());
  uploaded.add(".");
  for (const file of files.keys()) {
    for (let dir = posix.dirname(file); !uploaded.has(dir); dir = posix.dirname(dir)) uploaded.add(dir);
  }
  let name: string | undefined;
  for (const path of [...paths].sort()) {
    const report = (severity: LintIssue["severity"], issues: LintIssue[]): Report => (code, message, line) => {
      if (issues.length < 100) issues.push({ severity, code, path, line, message });
    };
    const error = report("error", errors), warn = report("warning", warnings);
    const file = files.get(path);
    if (!file) {
      error("missing_skill_md", "Add SKILL.md at the top of the skill folder.");
      continue;
    }
    const source = file.toString("utf8").replace(/^\uFEFF/, "");
    const opening = /^---[ \t]*\r?\n/.exec(source);
    const closing = /\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
    if (!opening || !closing) {
      error("invalid_frontmatter", "Start SKILL.md with YAML frontmatter between two --- lines.", 1);
    } else {
      const folder = path === "SKILL.md" ? rootFolder : posix.basename(posix.dirname(path));
      const parsed = header(source.slice(opening[0].length, closing.index) + "\n", folder, error, warn);
      if (path === "SKILL.md") name = parsed?.name;
      if (parsed) starting(source, closing.index + closing[0].length, parsed, warn);
    }
    references(source, opening && closing ? closing.index + closing[0].length : source.length, path, uploaded, warn);
  }
  return { name, lint: { checked: paths.length, issues: [...errors, ...warnings].slice(0, 100) } };
}
