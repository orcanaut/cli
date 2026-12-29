// The checks of a rule in task.yaml, as Orcanaut publishes them. The CLI looks at their form; Orcanaut reads the rest (paths
// inside a file, regular expressions) at the push and names what is wrong.
const OPERATORS = ["contains", "excludes", "startsWith", "endsWith", "equals", "matches"] as const;
const PLACES = ["added", "removed", "file", "text"] as const;
const FILE_STATES = ["exists", "missing", "changed", "unchanged"] as const;
const DATA_FORMATS = ["json", "yaml", "xml"] as const;
const MAX_TEXT = 256;
const KINDS = ["run", "read", "edit", "ask", "say"] as const;
const RESULTS = ["ok", "failed"] as const;
export type ChangeCheck = Record<string, unknown>;
type Rule = { ai?: true; id: string; checks?: ChangeCheck[] };
export const migrateChecks = "Copy the task folder, replace legacy test files and selectors with rules[].checks in task.yaml, then validate and push the copy.";
/** Another step a check of steps names. */
const other = (description: string) => ({ type: "object", required: ["step"], additionalProperties: false, description, properties: {
  step: { type: "string", enum: KINDS.filter((k) => k !== "say") }, op: { type: "string", enum: OPERATORS }, value: { type: "string", minLength: 1, maxLength: MAX_TEXT },
  ignoreCase: { type: "boolean" }, result: { type: "string", enum: RESULTS } } });
export const CHECK_SCHEMA = {
  type: "array", minItems: 1, maxItems: 16,
  items: { type: "object", additionalProperties: false,
    anyOf: [{ required: ["path", "op", "value"] }, { required: ["path", "file"] }, { required: ["path", "at"] }, { required: ["step"] }],
    properties: {
      path: { type: "string", minLength: 1, maxLength: 240, description: "Repository path with up to one * matching any text, including /. With *, a check of whole files reads the changed ones" },
      op: { type: "string", enum: OPERATORS, description: "matches: value is an RE2 regular expression" },
      value: { type: "string", minLength: 1, maxLength: MAX_TEXT },
      in: { type: "string", enum: PLACES, description: "What to read: added lines (default), removed lines, every line of the finished file, or the finished file as one text" },
      where: { type: "string", minLength: 1, maxLength: MAX_TEXT, description: "Select lines containing this literal" },
      mode: { type: "string", enum: ["all", "some"], description: "Default all. Empty selection never passes." },
      ignoreCase: { type: "boolean", description: "Upper and lower case are the same" },
      file: { type: "string", enum: FILE_STATES, description: "The file exists or is missing after the change, or was changed or unchanged by it" },
      at: { type: "string", minLength: 1, maxLength: MAX_TEXT, description: "Values in a JSON, YAML or XML file, by a path inside its root: jobs/*/name, Filters/Filter[@Type=a], @Version" },
      format: { type: "string", enum: DATA_FORMATS, description: "With at, when the file's extension does not say it" },
      split: { type: "string", minLength: 1, maxLength: 8, description: "With at: each value is a list with this separator" },
      count: { type: "integer", minimum: 0, description: "With at: exactly so many values" },
      among: { type: "string", minLength: 1, maxLength: MAX_TEXT, description: "With at: every value is also at this path" },
      unique: { const: true, description: "With at: no value is there twice" },
      same: { const: true, description: "With at: the values are the same as before the change" },
      step: { type: "string", enum: KINDS, description: "How the agent worked, instead of path: it ran a command, read or changed a file, asked the user, or says it in its final message. op and value compare the command, the path, the question or the message" },
      result: { type: "string", enum: RESULTS, description: "With step: run, how the command ended" },
      output: { type: "string", minLength: 1, maxLength: MAX_TEXT, description: "With step: run, what the command printed: an RE2 regular expression" },
      min: { type: "integer", minimum: 1, description: "With step: at least so many times. Default 1, or none with max" },
      max: { type: "integer", minimum: 0, description: "With step: at most so many times. 0: never" },
      after: other("With step: counts only after the last such step; with max alone, after the first"),
      before: other("With step: counts only before the first such step"),
    } },
} as const;

const literal = (x: unknown, n = MAX_TEXT): x is string => typeof x === "string" && !!x.trim() && x.length <= n && !/[\0\r\n]/.test(x);
type Field = { type?: string; enum?: readonly string[]; const?: unknown; maxLength?: number; minimum?: number; properties?: Record<string, Field> };
/** The values a field of a check may have, from the schema. */
function fits(value: unknown, s: Field): boolean {
  if (s.properties) return !!value && typeof value === "object" && "step" in value && Object.entries(value).every(([k, v]) => Object.hasOwn(s.properties!, k) && fits(v, s.properties![k]!));
  if ("const" in s) return value === s.const;
  if (s.enum) return s.enum.includes(value as string);
  if (s.type === "boolean") return typeof value === "boolean";
  if (s.type === "integer") return Number.isInteger(value) && (value as number) >= (s.minimum ?? 0);
  return literal(value, s.maxLength);
}
function wrongWith(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return "Supply path and op with value, file or at, or step";
  const c = raw as Record<string, unknown>, fields = CHECK_SCHEMA.items.properties as Record<string, Field>;
  for (const [k, v] of Object.entries(c)) {
    if (!Object.hasOwn(fields, k)) return `unknown field ${k}`;
    // a separator may be a space
    if (k === "split" ? typeof v !== "string" || !v || v.length > 8 : !fits(v, fields[k]!)) return `${k} is not valid`;
  }
  if ("step" in c) return "path" in c ? "path cannot be used with step" : null;
  const path = c.path;
  if (!literal(path, 240) || path.split("*").length > 2 || path.includes("\\") || path.split("/").some((x) => !x || [".", "..", ".git"].includes(x)))
    return "path is a path in the repository with at most one *";
  return CHECK_SCHEMA.items.anyOf.some((x) => x.required.every((k) => k in c)) ? null : "Supply op with value, file or at";
}

export function assertChecks(raw: unknown): asserts raw is Rule[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 32) throw Error("Supply 1–32 rules with checks");
  let total = 0;
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r.id !== "string" || !/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(r.id) || seen.has(r.id.toLowerCase())) throw Error("Invalid or duplicate rule id");
    seen.add(r.id.toLowerCase());
    if (r.ai === true && !("checks" in r) && !("tests" in r)) continue;
    if ("ai" in r || "tests" in r || !Array.isArray(r.checks) || !r.checks.length) throw Error(r.id + ": " + migrateChecks);
    if (r.checks.length > 16 || (total += r.checks.length) > 64) throw Error("At most 16 checks per rule and 64 per task");
    for (const [i, c] of r.checks.entries()) {
      const wrong = wrongWith(c);
      if (wrong) throw Error(`${r.id}: invalid check ${i + 1}. ${wrong}.`);
    }
  }
}
