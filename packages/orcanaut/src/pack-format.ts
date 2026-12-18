// The public task pack format (formatVersion 1), as Orcanaut Cloud defines it (served by GET /v1/pack-format and
// published at https://docs.orcanaut.com/schemas/task-pack-v1.json). The CLI keeps this copy to check a pack before it is pushed
// (`pack validate`, `pack push`) and to print it (`pack spec`) without the API; the API checks every push again.
// pack-format.test.ts pins it to the published schema file of the docs site.

import { parse } from "yaml";

export const PACK_FORMAT_VERSION = 1;
export const PACK_SCHEMA_ID = "https://docs.orcanaut.com/schemas/task-pack-v1.json";

/** Most tasks a pushed pack may hold. */
export const MAX_PACK_TASKS = 100;

const COMMIT = { type: "string", pattern: "^[0-9a-f]{40}$", description: "A full commit id (40 hex characters) of the project's repository, pushed to GitHub" } as const;
const NAME = "^[a-z0-9][a-z0-9-]*$";
export const TASK_ID_PATTERN = "^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$";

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
        skill: { type: "string", pattern: NAME, description: "The skill the tasks are written for (its name in Orcanaut)" },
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
      },
    },
    task: {
      title: "<task>/task.yaml",
      type: "object",
      required: ["id", "baseCommit"],
      properties: {
        id: { type: "string", pattern: TASK_ID_PATTERN, description: "The task's id: the same as its folder's name" },
        title: { type: "string", minLength: 1, maxLength: 200, description: "A short title" },
        source: { enum: ["authored", "generated", "history"], description: "How the task was made" },
        difficulty: { enum: ["easy", "medium", "hard"] },
        baseCommit: { ...COMMIT, description: "The starting state: the agent starts from this commit, and the hidden tests must fail there" },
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
        score: { type: "number" },
        signals: { type: "object" },
        metadata: { type: "object", description: "Free metadata, kept with the task" },
      },
    },
  },
} as const;

/** The folder layout, for people (orcanaut pack spec prints it). */
export const PACK_LAYOUT = `<pack>/
  pack.yaml            manifest: formatVersion 1, skill, repo (owner/name), commit; optional name, source, generatedAt, target, author
  brief.md             optional: what the skill is for, as the tasks see it
  <task-id>/           one folder per task, named after its id
    task.yaml          id, baseCommit (the starting commit); optional title, difficulty (easy|medium|hard), testArgs, why, behaviours, metadata
    instruction.md     what the agent is asked to do (it never sees the rest of the folder)
    tests/…            the hidden tests at their repository paths (tests/src/Foo.Tests/BarTests.cs → src/Foo.Tests/BarTests.cs)
    solution.patch     the reference solution: a git diff that applies at baseCommit (production code only)
    tests.feature      optional: one Gherkin scenario per hidden test case (documentation only)

A task is valid when, at baseCommit with its tests/ copied in, the project's test command fails (with testArgs, when
set), and passes, the whole suite, once solution.patch is applied. baseCommit must be pushed to the repository on
GitHub: Orcanaut checks every task again in its sandbox before an eval may use the pack.`;

export const PACK_FILE = "pack.yaml";
export const TASK_FILES = { spec: "task.yaml", instruction: "instruction.md", solution: "solution.patch", tests: "tests/" } as const;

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
  if (Array.isArray(value) && schema.items) value.forEach((v, i) => out.push(...schemaProblems(schema.items as Schema, v, `${path}[${i}]`)));
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    for (const k of (schema.required as string[] | undefined) ?? []) if (!(k in o) || o[k] === null || o[k] === undefined) out.push(`${path ? `${path}.` : ""}${k}: required`);
    const props = (schema.properties ?? {}) as Record<string, Schema>;
    for (const [k, s] of Object.entries(props)) if (k in o && o[k] !== undefined && o[k] !== null) out.push(...schemaProblems(s, o[k], path ? `${path}.${k}` : k));
  }
  return out;
}

// ------------------------------------------------------------------ the whole folder

export interface PackFileCheck {
  /** problems that make the pack unusable, each naming its file */
  errors: string[];
  /** pack.yaml, parsed (when it parses) */
  manifest?: Record<string, unknown>;
  /** the task ids, sorted */
  tasks: string[];
  /** per task: its task.yaml, parsed */
  specs: Record<string, Record<string, unknown>>;
}

const text = (b: Buffer | string | undefined) => (b === undefined ? undefined : typeof b === "string" ? b : b.toString("utf8"));

