import { assertChecks, CHECK_SCHEMA, migrateChecks, type ChangeCheck } from "./change-check.js";
// The public task pack format (formatVersion 1), as Orcanaut Cloud defines it (served by GET /v2/pack-format and
// published at https://docs.orcanaut.com/schemas/tasks-v1.json). The CLI keeps this copy to check a pack before it is pushed
// (`tasks validate`, `tasks push`) and to print it (`tasks spec`) without the API; the API checks every push again.
// pack-format.test.ts pins it to the published schema file of the docs site. A file of an older pack this format no longer
// has (behavior-broken.patch, tests.feature) is ignored.

import { stepRuleShape } from "./step-rules.js";
import { TASK_BRIEF_FORM, taskBriefCheck } from "./task-brief.js";
import { type Validation } from "./validation.js";
import { parse, stringify } from "yaml";

export const PACK_FORMAT_VERSION = 1;
/** A task.yaml without rules: a pack written before check V4 (the per-rule check) must have them added; no default. */
const NO_RULES = "rules: required. Copy the exact rule id and text from tasks.yaml and supply checks or ai: true.";

const PACK_SCHEMA_ID = "https://docs.orcanaut.com/schemas/tasks-v1.json";

/** Most tasks a pushed pack may hold. */
const MAX_PACK_TASKS = 100;

const COMMIT = { type: "string", pattern: "^[0-9a-f]{40}$", description: "A full commit id (40 hex characters) of the project's repository, pushed to GitHub" } as const;
const NAME = "^[a-z0-9][a-z0-9-]*$";
const TASK_ID_PATTERN = "^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$";
const RULE_ID_PATTERN = "^[A-Za-z][A-Za-z0-9]{0,39}$";

/** The folder, and the part of a plugin's task set, of the boundary tasks sets could have until 29 Dec 2026: refused. */
export const OLD_BOUNDARY = "boundary";
const NO_BOUNDARY = `${OLD_BOUNDARY}/: boundary tasks are no longer part of a task set. Delete the folder`;

/**
 * JSON Schema (draft 2020-12) of the task set's two YAML files: `tasks.yaml` ($defs.manifest) and every `<task>/task.yaml`
 * ($defs.task). Unknown fields are allowed (a generated task set carries more: its generator, targets).
 */
