// The public task pack format (formatVersion 1), as Orcanaut Cloud defines it (served by GET /v1/pack-format and
// published at https://docs.orcanaut.com/schemas/task-pack-v1.json). The CLI keeps this copy to check a pack before it is pushed
// (`tasks validate`, `tasks push`) and to print it (`tasks spec`) without the API; the API checks every push again.
// pack-format.test.ts pins it to the published schema file of the docs site.

import { stepRuleShape } from "./step-rules.js";
import { TASK_BRIEF_FORM, taskBriefCheck } from "./task-brief.js";
import { evidence, type Validation } from "./validation.js";
import { parse, stringify } from "yaml";

export const PACK_FORMAT_VERSION = 1;
/** A task.yaml without rules: a pack written before check V4 (the per-rule check) must have them added; no default. */
const NO_RULES = "rules: required: copy the exact id and text of each skill rule this task checks and add rule-broken/<id>.patch for each "
  + "(the reference solution with that one rule broken). A pack written before the per-rule check (V4) has none: regenerate it "
  + "(orcanaut tasks instructions) or add them by hand";

const PACK_SCHEMA_ID = "https://docs.orcanaut.com/schemas/task-pack-v1.json";

/** Most tasks a pushed pack may hold. */
const MAX_PACK_TASKS = 100;

const COMMIT = { type: "string", pattern: "^[0-9a-f]{40}$", description: "A full commit id (40 hex characters) of the project's repository, pushed to GitHub" } as const;
const NAME = "^[a-z0-9][a-z0-9-]*$";
const TASK_ID_PATTERN = "^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$";
const RULE_ID_PATTERN = "^[A-Za-z][A-Za-z0-9]{0,39}$";
/** The folder of a task's rule-broken answers: rule-broken/<rule id>.patch. */
export const RULE_BROKEN_DIR = "rule-broken";

/**
 * JSON Schema (draft 2020-12) of the pack's two YAML files: `pack.yaml` ($defs.manifest) and every `<task>/task.yaml`
 * ($defs.task). Unknown fields are allowed (a generated pack carries more: its generator, targets, calibration).
 */
