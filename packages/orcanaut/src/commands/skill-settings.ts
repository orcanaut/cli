// skill settings get | set | unset: a skill's or plugin's own eval budget, gate limits and required rules.
import { seg } from "../api.js";
import type { Ctx } from "../context.js";
import { EXIT, ExitError } from "../errors.js";
import { table, usd } from "../format.js";
import type { SkillSettings } from "../types.js";
import { flatten, getAt, keyPath, parseValue, refuseRenamed, setAt, showAt, type Doc, type Json } from "./projects.js";

/** The API's names of where a value was set, for people. */
const FROM: Record<string, string> = { plan: "plan default" };
const setIn = (x: { from: string; loosenedBy?: string }) => (FROM[x.from] ?? x.from) + (x.loosenedBy ? `, loosened by ${x.loosenedBy}` : "");
const shown = (key: string, v: Json) => (key === "evalBudget" ? usd(v as number) : Array.isArray(v) ? v.join(", ") || "none" : showAt(key, v));

function pathOf(key: string): string[] {
  refuseRenamed(key);
  if (key !== "evalBudget" && !/^gate\../.test(key)) throw new ExitError(EXIT.config, `"${key}" is not a skill's setting: use evalBudget or a key of gate, e.g. gate.rulesFollowed.maxDrop, gate.requiredRules`);
  return keyPath(key);
}

async function read(ctx: Ctx, org: string, skill: string) {
  const r = await ctx.api().send<SkillSettings>("GET", `/v1/orgs/${seg(org)}/skills/${seg(skill)}/settings`);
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
  return change(ctx, skill, key, key === "gate.requiredRules" && typeof value === "string" ? value.split(",").map((x) => x.trim()).filter(Boolean) : value, o);
}

export async function skillSettingsUnset(ctx: Ctx, skill: string, key: string, o: { json?: boolean }) {
  return change(ctx, skill, key, undefined, o);
}

async function change(ctx: Ctx, skill: string, key: string, value: Json | undefined, o: { json?: boolean }) {
  const path = pathOf(key);
  if (key === "evalBudget" && value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0.0001)) throw new ExitError(EXIT.config, `${key}: at least 0.0001 US dollars`);
  const org = await ctx.org();
  const s = await read(ctx, org, skill);
  const doc = s.settings as Doc;
  if (value === undefined && getAt(doc, path) === undefined) {
    if (o.json) return ctx.json(s.settings);
    return ctx.out(`${key} is not set on ${skill}; nothing changed.`);
  }
  setAt(doc, path, value);
  // a limit without its number is no limit: `unset gate.rulesFollowed.maxDrop` leaves no empty object behind
  for (let i = path.length - 1; i > 0; i--) {
    const at = getAt(doc, path.slice(0, i));
    if (at && typeof at === "object" && !Object.keys(at).length) setAt(doc, path.slice(0, i), undefined);
  }
  const saved = await ctx.api().request<SkillSettings>("PUT", `/v1/orgs/${seg(org)}/skills/${seg(skill)}/settings`, { body: doc, headers: { "if-match": s.etag } });
  if (o.json) return ctx.json(saved);
  ctx.out(value === undefined
    ? `Removed ${key} from the settings of ${skill} (version ${saved.version}).`
    : `Set ${key} = ${shown(key, value)} in the settings of ${skill} (version ${saved.version}).`);
}