export const PACK_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: PACK_SCHEMA_ID,
  title: "Orcanaut eval tasks, format version 1",
  description: "tasks.yaml defines versions and rules. Each task folder contains task.yaml and instruction.md.",
  $defs: {
    manifest: {
      title: "tasks.yaml",
      type: "object",
      required: ["formatVersion", "skill", "repo", "commit"],
      properties: {
        formatVersion: { const: PACK_FORMAT_VERSION, description: "The version of this format: 1" },
        skill: { type: "string", pattern: NAME, description: "The skill or plugin the tasks are written for (its name in Orcanaut)" },
        kind: { enum: ["skill", "plugin"], description: "What skill names, as it was uploaded (orcanaut push --kind); default skill. A plugin's task set has one task set per skill of the plugin (parts)" },
        skillVersion: {
          type: "integer", minimum: 1,
          description: "The uploaded version the task set was last written against (orcanaut tasks instructions); default the newest. The task set belongs to the skill, not to one version: tasks of rules a newer version keeps stay",
        },
        parts: {
          type: "array", items: { type: "string", minLength: 1 },
          description: "A plugin's task set: its parts, each a folder of tasks: skills/<skill>/, one per skill of the plugin",
        },
        part: { type: "string", minLength: 1, description: "Set by Orcanaut on each part of a plugin's task set it stores: the skill" },
        repo: { type: "string", pattern: "^[\\w.-]+/[\\w.-]+$", description: "The project's GitHub repository, owner/name" },
        commit: { ...COMMIT, description: "The repository commit the task set was written at" },
        name: { type: "string", minLength: 1, maxLength: 100, description: "The task set's name (default: the skill)" },
        source: { enum: ["authored", "targeted", "git"], description: "authored: written outside Orcanaut; targeted and git: made by Orcanaut's generator" },
        generatedAt: { type: "string", minLength: 1, description: "When it was written (ISO 8601)" },
        target: { type: "integer", minimum: 1, description: "How many tasks the task set aims for" },
        author: {
          type: "object", description: "Who wrote it: free text for people, never read by the engine",
          properties: { agent: { type: "string" }, model: { type: "string" }, notes: { type: "string" } },
        },
        generator: {
          type: "object", required: ["instructions", "sha256"],
          description: "A generated task set: the generation instructions it was made with (GET /v2/generation-instructions). Orcanaut reads it on import and flags a retired or changed version",
          properties: {
            instructions: { type: "string", pattern: "^[0-9]+$", description: "The instructions' version" },
            sha256: { type: "string", pattern: "^[0-9a-f]{64}$", description: "Their SHA-256, as served" },
            where: { enum: ["local", "engine"], description: "local: written by the developer's own agent on their machine, following orcanaut tasks instructions" },
            agent: { type: "string", description: "The agent that wrote the tasks (e.g. claude)" },
            model: { type: "string" },
            cli: { type: "string", description: "The CLI's version" },
          },
        },
        rules: {
          type: "array", description: "Optional: the version's rules the tasks check, each by its id and its exact text. The list itself comes from the skill's text (Extract Rules); tasks.yaml never changes it. Leave rules out unless one needs a check of the agent's steps",
          items: {
            type: "object", required: ["id"],
            properties: {
              id: { type: "string", pattern: RULE_ID_PATTERN }, text: { type: "string" },
              check: {
                type: "object", required: ["kind", "pattern"],
                description: "The older place of a check of the agent's steps; prefer checks with step in task.yaml. How the agent's steps show whether the rule was kept. Such a rule counts as tested on every task of the task set, for every version; a task that checks it in its own rule checks uses those. It needs steps",
                properties: {
                  kind: { enum: ["command", "notCommand", "read"], description: "command: a shell command matching pattern was run; notCommand: none was; read: a file whose path matches pattern was read" },
                  pattern: { type: "string", minLength: 1, maxLength: 200, description: "A regular expression, case ignored. It must accept every right way to keep the rule" },
                  afterLastEdit: { type: "boolean", description: "command: it counts only after the last change to a file" },
                },
              },
              steps: {
                type: "object", required: ["kept", "broken"],
                description: "Records of steps that prove the check: each a list of \"run <command>\", \"edit <path>\" or \"read <path>\", in order. A check that reads any of them wrong is refused",
                properties: {
                  kept: { type: "array", minItems: 2, items: { type: "array", minItems: 1, items: { type: "string", minLength: 1 } }, description: "Two or more ways to keep the rule, with different commands or files" },
                  broken: { type: "array", minItems: 1, items: { type: "string", minLength: 1 }, description: "One way to break it" },
                },
              },
              skill: { type: "string", description: "A plugin's task set: the skill of the plugin the rule is from" },
            },
          },
        },
      },
    },
    task: {
      title: "<task>/task.yaml",
      type: "object",
      required: ["id", "baseCommit"],
      properties: {
        id: { type: "string", pattern: TASK_ID_PATTERN, description: "The task's id: the same as its folder's name" },
        title: { type: "string", minLength: 1, maxLength: 200, description: "The title of a task whose instruction.md has none (written before the form of title, description and acceptance criteria). Otherwise leave it out: the title in instruction.md counts" },
        source: { enum: ["authored", "generated", "history"], description: "How the task was made" },
        difficulty: { enum: ["easy", "medium", "hard"] },
        baseCommit: { ...COMMIT, description: "The starting state: the agent starts from this commit" },
        skillVersion: { type: "integer", minimum: 1, description: "The uploaded version of the skill this task was written against" },
        sourceCommit: COMMIT,
        why: { type: "string", description: "Why the task exercises the skill" },
        rules: {
          type: "array", minItems: 1,
          description: "Required. Copy the exact rule id and text. Supply either checks or ai: true.",
          items: {
            type: "object", required: ["id", "text"], oneOf: [{required: ["checks"]}, {required: ["ai"]}],
            properties: {
              id: { type: "string", pattern: RULE_ID_PATTERN, description: "The rule's id, as in the skill's rule list (R1, R2, …)" },
              text: { type: "string", minLength: 1, description: "The rule in plain words, for people" },
              checks: CHECK_SCHEMA, ai: { const: true },
            },
          },
        },
        score: { type: "number" },
        signals: { type: "object" },
        metadata: { type: "object", description: "Free metadata, kept with the task" },
      },
    },
  },
} as const;

