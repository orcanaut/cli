// What the pack check reads from the answers of a task (pack-format.ts): the project without a solution and the second
// correct solution, built differently from the reference (other names, files and structure). Pure: over test reports and
// patch texts, so that Orcanaut's sandbox and `tasks validate` say the same. A copy of Orcanaut Cloud's
// engine/packages/domain/src/answer-check.ts.
import { casesByRule, unescapeXml, type ReportCase } from "./test-report.js";

type Rule = { id: string; tests?: readonly string[] };
const listed = (names: string[]) => `${unescapeXml(names.slice(0, 3).join(", "))}${names.length > 3 ? ` and ${names.length - 3} more` : ""}`;

/**
 * The project without a solution: a rule's tests that pass there would count the rule as kept in a run that did nothing.
 * A rule with no case in the report is fine (the tests did not build), and so is a failing one: neither counts as kept.
 */
export function unsolvedProblem(cases: readonly ReportCase[], rules: readonly Rule[]): string | null {
  const by = casesByRule(cases.filter((c) => c.ran || c.nothing), rules).rules;
  for (const r of rules) {
    const mine = by.get(r.id) ?? [];
    if (mine.length && mine.every((c) => !c.failed && !c.nothing)) return `rule ${r.id}: its tests pass on the project without a solution, so a run that did nothing would count as keeping the rule. First check that the work the rule is about is there, and fail with a message that starts with "nothing to check" when it is not`;
  }
  return null;
}

const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A name as a word of its own; a file ("holds.js") where a path ends in it, with or without its extension. */
const mentions = (text: string, name: string): boolean => name.includes(".")
  ? new RegExp(`(?:\\b(?:from|import|require)\\s*\\(?\\s*["'\`][^"'\`\\n]*|["'\`]\\.[^"'\`\\n]*|(?=[^"'\`\\n]*\\.\\w+["'\`]))[/\\\\]${literal(name.replace(/\.[^.]+$/, ""))}(?:\\.\\w+)?["'\`]`).test(text) : new RegExp(`(?<![\\w$])${literal(name)}(?![\\w$])`).test(text);
const DECLARED = [/\bexport\s+(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(?:const|let|var|function\*?|class|interface|type|enum)\s+([\w$]+)/, /^(?:async\s+)?(?:def|class|func|fn)\s+(\w+)/, /\bpub(?:\([a-z]+\))?\s+(?:async\s+)?(?:fn|struct|enum|trait)\s+(\w+)/,
  /\b(?:public|internal)\b(?:\s+[\w<>[\],.?]+)*?\s+(\w+)\s*(?:<[^>]*>)?\s*(?:[({:;=]|$)/, /\b(?:module\.)?exports\.([\w$]+)\s*=/];
/** Names a patch introduces for others to use: new files ("holds.js"), and exported or public declarations on its added lines. */
export function introducedNames(patch: string): string[] {
  const out = new Set([...patch.matchAll(/^--- \/dev\/null\r?\n\+\+\+ b\/(.+?)\r?$/gm)].map((m) => m[1]!.split("/").at(-1)!).filter((f) => f.includes(".")));
  const old = patch.split("\n").filter((l) => /^[- ]/.test(l)).join("\n");
  for (const l of patch.split("\n").filter((x) => /^\+(?!\+\+ )/.test(x))) for (const re of DECLARED) {
    const name = re.exec(l.slice(1))?.[1];
    if (name && name.length > 2 && !mentions(old, name)) out.add(name);
  }
  return [...out];
}

/** The names the reference chose by itself (not in the instruction or the project) that the rule checks use. */
export const chosenNames = (o: { solution: string; tests: string; instruction: string; inProject: (name: string) => boolean }): string[] =>
  introducedNames(o.solution).filter((n) => mentions(o.tests, n) && !(n.includes(".") ? o.instruction.includes(n) : mentions(o.instruction, n)) && !o.inProject(n));
/** Of those names, the ones an answer uses too: it passes the checks, but does not show that they accept other names. */
export const sharedNames = (chosen: readonly string[], patch: string): string[] => {
  const files = introducedNames(patch), added = patch.split("\n").filter((l) => /^\+(?!\+\+ )/.test(l)).join("\n");
  return chosen.filter((n) => (n.includes(".") ? files.includes(n) : mentions(added, n)));
};

/**
 * The second correct solution: every rule check must read it as kept, or the check depends on something the task leaves
 * open. null when it does, else why not. Test cases of no rule are not read. missing: names the checks use and this
 * answer lacks; sameCases: the same rule checks ran as with the reference.
 */
export function alternativeProblem(o: { file: string; ok: boolean; cases: readonly ReportCase[]; sameCases: boolean; rules: readonly Rule[]; missing: readonly string[]; log: string }): string | null {
  const names = o.missing.length ? `The checks use ${listed(o.missing.map((n) => `"${n}"`))}, which only the reference solution has and the instruction does not name. ` : "";
  if (!o.cases.some((c) => c.ran)) return `${o.file}: no check ran: the answer does not build with the checks, or the test run broke. ${names}See ${o.log}`;
  if (!o.sameCases) return `${o.file}: other rule checks ran than with the reference solution. ${names}See ${o.log}`;
  const { rules } = casesByRule(o.cases.filter((c) => c.ran), o.rules);
  for (const r of o.rules) {
    const failed = (rules.get(r.id) ?? []).filter((c) => c.failed);
    if (failed.length) return `rule ${r.id}: ${listed(failed.map((c) => c.name))} refuses ${o.file}, a correct solution that keeps the rule another way${failed[0]!.message ? ` ("${failed[0]!.message}")` : ""}. ${names}Check what the rule asks, not how the reference does it, see ${o.log}`;
  }
  if (!o.ok && !o.cases.some((c) => c.failed)) return `${o.file}: the test command failed although no test did, see ${o.log}`;
  return null;
}
