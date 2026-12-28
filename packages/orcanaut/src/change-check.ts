// Public task predicates. Only read canonical, zero-context diffs from Git, never raw submitted patches.
export const OPERATORS = ["contains", "excludes", "startsWith", "endsWith", "equals"] as const;
export interface ChangeCheck {
  path: string;
  op: typeof OPERATORS[number];
  value: string;
  where?: string;
  mode?: "all" | "some";
}
type Rule = { ai?: true; id: string; checks?: ChangeCheck[] };
export const migrateChecks = "Copy the task folder, replace legacy test files and selectors with rules[].checks in task.yaml, then validate and push the copy.";
export const CHECK_SCHEMA = {
  type: "array", minItems: 1, maxItems: 16,
  items: { type: "object", required: ["path", "op", "value"], additionalProperties: false,
    properties: {
      path: { type: "string", minLength: 1, maxLength: 240, description: "Repository path with up to one * matching any text, including /" },
      op: { type: "string", enum: OPERATORS },
      value: { type: "string", minLength: 1, maxLength: 256 },
      where: { type: "string", minLength: 1, maxLength: 256, description: "Select added lines containing this literal" },
      mode: { type: "string", enum: ["all", "some"], description: "Default all. Empty selection never passes." },
    } },
} as const;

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
    const literal = (x: unknown, n = 256) => typeof x === "string" && x.trim() && x.length <= n && !/[\0\r\n]/.test(x);
    for (const c of r.checks) {
      if (!c || !literal(c.path, 240) || c.path.split("*").length > 2 || c.path.includes("\\") ||
        c.path.split("/").some((x: string) => !x || [".", "..", ".git"].includes(x)) ||
        !OPERATORS.includes(c.op) || !literal(c.value) || ("where" in c && !literal(c.where)) ||
        ("mode" in c && !["all", "some"].includes(c.mode)) || Object.keys(c).some(k => !(Object.hasOwn(CHECK_SCHEMA.items.properties, k))))
        throw Error(r.id + ": invalid check. Supply path, op, value and optional where and mode.");
    }
  }
}