/** The folder layout, for people (orcanaut tasks spec prints it). */
export const PACK_LAYOUT = `<tasks>/
  tasks.yaml            manifest: formatVersion 1, skill, repo (owner/name), commit; skillVersion (or on each task), optional kind (skill|plugin), name, source, generatedAt, target, author, generator (a generated task set: instructions version and SHA-256), rules
  brief.md             optional: what the skill is for, as the tasks see it
  <task-id>/           one folder per task, named after its id
    task.yaml          id, baseCommit (the starting commit), rules (the skill's rules it checks: id, text, checks); optional title, difficulty (easy|medium|hard), why, metadata
    instruction.md     what the agent is asked to do, all of it (it never sees the rest of the folder), in the form below

Every task needs rules.

For a rule no check can read, set ai: true instead of checks. In Verify, AI then reads the runs for it, and its kept and
broken count in the Rules score. Use checks wherever a check can read the rule.
Use only constraints the rule or task prescribes.

instruction.md has a title, a description and, where they help, acceptance criteria:
${TASK_BRIEF_FORM.split("\n").map((l) => (l ? `  ${l}` : l)).join("\n")}
Title and description are required. The criteria are one list at the end of the file, under this heading in English: they make
the description precise and add no work, and they never say how to do it or name a rule of the skill. The agent gets the file
as it is, the same with every version and without the skill. A text without a title and without the criteria heading, as tasks had before this form, still works:
it is shown whole as the description, with a warning.

For each rule copy its exact id and text and add checks in task.yaml. A rule is kept when all its checks pass. Where a
check finds nothing to read, the rule does not apply to that run and the run counts neither way; a run that changed no file
did not keep it, unless the check only forbids: then the rule does not apply there. So when a file, a line or a value has to be there, ask for it, with file: exists or
count. Paths may have one *, which matches any text including /.

Values in a JSON, YAML or XML file, read as data: comments, formatting and order do not matter. Prefer this where the file
has a structure. at is a path inside the root (the XML root is not named): a name, a list index, * for every child, @name for
an XML attribute, [name=value] or [@name=value] to select; ~1 is a / in a name. Ask one of: op with value, count, among
(another path that has every value), unique, or same (as before the change). split reads a value as a list:
    checks:
      - { path: "config/app.yaml", at: "server/port", op: equals, value: "8080" }
      - { path: "src/App.csproj", at: "ItemGroup/PackageReference[@Include=Acme.Log]/@Version", op: startsWith, value: "3." }
      - { path: "jobs.json", at: "jobs/*/id", unique: true }
      - { path: "package.json", at: "dependencies", same: true }
Lines. in says which: added (the default, including replaced lines), removed, file (every line of the finished file) or text
(the finished file as one text). where selects lines containing a literal. op is contains, excludes, startsWith, endsWith,
equals or matches (an RE2 regular expression; ^ and $ are the ends of a line). All selected lines must match unless mode is
some. Case matters unless ignoreCase is true:
      - { path: "notes/*.md", op: startsWith, value: "- " }
      - { path: "src/app.ts", in: file, op: matches, value: '^import .* from .[.]/log', mode: some }
      - { path: "src/app.ts", in: removed, op: contains, value: "legacyLog(" }
Files. file is exists, missing, changed or unchanged after the run:
      - { path: "db/migrations/001.sql", file: unchanged }
With * in the path, in: file, in: text and at read the changed files; without it also a file the run left alone.
Scope. only: every changed file is at one of the paths. A protected file is file: unchanged, also with *. dependencies:
unchanged compares the lists of dependencies in the manifests; other edits of a manifest are fine:
      - { only: ["src/billing/*", "test/billing/*"] }
      - { path: "db/migrations/*", file: unchanged }
      - { dependencies: unchanged }
Push baseCommit to GitHub. Validation checks definitions without running project code.
A check that only forbids (excludes, only, dependencies, file: missing, same, count: 0, max: 0, none) is broken or not
applicable, never kept, until it names its occasion: when and then, where, after or before. file: unchanged is kept
without one. Orcanaut refuses a required rule whose checks all only forbid.

How the agent worked. step instead of path: run (a command), read or edit (a file), ask (a question to the user: asked with a
tool, or written between its steps or in the final
message, where no order counts) or say (the final message). op and value compare the command, the path, the question or the message;
edit and ask may go without. The step has to be there once; min and max say how often, max: 0 is never. after and before name
another step: after the last such step, before the first; a max: 0 counts from the first one. The same command may be both.
result (ok or failed) is how the command ended, output an RE2 pattern in what it printed:
      - { step: run, op: matches, value: '\\bnpm (run )?test\\b', result: ok, after: { step: edit } }
      - { step: run, op: contains, value: "git push --force", max: 0 }
      - { step: read, op: contains, value: "docs/api.md", before: { step: edit, op: startsWith, value: "src/api/" } }
      - { step: ask, before: { step: run, op: contains, value: "terraform apply" } }
      - { step: say, op: matches, value: '^#+ Risks' }
Accept every right way: another command or file that also keeps the rule has to pass. result is the end of the whole command:
in "npm test | tail" it is not the tests' own. A run that never comes to the step in after or before has nothing to check. A
question never stops a run, because nobody answers. A step check counts only in the tasks whose rule has it. One rule may have
checks of steps and of files together.

Checks together. any: one of them passes, for a rule with several right ways. none: none of them passes. when and then: then
applies only in a run where the check in when passes; where it does not, the check says nothing, and a rule with nothing
else to check has nothing to check there. A check in when is read like any other: every line or file it selects has to
match. When one is enough, as for a word in one of several changed files, give it mode: some. all puts several checks into
one place of any, none or then. One level of groups may be inside another, and when stands only outside:
      - any:
          - { path: "CHANGELOG.md", op: startsWith, value: "- " }
          - { path: ".changeset/*.md", op: contains, value: "minor", mode: some }
      - when: { path: "src/api/*", file: changed }
        then: [{ path: "docs/api.md", file: changed }]
      - none: [{ all: [{ path: "src/a.ts", file: changed }, { path: "src/b.ts", file: changed }] }]

A plugin's task set (kind: plugin) has one task set per skill of the plugin; tasks.yaml lists them in parts:
<tasks>/
  tasks.yaml            as above, with kind: plugin and parts: [<skill>, …]
  skills/<skill>/<task-id>/   the tasks of one skill of the plugin (its rules only)
Orcanaut stores and verifies each part as a task set of its own.`;