export const PACK_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  $id: PACK_SCHEMA_ID,
  title: "Orcanaut task pack, format version 1",
  description: "pack.yaml is a manifest ($defs.manifest); each task folder has a task.yaml ($defs.task), instruction.md, tests/ and solution.patch.",
  $defs: {
    manifest: {
      title: "pack.yaml",
      type: "object",
      required: ["formatVersion", "skill", "repo", "commit"],
      properties: {
        formatVersion: { const: PACK_FORMAT_VERSION, description: "The version of this format: 1" },
        skill: { type: "string", pattern: NAME, description: "The skill or plugin the tasks are written for (its name in Orcanaut)" },
        kind: { enum: ["skill", "plugin"], description: "What skill names, as it was uploaded (orcanaut push --kind); default skill. A plugin's pack has one task set per skill of the plugin and boundary tasks (parts)" },
        skillVersion: {
          type: "integer", minimum: 1,
          description: "The uploaded version the pack was last written against (orcanaut tasks instructions); default the newest. The pack belongs to the skill, not to one version: tasks of rules a newer version keeps stay",
        },
        parts: {
          type: "array", items: { type: "string", minLength: 1 },
          description: "A plugin's pack: its parts, each a folder of tasks: skills/<skill>/ (one per skill of the plugin, the tasks that skill runs alone) and boundary/ (tasks between two skills, run only with the whole plugin)",
        },
        part: { type: "string", minLength: 1, description: "Set by Orcanaut on each part of a plugin's pack it stores: the skill, or boundary" },
        repo: { type: "string", pattern: "^[\\w.-]+/[\\w.-]+$", description: "The project's GitHub repository, owner/name" },
        commit: { ...COMMIT, description: "The repository commit the pack was written at" },
        name: { type: "string", minLength: 1, maxLength: 100, description: "The pack's name (default: the skill)" },
        source: { enum: ["authored", "targeted", "git"], description: "authored: written outside Orcanaut; targeted and git: made by Orcanaut's generator" },
        generatedAt: { type: "string", minLength: 1, description: "When it was written (ISO 8601)" },
        target: { type: "integer", minimum: 1, description: "How many tasks the pack aims for" },
        author: {
          type: "object", description: "Who wrote it: free text for people, never read by the engine",
          properties: { agent: { type: "string" }, model: { type: "string" }, notes: { type: "string" } },
        },
        generator: {
          type: "object", required: ["instructions", "sha256"],
          description: "A generated pack: the generation instructions it was made with (GET /v1/generation-instructions). Orcanaut reads it on import and flags a retired or changed version",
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
          type: "array", description: "The skill's rules as the generator read them (the tasks' rules refer to these ids)",
          items: {
            type: "object", required: ["id"],
            properties: {
              id: { type: "string", pattern: RULE_ID_PATTERN }, text: { type: "string" },
              testable: { type: "string", description: "yes: a hidden test can check it; trajectory: only the agent's steps show it (give it a check); no: neither does" },
              reason: { type: "string", description: "Why the rule cannot be checked" },
              check: {
                type: "object", required: ["kind", "pattern"],
                description: "How the agent's steps show whether the rule was kept. Such a rule counts in Rules followed on every task of the pack, for every version; a task that checks it by its own tests uses those. It needs steps",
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
              skill: { type: "string", description: "A plugin's pack: the skill of the plugin the rule is from" },
              removed: { type: "boolean", description: "The rule is no longer in the version the pack was last written against; its tasks stay" },
              change: {
                enum: ["same", "changed", "new"],
                description: "How the rule relates to the base version's rules (the nearest earlier version with a stored rule list): same (it says the same, the same id), changed (it asks for something else now: a new id, from names the old one) or new. Required when a base exists; Orcanaut checks and stores the list on push",
              },
              from: { type: "string", pattern: RULE_ID_PATTERN, description: "change: changed: the base version's rule this one replaces" },
            },
          },
        },
      },
    },
    task: {
      title: "<task>/task.yaml",
      type: "object",
      required: ["id", "baseCommit", "rules"],
      properties: {
        id: { type: "string", pattern: TASK_ID_PATTERN, description: "The task's id: the same as its folder's name" },
        title: { type: "string", minLength: 1, maxLength: 200, description: "The title of a task whose instruction.md has none (written before the form of title, description and acceptance criteria). Otherwise leave it out: the title in instruction.md counts" },
        source: { enum: ["authored", "generated", "history"], description: "How the task was made" },
        difficulty: { enum: ["easy", "medium", "hard"] },
        baseCommit: { ...COMMIT, description: "The starting state: the agent starts from this commit, and the hidden tests must fail there" },
        skillVersion: { type: "integer", minimum: 1, description: "The uploaded version of the skill this task was written against" },
        sourceCommit: COMMIT,
        testArgs: {
          type: "array", items: { type: "string", minLength: 1 },
          description: "Arguments appended to the project's test command that run only this task's tests (the run without the solution uses them; the run with it runs the whole suite)",
        },
        why: { type: "string", description: "Why the task exercises the skill" },
        behaviours: {
          type: "array", description: "What the hidden tests check",
          items: { type: "object", required: ["behaviour"], properties: { behaviour: { type: "string", minLength: 1 }, implicit: { type: "boolean" }, from: { type: "string" } } },
        },
        rules: {
          type: "array", minItems: 1,
          description: "The skill's rules this task checks, at least one (check V4). Each rule needs rule-broken/<id>.patch: the reference solution with that one rule broken and the work still done. "
            + "With it applied, at least one of the rule's tests must fail and every other hidden test must pass. Read from the JUnit report of the test command",
          items: {
            type: "object", required: ["id"],
            properties: {
              id: { type: "string", pattern: RULE_ID_PATTERN, description: "The rule's id, as in the skill's rule list (R1, R2, …)" },
              text: { type: "string", minLength: 1, description: "The rule in plain words, for people" },
              skill: { type: "string", minLength: 1, description: "A boundary task of a plugin: the skill of the plugin this rule is from (required there; rule ids only need to be unique in the task)" },
              tests: {
                type: "array", items: { type: "string", minLength: 1 },
                description: "Which JUnit test cases are this rule's tests: each a piece of text of the case's name (classname > name), case ignored. Default: Convention_<id>_",
              },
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
export const PACK_LAYOUT = `<pack>/
  pack.yaml            manifest: formatVersion 1, skill, repo (owner/name), commit; optional kind (skill|plugin), skillVersion, name, source, generatedAt, target, author, generator (a generated pack: instructions version and SHA-256), rules
  brief.md             optional: what the skill is for, as the tasks see it
  <task-id>/           one folder per task, named after its id
    task.yaml          id, baseCommit (the starting commit), rules (the skill's rules it checks: id, optional text, tests); optional title, difficulty (easy|medium|hard), testArgs, why, behaviours, metadata
    instruction.md     what the agent is asked to do, all of it (it never sees the rest of the folder), in the form below
    tests/…            the hidden tests at their repository paths (tests/src/Foo.Tests/BarTests.cs → src/Foo.Tests/BarTests.cs)
    solution.patch     the reference solution: a git diff that applies at baseCommit (production code only)
    tests.feature      optional: one Gherkin scenario per hidden test case (documentation only)
    rule-broken/<rule>.patch  one per rule of task.yaml: the reference solution with that one rule broken, the work still done

    alternatives/<id>.patch   one to three distinct correct answers from baseCommit (id uses rule id syntax), with other
                              names and files wherever the instruction leaves them open
    behavior-broken.patch     a compiling answer with one behavior broken and all rules satisfied
    review.json               optional local review with status, evidence, uncertainty and fix

Without these three additions the task gets basic checks only. Adding any requires both the alternatives and the
behavior-broken answer. Use executable behavior tests with JUnit or TRX results. A local review is advisory.
Every rule's tests must pass on the alternatives: a rule test that depends on a name the instruction leaves open refuses
the task. A task test that refuses one is switched off, and the task stays. No rule's tests may pass on the project
without a solution.

instruction.md has a title, a description and, where they help, acceptance criteria:
${TASK_BRIEF_FORM.split("\n").map((l) => (l ? `  ${l}` : l)).join("\n")}
Title and description are required. The criteria are one list at the end of the file, under this heading in English: they make
the description precise and add no work, and they never say how to do it or name a rule of the skill. The agent gets the file
as it is, the same with every version and without the skill. The task's own tests check what the description and the
criteria say, and every name they need is in the file. A text without a title and without the criteria heading, as tasks had before this form, still works:
it is shown whole as the description, with a warning.

A task is valid when, at baseCommit with its tests/ copied in, the project's test command fails (with testArgs, when
set), and passes, the whole suite, once solution.patch is applied. baseCommit must be pushed to the repository on
GitHub: Orcanaut checks every task again in its sandbox before an eval may use the pack.

Every task checks at least one rule of the skill (check V4). For each rule, with rule-broken/<rule>.patch applied in
place of solution.patch, the hidden tests run once more (with testArgs, when set), and the test command must write a
JUnit report to /logs/verifier/junit.xml: at least one of the rule's test cases must fail (the rule's tests can see
the rule) and every other test case must pass (the task's tests do not secretly check the rule). A rule's test cases
are those whose name contains Convention_<rule>_ (case ignored), or one of the texts in its tests list.
A rule's test that finds nothing to check (the run never reached the situation the rule is about) fails with a message
that starts with "nothing to check": the run did not keep the rule, and the report says why.

A rule about how the agent works (run the tests after the last change) has no hidden test. In pack.yaml give it a check
(kind command, notCommand or read, and a pattern) and steps that prove it: two records that keep the rule in different
ways and one that breaks it. It then counts on every task of the pack:
  rules:
    - id: R5
      text: Run the tests after the last change
      testable: trajectory
      check: { kind: command, pattern: "npm (run )?test|vitest", afterLastEdit: true }
      steps:
        kept: [["edit src/a.ts", "run npm test"], ["edit lib/b.ts", "run npx vitest run lib"]]
        broken: ["run npm test", "edit src/a.ts"]

A plugin's pack (kind: plugin) has one task set per skill of the plugin, which runs that skill alone, and boundary
tasks, which run only with the whole plugin; pack.yaml lists them in parts:
<pack>/
  pack.yaml            as above, with kind: plugin and parts: [<skill>, …, boundary]
  skills/<skill>/<task-id>/   the tasks of one skill of the plugin (its rules only)
  boundary/<task-id>/  tasks between two skills: the request looks like both, or needs both; every rule in task.yaml
                       names its skill (rules: [{ id, skill }])
Orcanaut stores and verifies each part as a pack of its own.`;

export const PACK_FILE = "pack.yaml";
const TASK_FILES = { spec: "task.yaml", instruction: "instruction.md", solution: "solution.patch", tests: "tests/" } as const;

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
export function taskRules(spec: Record<string, unknown> | undefined): { id: string; text?: string; tests?: string[] }[] {
  const raw = spec?.rules;
  if (!Array.isArray(raw)) return [];
  const ok = new RegExp(RULE_ID_PATTERN);
  // an id the pattern refuses is left out: it names files and goes into shell commands (the schema check reports it)
  return raw.filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && typeof (r as Record<string, unknown>).id === "string" && ok.test(String((r as Record<string, unknown>).id))).map((r) => ({
    id: String(r.id), ...(typeof r.text === "string" ? { text: r.text } : {}),
    ...(Array.isArray(r.tests) && r.tests.length ? { tests: r.tests.map(String) } : {}),
  }));
}

/** The rule-broken answers of a task: one git diff per rule, none without a rule, none equal to the reference solution. */
function ruleProblems(id: string, raw: unknown, files: Map<string, Buffer | string>, solution: string | undefined,
  touchesTests: (file: string, body: string, what: string) => void): string[] {
  const out: string[] = [];
  const rules = taskRules(raw === undefined ? undefined : { rules: raw });
  const seen = new Set<string>();
  for (const r of rules) {
    if (seen.has(r.id.toLowerCase())) { out.push(`${id}/task.yaml: rules: ${r.id} is listed twice`); continue; }
    seen.add(r.id.toLowerCase());
    const file = `${RULE_BROKEN_DIR}/${r.id}.patch`;
    const body = text(files.get(`${id}/${file}`));
    if (body === undefined) { out.push(`${id}/${file}: missing (the reference solution with rule ${r.id} broken, the work still done)`); continue; }
    if (!/^diff --git a\/\S/m.test(body)) { out.push(`${id}/${file}: not a git diff (make it with git diff at the starting commit)`); continue; }
    if (solution !== undefined && body.trim() === solution.trim()) out.push(`${id}/${file}: the same as solution.patch (it must break rule ${r.id})`);
    touchesTests(file, body, "a rule-broken answer");
  }
  const prefix = `${id}/${RULE_BROKEN_DIR}/`;
  for (const p of files.keys()) {
    if (!p.startsWith(prefix)) continue;
    const m = /^([^/]+)\.patch$/.exec(p.slice(prefix.length));
    if (!m || !rules.some((r) => r.id === m[1])) out.push(`${p}: no rule of task.yaml's rules has this file (rule-broken/<rule id>.patch, one per rule)`);
  }
  return out;
}

// ------------------------------------------------------------------ the whole folder

export interface PackFileCheck {
  /** problems that make the pack unusable, each naming its file */
  errors: string[];
  /** what its author should know; the pack is usable, each naming its file */
  warnings: string[];
  /** pack.yaml, parsed (when it parses) */
  manifest?: Record<string, unknown>;
  /** the task ids, sorted */
  tasks: string[];
  /** per task: its task.yaml, parsed */
  validation?: Record<string, Validation>;
  specs: Record<string, Record<string, unknown>>;
}

const text = (b: Buffer | string | undefined) => (b === undefined ? undefined : typeof b === "string" ? b : b.toString("utf8"));

/**
 * Checks a pack's files against the format: pack.yaml and every task.yaml against the schema, the files each task needs,
 * folder names equal to ids, the solution a git diff. `files` maps paths relative to the pack folder (with /) to bytes.
 * Nothing is run here: that the tests fail and pass is checked in a sandbox (or by `orcanaut tasks validate`).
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
    const i = p.indexOf("/");
    if (i > 0) folders.add(p.slice(0, i));
    else if (p !== PACK_FILE && p !== "brief.md" && !p.startsWith(".")) errors.push(`${p}: unexpected file at the top of the folder (only pack.yaml, brief.md and task folders)`);
  }
  const tasks = [...folders].filter((d) => !d.startsWith(".")).sort();
  for (const id of tasks) {
    const has = (f: string) => files.has(`${id}/${f}`);
    if (!has(TASK_FILES.spec)) { errors.push(`${id}/: not a task folder (no task.yaml)`); continue; }
    const y = yamlOf(`${id}/${TASK_FILES.spec}`);
    if (y !== undefined) {
      errors.push(...schemaProblems(PACK_SCHEMA.$defs.task as unknown as Schema, y).map((p) => `${id}/task.yaml: ${p === "rules: required" ? NO_RULES : p}`));
      if (y && typeof y === "object" && !Array.isArray(y)) {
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
    const patch = text(files.get(`${id}/${TASK_FILES.solution}`));
    if (patch === undefined) errors.push(`${id}/solution.patch: missing`);
    else if (!/^diff --git a\/\S/m.test(patch)) errors.push(`${id}/solution.patch: not a git diff (make it with git diff at the starting commit)`);
    const testFiles = [...files.keys()].filter((p) => p.startsWith(`${id}/${TASK_FILES.tests}`));
    if (!testFiles.length) errors.push(`${id}/tests/: no hidden test files`);
    const touchesTests = (file: string, body: string, what: string) => {
      const changed = new Set([...body.matchAll(/^diff --git a\/.+? b\/(.+)$/gm)].map((m) => m[1]!));
      for (const f of testFiles) {
        const repoPath = f.slice(`${id}/${TASK_FILES.tests}`.length);
        if (changed.has(repoPath)) errors.push(`${id}/${file}: changes ${repoPath}, a hidden test file (${what} changes production code only)`);
      }
    };
    validation[id] = evidence(id, files, errors, touchesTests);
    if (patch) touchesTests(TASK_FILES.solution, patch, "the solution");
    errors.push(...ruleProblems(id, specs[id]?.rules, files, patch, touchesTests));
  }
  if (!tasks.length && files.has(PACK_FILE)) errors.push("no task folders (each task is a folder with task.yaml, instruction.md, tests/ and solution.patch)");
  if (tasks.length > MAX_PACK_TASKS) errors.push(`${tasks.length} tasks: at most ${MAX_PACK_TASKS}`);
  return { errors, warnings, ...(manifest ? { manifest } : {}), tasks, specs, validation };
}

// ------------------------------------------------------------------ a plugin's pack: one part per skill, and boundary

/** The part of a plugin's pack that holds the tasks between two skills (run only with the whole plugin). */
export const BOUNDARY_PART = "boundary";

/** One part of a plugin's pack, as a pack folder of its own: its pack.yaml (the plugin's, with `part`) and its tasks. */
interface PackPart { part: string; files: Map<string, Buffer | string>; check: PackFileCheck }

/**
 * Splits a plugin's pack into its parts and checks each as a pack: skills/<skill>/ for every skill of `parts`, and
 * boundary/. `skills`: the plugin's skills (from the uploaded version); a part for another name is an error, and so is
 * a boundary task whose rules do not name a skill of the plugin. The errors name the files as the developer wrote them.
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
  if (listed.size > 200) return { parts: [], errors: ["pack.yaml: at most 200 plugin parts"] };
  if (!listed.size) errors.push(`${PACK_FILE}: parts: required for a plugin's tasks (one per skill of the plugin, and ${BOUNDARY_PART})`);
  for (const p of files.keys()) {
    if (p === PACK_FILE || p === "brief.md" || p.startsWith(".")) continue;
    const m = /^skills\/([^/]+)\//.exec(p);
    const part = m ? m[1]! : p.startsWith(`${BOUNDARY_PART}/`) ? BOUNDARY_PART : undefined;
    if (!part) { errors.push(`${p}: a plugin's tasks folder holds only pack.yaml, brief.md, skills/<skill>/<task>/ and ${BOUNDARY_PART}/<task>/`); continue; }
    if (!listed.has(part)) { errors.push(`${p}: part ${part} is not in pack.yaml's parts`); listed.add(part); }
    if (listed.size > 200) return { errors, manifest, parts: [] };
  }
  const parts: PackPart[] = [];
  for (const part of [...new Set(listed)]) {
    if (part !== BOUNDARY_PART && !o.skills.includes(part)) { errors.push(`${PACK_FILE}: parts: ${part} is not a skill of the plugin (${o.skills.join(", ") || "it has none"})`); continue; }
    const prefix = part === BOUNDARY_PART ? `${BOUNDARY_PART}/` : `skills/${part}/`;
    const own = new Map<string, Buffer | string>([...files].filter(([p]) => p.startsWith(prefix)).map(([p, b]) => [p.slice(prefix.length), b]));
    if (!own.size) continue; // a part without tasks (yet): nothing to store
    const { parts: _, ...rest } = manifest;
    own.set(PACK_FILE, stringify({ ...rest, part }));
    if (files.has("brief.md")) own.set("brief.md", files.get("brief.md")!);
    const check = checkPackFiles(own, { manifest: { ...rest, part } });
    errors.push(...check.errors.map((e) => (e.startsWith(PACK_FILE) ? `${prefix}: ${e}` : `${prefix}${e}`)));
    if (part === BOUNDARY_PART) {
      for (const [id, spec] of Object.entries(check.specs)) {
        for (const r of Array.isArray(spec.rules) ? spec.rules as Record<string, unknown>[] : []) {
          if (!r || typeof r !== "object") continue;
          if (typeof r.skill !== "string") errors.push(`${prefix}${id}/task.yaml: rules: ${String(r.id)} names no skill (a boundary task's rules each name the skill they are from)`);
          else if (!o.skills.includes(r.skill)) errors.push(`${prefix}${id}/task.yaml: rules: ${String(r.id)}: ${r.skill} is not a skill of the plugin`);
        }
      }
    }
    parts.push({ part, files: own, check });
  }
  if (!parts.length && !errors.length) errors.push(`no task folders in any part (skills/<skill>/<task>/ or ${BOUNDARY_PART}/<task>/)`);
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
  if (total > 2 * 1024 * 1024) errors.push("pack.yaml and the task.yaml files exceed 2 MB together");
  return errors;
}