/**
 * Checks a pack's files against the format: pack.yaml and every task.yaml against the schema, the files each task needs,
 * folder names equal to ids, the solution a git diff. `files` maps paths relative to the pack folder (with /) to bytes.
 * Nothing is run here: that the tests fail and pass is checked in a sandbox (or by `orcanaut pack validate`).
 */
export function checkPackFiles(files: Map<string, Buffer | string>, o: { skill?: string } = {}): PackFileCheck {
  const errors: string[] = [];
  const specs: Record<string, Record<string, unknown>> = {};
  const yamlOf = (path: string): unknown => {
    try { return parse(text(files.get(path)) ?? ""); } catch (e) { errors.push(`${path}: not valid YAML (${(e as Error).message.split("\n")[0]})`); return undefined; }
  };
  let manifest: Record<string, unknown> | undefined;
  if (!files.has(PACK_FILE)) errors.push(`${PACK_FILE}: missing (the manifest at the top of the pack folder)`);
  else {
    const m = yamlOf(PACK_FILE);
    if (m !== undefined) {
      errors.push(...schemaProblems(PACK_SCHEMA.$defs.manifest as unknown as Schema, m).map((p) => `${PACK_FILE}: ${p}`));
      if (m && typeof m === "object" && !Array.isArray(m)) manifest = m as Record<string, unknown>;
    }
    if (manifest && o.skill && typeof manifest.skill === "string" && manifest.skill !== o.skill) {
      errors.push(`${PACK_FILE}: skill is ${manifest.skill}, but the pack is pushed for skill ${o.skill}`);
    }
  }
  const folders = new Set<string>();
  for (const p of files.keys()) {
    const i = p.indexOf("/");
    if (i > 0) folders.add(p.slice(0, i));
    else if (p !== PACK_FILE && p !== "brief.md" && !p.startsWith(".")) errors.push(`${p}: unexpected file at the top of the pack (only pack.yaml, brief.md and task folders)`);
  }
  const tasks = [...folders].filter((d) => !d.startsWith(".")).sort();
  for (const id of tasks) {
    const has = (f: string) => files.has(`${id}/${f}`);
    if (!has(TASK_FILES.spec)) { errors.push(`${id}/: not a task folder (no task.yaml)`); continue; }
    const y = yamlOf(`${id}/${TASK_FILES.spec}`);
    if (y !== undefined) {
      errors.push(...schemaProblems(PACK_SCHEMA.$defs.task as unknown as Schema, y).map((p) => `${id}/task.yaml: ${p}`));
      if (y && typeof y === "object" && !Array.isArray(y)) {
        specs[id] = y as Record<string, unknown>;
        if (typeof specs[id]!.id === "string" && specs[id]!.id !== id) errors.push(`${id}/task.yaml: id is ${String(specs[id]!.id)}, but the folder is ${id} (they must be the same)`);
      }
    }
    if (!new RegExp(TASK_ID_PATTERN).test(id)) errors.push(`${id}/: the folder name is not a valid task id (${TASK_ID_PATTERN})`);
    const instruction = text(files.get(`${id}/${TASK_FILES.instruction}`));
    if (instruction === undefined) errors.push(`${id}/instruction.md: missing`);
    else if (!instruction.trim()) errors.push(`${id}/instruction.md: empty`);
    const patch = text(files.get(`${id}/${TASK_FILES.solution}`));
    if (patch === undefined) errors.push(`${id}/solution.patch: missing`);
    else if (!/^diff --git a\/\S/m.test(patch)) errors.push(`${id}/solution.patch: not a git diff (make it with git diff at the starting commit)`);
    const testFiles = [...files.keys()].filter((p) => p.startsWith(`${id}/${TASK_FILES.tests}`));
    if (!testFiles.length) errors.push(`${id}/tests/: no hidden test files`);
    if (patch && testFiles.length) {
      const changed = new Set([...patch.matchAll(/^diff --git a\/.+? b\/(.+)$/gm)].map((m) => m[1]!));
      for (const f of testFiles) {
        const repoPath = f.slice(`${id}/${TASK_FILES.tests}`.length);
        if (changed.has(repoPath)) errors.push(`${id}/solution.patch: changes ${repoPath}, a hidden test file (the solution changes production code only)`);
      }
    }
  }
  if (!tasks.length && files.has(PACK_FILE)) errors.push("no task folders (each task is a folder with task.yaml, instruction.md, tests/ and solution.patch)");
  if (tasks.length > MAX_PACK_TASKS) errors.push(`${tasks.length} tasks: at most ${MAX_PACK_TASKS}`);
  return { errors, ...(manifest ? { manifest } : {}), tasks, specs };
}