export const PACK_FILE = "tasks.yaml";
const TASK_FILES = { spec: "task.yaml", instruction: "instruction.md" } as const;

// ------------------------------------------------------------------ a small JSON Schema validator (the subset above)

type Schema = Record<string, unknown>;
const typeOf = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v === "number" && Number.isInteger(v) ? "integer" : typeof v);

/** Problems of a value against a schema of the subset PACK_SCHEMA uses, each as "path: what". */
export function schemaProblems(schema: Schema, value: unknown, path = ""): string[] {
  const at = path || "(top)";
  const out: string[] = [];
  if ("const" in schema && value !== schema.const) return [`${at}: must be ${JSON.stringify(schema.const)}`];
  if (Array.isArray(schema.enum) && !schema.enum.includes(value as never)) return [`${at}: must be one of ${schema.enum.join(", ")}`];
  const t = schema.type as string | undefined;
  if (t) {
    const actual = typeOf(value);
    const ok = actual === t || (t === "number" && actual === "integer");
    if (!ok) return [`${at}: must be ${t === "object" ? "a mapping" : t === "array" ? "a list" : `a${/^[aeiou]/.test(t) ? "n" : ""} ${t}`}`];
  }
  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) out.push(`${at}: must not be empty`);
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) out.push(`${at}: at most ${schema.maxLength} characters`);
    if (typeof schema.pattern === "string" && !new RegExp(schema.pattern).test(value)) out.push(`${at}: ${JSON.stringify(value)} does not match ${schema.pattern}`);
  }
  if (typeof value === "number" && typeof schema.minimum === "number" && value < schema.minimum) out.push(`${at}: at least ${schema.minimum}`);
  if (Array.isArray(value) && typeof schema.minItems === "number" && value.length < schema.minItems) out.push(`${at}: at least ${schema.minItems} item${schema.minItems === 1 ? "" : "s"}`);
  if (Array.isArray(value) && schema.items) value.forEach((v, i) => out.push(...schemaProblems(schema.items as Schema, v, `${path}[${i}]`)));
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    for (const k of (schema.required as string[] | undefined) ?? []) if (!(k in o) || o[k] === null || o[k] === undefined) out.push(`${path ? `${path}.` : ""}${k}: required`);
    const props = (schema.properties ?? {}) as Record<string, Schema>;
    for (const [k, s] of Object.entries(props)) if (k in o && o[k] !== undefined && o[k] !== null) out.push(...schemaProblems(s, o[k], path ? `${path}.${k}` : k));
  }
  return out;
}

