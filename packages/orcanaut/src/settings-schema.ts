// The project settings' JSON Schema (v1), bundled with this CLI version (settings-schema-bundled.ts, a copy of
// what Orcanaut Cloud publishes at docs.orcanaut.com/schemas/project-settings-v1.json; `node scripts/sync-settings-schema.mjs <cloud checkout>` refreshes it),
// and a small validator for the keywords it uses, so `orcanaut project settings validate` works offline without a
// JSON Schema dependency. Unknown keys are refused with the closest valid key, as the API does.
import { PROJECT_SETTINGS_SCHEMA } from "./settings-schema-bundled.js";

export const SETTINGS_SCHEMA_URL = PROJECT_SETTINGS_SCHEMA.$id!;

/** Keys that had a unit in their name (renamed 18 Dec 2026, before schema v1): the new key and its unit. */
export const RENAMED_SETTINGS_KEYS: Record<string, { to: string; unit: string }> = {
  budgetUsd: { to: "budget", unit: "USD" },
  memoryMb: { to: "memory", unit: "GB, e.g. 8 for 8192 MB" },
  maxIncreasePct: { to: "maxIncrease", unit: "percent, e.g. 20" },
};

export interface JsonSchema {
  $id?: string;
  type?: string | string[];
  title?: string;
  description?: string;
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
  propertyNames?: JsonSchema;
  required?: string[];
  items?: JsonSchema;
  anyOf?: JsonSchema[];
  enum?: unknown[];
  const?: unknown;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  multipleOf?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minItems?: number;
  maxItems?: number;
  [k: string]: unknown;
}

export interface SettingsIssue { path: string; message: string; suggestion?: string }

/** The schema this CLI version was built with. */
export const bundledSettingsSchema = (): JsonSchema => PROJECT_SETTINGS_SCHEMA;

/** The schema of the value at a dotted path (an object option of a union; a skill's pack for packs.<skill>). */
export function schemaAt(path: readonly string[], schema: JsonSchema = PROJECT_SETTINGS_SCHEMA): JsonSchema | undefined {
  let cur: JsonSchema | undefined = schema;
  for (const k of path) {
    const options: JsonSchema[] = cur?.anyOf ? cur.anyOf : cur ? [cur] : [];
    const o = options.find((x) => x.properties?.[k] || typeof x.additionalProperties === "object");
    cur = o?.properties?.[k] ?? (typeof o?.additionalProperties === "object" ? o.additionalProperties : undefined);
  }
  return cur;
}

/** A key's unit from its title ("Budget (USD)", "Memory (GB)", "Largest drop (points)", "… (%)"), else undefined. */
export function unitAt(path: readonly string[], schema?: JsonSchema): string | undefined {
  const s = schemaAt(path, schema);
  const o = s?.anyOf?.find((x) => x.title) ?? s;
  return /\(([^)]+)\)\s*$/.exec(o?.title ?? "")?.[1];
}

/** A number with its unit for output: $5, 8 GB, 20 %, 5 points. */
export function withUnit(value: unknown, unit: string | undefined): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (typeof value !== "number" || !unit) return text;
  if (unit === "USD") return `$${value}`;
  if (unit === "%") return `${value} %`;
  return `${value} ${unit}`;
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/** The valid key closest to an unknown one, when it is close enough to be a typo (as the API's closestKey). */
export function closestKey(key: string, valid: readonly string[]): string | undefined {
  const k = key.toLowerCase();
  let best: string | undefined, bestD = Infinity;
  for (const v of valid) {
    const d = distance(k, v.toLowerCase());
    if (d < bestD) { best = v; bestD = d; }
  }
  return best !== undefined && bestD <= Math.max(1, Math.min(3, Math.floor(best.length / 3))) ? best : undefined;
}

const typeName = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
const fits = (t: string, v: unknown) => t === typeName(v) || (t === "number" && typeof v === "number");
const join = (path: string, k: string | number) => (path ? `${path}.${k}` : String(k));

/** Problems of a value against a schema: unknown keys first (with the closest valid key), then wrong values. */
export function validateSettings(value: unknown, schema: JsonSchema): SettingsIssue[] {
  const out: SettingsIssue[] = [];
  check(value, schema, "", out);
  return out.sort((a, b) => Number(!a.message.startsWith("unknown key")) - Number(!b.message.startsWith("unknown key")));
}

