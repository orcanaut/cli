// The project settings' JSON Schema, bundled with this CLI version (settings-schema-bundled.ts, a copy of what Orcanaut
// Cloud publishes at docs.orcanaut.com/schemas/project-settings-v3.json; `node scripts/sync-settings-schema.mjs <cloud
// checkout>` refreshes it): the units `orcanaut project settings get` and `orcanaut skill settings get` print.
import { PROJECT_SETTINGS_SCHEMA } from "./settings-schema-bundled.js";

/** Keys that had a unit in their name (renamed 18 Dec 2026, before schema v1): the new key and its unit. */
export const RENAMED_SETTINGS_KEYS: Record<string, { to: string; unit: string }> = {
  budgetUsd: { to: "budget", unit: "USD" },
  memoryMb: { to: "memory", unit: "GB, e.g. 8 for 8192 MB" },
  maxIncreasePct: { to: "maxIncrease", unit: "percent, e.g. 20" },
};

export interface JsonSchema {
  $id?: string;
  title?: string;
  properties?: Record<string, JsonSchema>;
  additionalProperties?: boolean | JsonSchema;
  anyOf?: JsonSchema[];
  [k: string]: unknown;
}

/** The schema of the value at a dotted path (an object option of a union; a skill's pack for taskSets.<skill>). */
function schemaAt(path: readonly string[], schema: JsonSchema = PROJECT_SETTINGS_SCHEMA): JsonSchema | undefined {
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

/** A number with its unit for output: $5, 8 GB, 20%, 5 points. */
export function withUnit(value: unknown, unit: string | undefined): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (typeof value !== "number" || !unit) return text;
  if (unit === "USD") return `$${value}`;
  if (unit === "%") return `${value}%`;
  return `${value} ${unit}`;
}