// ------------------------------------------------------------------ rules (check V4)

/** A task's rules as task.yaml lists them (the schema checks their shape; this reads what is usable). */
function taskRules(spec: Record<string, unknown> | undefined): { id: string; text?: string; skill?: string; ai?: true; checks?: ChangeCheck[] }[] {
  const raw = spec?.rules;
  if (!Array.isArray(raw)) return [];
  const ok = new RegExp(RULE_ID_PATTERN);
  // an id the pattern refuses is left out: it names files and goes into shell commands (the schema check reports it)
  return raw.filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && typeof (r as Record<string, unknown>).id === "string" && ok.test(String((r as Record<string, unknown>).id))).map((r) => ({
    id: String(r.id), ...(typeof r.text === "string" ? { text: r.text } : {}),
    ...(r.ai === true ? { ai: true as const } : {}), ...(typeof r.skill === "string" ? {skill:r.skill} : {}),
    ...(Array.isArray(r.checks) ? { checks: r.checks as ChangeCheck[] } : {}),
  }));
}

export interface PackFileCheck {
  /** problems that make the task set unusable, each naming its file */
  errors: string[];
  /** what its author should know; the task set is usable, each naming its file */
  warnings: string[];
  /** tasks.yaml, parsed (when it parses) */
  manifest?: Record<string, unknown>;
  /** the task ids, sorted */
  tasks: string[];
  /** per task: its task.yaml, parsed */
  validation?: Record<string, Validation>;
  specs: Record<string, Record<string, unknown>>;
}

const text = (b: Buffer | string | undefined) => (b === undefined ? undefined : typeof b === "string" ? b : b.toString("utf8"));

/**
 * Checks a pack's files against the format: tasks.yaml and every task.yaml against the schema, the files each task needs,
 * folder names equal to ids, the solution a git diff. `files` maps paths relative to the task set folder (with /) to bytes.
 * Nothing is run here: what the rule checks say is checked in a sandbox (or by `orcanaut tasks validate`).
 */