function check(v: unknown, s: JsonSchema, path: string, out: SettingsIssue[]): void {
  const at = path || "(settings)";
  if (s.anyOf) {
    const tries = s.anyOf.map((o) => { const r: SettingsIssue[] = []; check(v, o, path, r); return r; });
    if (tries.some((r) => r.length === 0)) return;
    // the option of the value's type says what is wrong; else every option's expectation
    const same = s.anyOf.findIndex((o) => (o.type === undefined && o.const === undefined) || (typeof o.type === "string" && fits(o.type, v)) || (o.const !== undefined && typeName(o.const) === typeName(v)));
    if (same >= 0 && s.anyOf.filter((o) => typeof o.type === "string" && fits(o.type, v)).length <= 1) { out.push(...tries[same]!); return; }
    out.push({ path: at, message: `expected ${s.anyOf.map(describe).join(" or ")}` });
    return;
  }
  if (s.const !== undefined && v !== s.const) { out.push({ path: at, message: `expected ${JSON.stringify(s.const)}` }); return; }
  if (s.enum && !s.enum.some((e) => e === v)) { out.push({ path: at, message: `expected one of ${s.enum.map((e) => JSON.stringify(e)).join(", ")}` }); return; }
  const types = s.type === undefined ? [] : Array.isArray(s.type) ? s.type : [s.type];
  if (types.length && !types.some((t) => fits(t, v))) { out.push({ path: at, message: `expected ${types.join(" or ")}, got ${typeName(v)}` }); return; }
  if (typeof v === "number") {
    if (s.minimum !== undefined && v < s.minimum) out.push({ path: at, message: `at least ${s.minimum}` });
    if (s.maximum !== undefined && v > s.maximum) out.push({ path: at, message: `at most ${s.maximum}` });
    if (s.exclusiveMinimum !== undefined && v <= s.exclusiveMinimum) out.push({ path: at, message: `more than ${s.exclusiveMinimum}` });
    if (s.exclusiveMaximum !== undefined && v >= s.exclusiveMaximum) out.push({ path: at, message: `less than ${s.exclusiveMaximum}` });
    if (s.multipleOf !== undefined && Math.abs(v / s.multipleOf - Math.round(v / s.multipleOf)) > 1e-9) out.push({ path: at, message: `a multiple of ${s.multipleOf}` });
  }
  if (typeof v === "string") {
    if (s.minLength === 1 && v && !v.trim()) out.push({ path: at, message: "must not be blank" });
    if (/^packs\.[^.]+\.dir$/.test(path) && (v.trim().startsWith("/") || v.trim().split("/").includes(".."))) {
      out.push({ path: at, message: "expected a folder inside the repository" });
    }
    if (s.minLength !== undefined && v.length < s.minLength) out.push({ path: at, message: s.minLength === 1 ? "must not be empty" : `at least ${s.minLength} characters` });
    if (s.maxLength !== undefined && v.length > s.maxLength) out.push({ path: at, message: `at most ${s.maxLength} characters` });
    if (s.pattern !== undefined && !new RegExp(s.pattern, "u").test(v)) out.push({ path: at, message: `must match ${s.pattern}` });
  }
  if (Array.isArray(v)) {
    if (s.minItems !== undefined && v.length < s.minItems) out.push({ path: at, message: `at least ${s.minItems} item${s.minItems === 1 ? "" : "s"}` });
    if (s.maxItems !== undefined && v.length > s.maxItems) out.push({ path: at, message: `at most ${s.maxItems} items` });
    if (s.items) v.forEach((x, i) => check(x, s.items!, join(path, i), out));
  }
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    // Cross-field rules in the API are not represented in JSON Schema.
    if (/^packs\.(?:[^.]+\.)?calibration$/.test(path)) {
      for (const key of ["min", "max"]) {
        const n = o[key];
        if (typeof n === "number" && n > 0 && n < 1) out.push({ path: join(path, key), message: "use percent, not a share" });
      }
      if (typeof o.min === "number" && typeof o.max === "number" && o.min > o.max) out.push({ path: join(path, "min"), message: "min must not be above max" });
    }
    if (/^packs\.(?:[^.]+\.)?difficulty$/.test(path) && typeof o.easy === "number" && typeof o.medium === "number" && typeof o.hard === "number"
      && Math.abs(o.easy + o.medium + o.hard - 100) >= 1e-6) out.push({ path, message: "easy, medium and hard must add up to 100 percent" });
    const props = s.properties ?? {};
    for (const r of s.required ?? []) if (!(r in o)) out.push({ path: join(path, r), message: "required" });
    for (const [k, x] of Object.entries(o)) {
      const p = join(path, k);
      if (props[k]) { check(x, props[k]!, p, out); continue; }
      const extra = s.additionalProperties;
      const nameOk = !s.propertyNames || (() => { const r: SettingsIssue[] = []; check(k, s.propertyNames!, p, r); return r.length === 0; })();
      const renamed = Object.entries(RENAMED_SETTINGS_KEYS).find(([old]) => old.toLowerCase() === k.toLowerCase())?.[1];
      if (renamed && props[renamed.to]) {
        const to = join(path, renamed.to);
        out.push({ path: p, message: `unknown key: renamed; use ${to} (${renamed.unit})`, suggestion: to });
        continue;
      }
      const near = closestKey(k, Object.keys(props));
      // a key the schema has no place for, or (packs.<skill>) one that is not an object but close to a known key
      if (extra === false || !nameOk || (typeof extra === "object" && near && typeName(x) !== "object")) {
        out.push(near ? { path: p, message: `unknown key; did you mean ${join(path, near)}?`, suggestion: join(path, near) }
          : { path: p, message: `unknown key; valid keys here: ${Object.keys(props).join(", ")}${typeof extra === "object" ? " or a skill's name" : ""}` });
        continue;
      }
      if (typeof extra === "object") check(x, extra, p, out);
    }
  }
}

function describe(s: JsonSchema): string {
  if (s.const !== undefined) return JSON.stringify(s.const);
  if (s.enum) return s.enum.map((e) => JSON.stringify(e)).join(" | ");
  return Array.isArray(s.type) ? s.type.join(" | ") : s.type ?? "a value";
}
