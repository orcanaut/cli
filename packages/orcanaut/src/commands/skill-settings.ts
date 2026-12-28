// skill settings get | set | unset: a skill's or plugin's required rules; its eval budget and gate limits are the project's.
import { seg } from "../api.js";
import type { Ctx } from "../context.js";
import { EXIT, ExitError } from "../errors.js";
import { table, usd } from "../format.js";
import type { SkillSettings } from "../types.js";
import { flatten, getAt, keyPath, parseValue, refuseRenamed, setAt, showAt, type Doc, type Json } from "./projects.js";

/** The API's names of where a value was set, for people. */
const FROM: Record<string, string> = { plan: "plan default" };
const setIn = (x: { from: string }) => FROM[x.from] ?? x.from;
/** A rule as the API sends it: its ID, or the ID with the skill it belongs to. */
const ruleName = (x: Json) => (x && typeof x === "object" && !Array.isArray(x) ? String(x.ruleId) : String(x));
const shown = (key: string, v: Json) => (key === "evalBudget" ? usd(v as number) : Array.isArray(v) ? v.map(ruleName).join(", ") || "none" : showAt(key, v));

function pathOf(key: string): string[] {
  refuseRenamed(key);
  if (key !== "evalBudget" && !/^gate\../.test(key)) throw new ExitError(EXIT.config, `"${key}" is not a skill's setting: use gate.requiredRules`);
  return keyPath(key);
}

/** The only key a skill or plugin sets itself. */
const OWN = "gate.requiredRules";
function ownPath(key: string): string[] {
  const path = pathOf(key);
  if (key !== OWN) throw new ExitError(EXIT.config, `${key} is set on the project, not on a skill or plugin: orcanaut project settings set ${key} <value> --project <name>. A skill has only ${OWN}`);
  return path;
}

async function read(ctx: Ctx, org: string, skill: string) {
  const r = await ctx.api().send<SkillSettings>("GET", `/v2/orgs/${seg(org)}/skills/${seg(skill)}/settings`);
  return { ...r.data, etag: r.headers.get("etag") ?? `"${r.data.version}"` };
}

export async function skillSettingsGet(ctx: Ctx, skill: string, key: string | undefined, o: { json?: boolean }) {
  const path = key === undefined ? undefined : pathOf(key);
  const s = await read(ctx, await ctx.org(), skill);
  const { evalBudget, gate } = s.effective;
  if (key && path) {
    // what the next eval runs with, whoever set it
    const v = key === "evalBudget" ? evalBudget.value : getAt((gate[path[1]!] ?? {}) as unknown as Doc, ["value", ...path.slice(2)]);
    if (v === undefined) throw new ExitError(EXIT.config, `${key} is not set for ${skill}`);
    return o.json ? ctx.json(v) : ctx.out(shown(key, v));
  }
  if (o.json) {
    const { etag: _, ...answer } = s;
    return ctx.json(answer);
  }
  ctx.info(`What evals of ${skill} run with${s.version ? ` (its own settings: version ${s.version})` : " (it has no settings of its own)"}`);
  const rows = [["evalBudget", shown("evalBudget", evalBudget.value), setIn(evalBudget)]];
  for (const [name, rule] of Object.entries(gate)) {
    for (const [k, v] of flatten({ [name]: rule.value as Json }, "gate.")) rows.push([k, shown(k, v), setIn(rule)]);
  }
  ctx.out(table(["KEY", "VALUE", "SET IN"], rows));
}

export async function skillSettingsSet(ctx: Ctx, skill: string, key: string, raw: string, o: { json?: boolean }) {
  const value = parseValue(raw);
  // rule IDs may be typed as text: R1,R4
  return change(ctx, skill, key, typeof value === "string" ? value.split(",").map((x) => x.trim()).filter(Boolean) : value, o);
}

export async function skillSettingsUnset(ctx: Ctx, skill: string, key: string, o: { json?: boolean }) {
  return change(ctx, skill, key, undefined, o);
}

async function change(ctx: Ctx, skill: string, key: string, value: Json | undefined, o: { json?: boolean }) {
  const path = ownPath(key);
  const org = await ctx.org();
  const s = await read(ctx, org, skill);
  const doc = s.settings as Doc;
  if (value === undefined && getAt(doc, path) === undefined) {
    if (o.json) return ctx.json(s.settings);
    return ctx.out(`${key} is not set on ${skill}; nothing changed.`);
  }
  setAt(doc, path, value);
  // `unset` leaves no empty object behind
  for (let i = path.length - 1; i > 0; i--) {
    const at = getAt(doc, path.slice(0, i));
    if (at && typeof at === "object" && !Object.keys(at).length) setAt(doc, path.slice(0, i), undefined);
  }
  const saved = await ctx.api().request<SkillSettings>("PUT", `/v2/orgs/${seg(org)}/skills/${seg(skill)}/settings`, { body: doc, headers: { "if-match": s.etag } });
  if (o.json) return ctx.json(saved);
  ctx.out(value === undefined
    ? `Removed ${key} from the settings of ${skill} (version ${saved.version}).`
    : `Set ${key} = ${shown(key, value)} in the settings of ${skill} (version ${saved.version}).`);
}