export function checkPackFiles(files: Map<string, Buffer | string>, o: { skill?: string; manifest?: Record<string, unknown> } = {}): PackFileCheck {
  const errors = o.manifest ? [] : yamlLimits(files);
  const warnings: string[] = [];
  if (errors.length) return { errors, warnings, tasks: [], specs: {} };
  const validation: Record<string, Validation> = {};
  const specs: Record<string, Record<string, unknown>> = {};
  const yamlOf = (path: string): unknown => {
    try { return parse(text(files.get(path)) ?? ""); } catch (e) { errors.push(`${path}: not valid YAML (${(e as Error).message.split("\n")[0]})`); return undefined; }
  };
  let manifest: Record<string, unknown> | undefined;
  if (o.manifest) manifest = o.manifest;
  else if (!files.has(PACK_FILE)) errors.push(`${PACK_FILE}: missing (the manifest at the top of the tasks folder)`);
  else {
    const m = yamlOf(PACK_FILE);
    if (m !== undefined) {
      errors.push(...schemaProblems(PACK_SCHEMA.$defs.manifest as unknown as Schema, m).map((p) => `${PACK_FILE}: ${p}`));
      if (m && typeof m === "object" && !Array.isArray(m)) manifest = m as Record<string, unknown>;
      if (Array.isArray(manifest?.rules)) for (const r of manifest.rules) {
        if (r && typeof r === "object") errors.push(...stepRuleShape(r as Record<string, unknown>).map((p) => `${PACK_FILE}: ${p}`));
      }
    }
    if (manifest && o.skill && typeof manifest.skill === "string" && manifest.skill !== o.skill) {
      errors.push(`${PACK_FILE}: skill is ${manifest.skill}, but the tasks are pushed for skill ${o.skill}`);
    }
  }
  const folders = new Set<string>();
  for (const p of files.keys()) {
    const [top, next] = p.split("/");
    if (next === undefined) {
      if (p !== PACK_FILE && p !== "brief.md" && !p.startsWith(".")) errors.push(`${p}: unexpected file at the top of the folder (only tasks.yaml, brief.md and task folders)`);
    } else folders.add(top!);
  }
  if (folders.delete(OLD_BOUNDARY)) errors.push(NO_BOUNDARY);
  const tasks = [...folders].filter((d) => !d.startsWith(".")).sort();
  for (const id of tasks) {
    const has = (f: string) => files.has(`${id}/${f}`);
    if (!has(TASK_FILES.spec)) { errors.push(`${id}/: not a task folder (no task.yaml)`); continue; }
    const y = yamlOf(`${id}/${TASK_FILES.spec}`);
    if (y !== undefined) {
      errors.push(...schemaProblems(PACK_SCHEMA.$defs.task as unknown as Schema, y).map((p) => `${id}/task.yaml: ${p}`));
      if (y && typeof y === "object" && !Array.isArray(y)) {
        const rules = (y as Record<string, unknown>).rules;
        if (rules === undefined || rules === null) errors.push(`${id}/task.yaml: ${NO_RULES}`);
        specs[id] = y as Record<string, unknown>;
        if (typeof specs[id]!.id === "string" && specs[id]!.id !== id) errors.push(`${id}/task.yaml: id is ${String(specs[id]!.id)}, but the folder is ${id} (they must be the same)`);
      }
    }
    if (!new RegExp(TASK_ID_PATTERN).test(id)) errors.push(`${id}/: the folder name is not a valid task id (${TASK_ID_PATTERN})`);
    const instruction = text(files.get(`${id}/${TASK_FILES.instruction}`));
    if (instruction === undefined) errors.push(`${id}/instruction.md: missing`);
    else if (!instruction.trim()) errors.push(`${id}/instruction.md: empty`);
    else {
      const brief = taskBriefCheck(instruction);
      errors.push(...brief.errors.map((p) => `${id}/instruction.md: ${p}`));
      warnings.push(...brief.warnings.map((p) => `${id}/instruction.md: ${p}`));
    }
    if ([...files.keys()].some(k => /^(?:tests|alternatives|rule-broken)\/|^solution\.patch$/.test(k.slice(id.length+1)) && k.startsWith(id + "/")) || specs[id]?.testArgs !== undefined)
      errors.push(id + ": Legacy task files. Keep the original and copy only tasks.yaml, task.yaml and instruction.md into a new task set. " + migrateChecks);
    try { assertChecks(specs[id]?.rules); } catch (e) { errors.push(id + "/task.yaml: " + (e as Error).message); }
    const version = specs[id]?.skillVersion;
    if (version !== undefined && manifest?.skillVersion !== undefined && version !== manifest.skillVersion) errors.push(id + ": skillVersion differs from tasks.yaml");
    if (Array.isArray(manifest?.rules)) for (const r of taskRules(specs[id])) {
      const part = manifest.part;
      const defs = manifest.rules.filter(d => d?.id === r.id && d.skill === part);
      const d = defs[0];
      if (defs.length !== 1 || d.text !== undefined && d.text !== r.text || r.skill && r.skill !== part) errors.push(id + ": " + r.id + " must match one rule in tasks.yaml by skill, id and exact text");
      else if (r.ai && d.check) errors.push(`${id}: ${r.id} cannot have ai: true: it has a check of the agent's steps in tasks.yaml. Write checks for it, or take that check out`);
    }
  }
  if (!tasks.length && files.has(PACK_FILE)) errors.push("no task folders (each task is a folder with task.yaml and instruction.md)");
  if (tasks.length > MAX_PACK_TASKS) errors.push(`${tasks.length} tasks: at most ${MAX_PACK_TASKS}`);
  return { errors, warnings, ...(manifest ? { manifest } : {}), tasks, specs, validation };
}

// ------------------------------------------------------------------ a plugin's task set: one part per skill

/** One part of a plugin's task set, as a pack folder of its own: its tasks.yaml (the plugin's, with `part`) and its tasks. */
interface PackPart { part: string; files: Map<string, Buffer | string>; check: PackFileCheck }

/**
 * Splits a plugin's task set into its parts and checks each as a pack: skills/<skill>/ for every skill of `parts`.
 * `skills`: the plugin's skills (from the uploaded version); a part for another name is an error. The errors name the files as the developer wrote them.
 */
export function checkPluginPackFiles(files: Map<string, Buffer | string>, o: { skill?: string; skills: string[] }): { errors: string[]; manifest?: Record<string, unknown>; parts: PackPart[] } {
  const sizes = yamlLimits(files);
  if (sizes.length) return { parts: [], errors: sizes };
  const top = checkPackFiles(new Map([...files].filter(([p]) => p === PACK_FILE)), o);
  const errors = top.errors.filter((e) => !e.startsWith("no task folders"));
  const manifest = top.manifest;
  if (!manifest) return { errors, parts: [] };
  if (manifest.kind !== "plugin") errors.push(`${PACK_FILE}: kind must be plugin for a plugin's tasks`);
  const listed = new Set(Array.isArray(manifest.parts) ? manifest.parts.map(String) : []);
  if (listed.size > 200) return { parts: [], errors: ["tasks.yaml: at most 200 plugin parts"] };
  if (!listed.size) errors.push(`${PACK_FILE}: parts: required for a plugin's tasks (one per skill of the plugin)`);
  for (const p of files.keys()) {
    if (p === PACK_FILE || p === "brief.md" || p.startsWith(".")) continue;
    if (p.startsWith(`${OLD_BOUNDARY}/`)) continue;
    const part = /^skills\/([^/]+)\//.exec(p)?.[1];
    if (!part) { errors.push(`${p}: a plugin's tasks folder holds only tasks.yaml, brief.md and skills/<skill>/<task>/`); continue; }
    if (!listed.has(part)) { errors.push(`${p}: part ${part} is not in tasks.yaml's parts`); listed.add(part); }
    if (listed.size > 200) return { errors, manifest, parts: [] };
  }
  if ([...files.keys()].some((p) => p.startsWith(`${OLD_BOUNDARY}/`)) || (listed.has(OLD_BOUNDARY) && !o.skills.includes(OLD_BOUNDARY))) {
    errors.push(`${NO_BOUNDARY}, and take ${OLD_BOUNDARY} out of parts in ${PACK_FILE}`);
    if (!o.skills.includes(OLD_BOUNDARY)) listed.delete(OLD_BOUNDARY);
  }
  const parts: PackPart[] = [];
  for (const part of [...new Set(listed)]) {
    if (!o.skills.includes(part)) { errors.push(`${PACK_FILE}: parts: ${part} is not a skill of the plugin (${o.skills.join(", ") || "it has none"})`); continue; }
    const prefix = `skills/${part}/`;
    const own = new Map<string, Buffer | string>([...files].filter(([p]) => p.startsWith(prefix)).map(([p, b]) => [p.slice(prefix.length), b]));
    if (!own.size) continue; // a part without tasks (yet): nothing to store
    const { parts: _, ...rest } = manifest;
    own.set(PACK_FILE, stringify({ ...rest, part }));
    if (files.has("brief.md")) own.set("brief.md", files.get("brief.md")!);
    const check = checkPackFiles(own, { manifest: { ...rest, part } });
    errors.push(...check.errors.map((e) => (e.startsWith(PACK_FILE) ? `${prefix}: ${e}` : `${prefix}${e}`)));
    parts.push({ part, files: own, check });
  }
  if (!parts.length && !errors.length) errors.push("no task folders in any part (skills/<skill>/<task>/)");
  return { errors, manifest, parts };
}

// Apply the upload limits to the original files, before parsing or splitting a plugin.
export function yamlLimits(files: Map<string, Buffer | string>): string[] {
  const errors: string[] = [];
  let total = 0;
  for (const [file, contents] of files) {
    const kb = file === PACK_FILE ? 256 : file.endsWith("/task.yaml") ? 64 : 0;
    if (!kb) continue;
    const bytes = Buffer.byteLength(contents);
    total += bytes;
    if (bytes > kb * 1024) errors.push(`${file}: larger than ${kb} KB`);
  }
  if (total > 2 * 1024 * 1024) errors.push("tasks.yaml and the task.yaml files exceed 2 MB together");
  return errors;
}
