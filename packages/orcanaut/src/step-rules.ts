// Rules about how the agent works ("run the tests after the last edit"): no rule check over the files can see them, the run's steps
// can. tasks.yaml gives such a rule a check and three short records of steps that prove it. The shape and the proof as
// Orcanaut Cloud checks them (its engine/packages/domain/src/step-rules.ts). No I/O.

/** The checks a rule may have: a command ran (afterLastEdit: after the last change), a command never ran, a file was read. */
interface StepCheck { kind: "command" | "notCommand" | "read"; pattern: string; afterLastEdit?: boolean }
const STEP_CHECK_KINDS = ["command", "notCommand", "read"] as const;
/** Records of steps, one text per step: "run <command>", "edit <path>" or "read <path>". */
interface StepRecords { kept: string[][]; broken: string[] }

const MAX_PATTERN = 200, MAX_RECORD_STEPS = 20, MAX_STEP_CHARS = 300;
const STEP = /^(run|edit|read) (\S[^\n]*)$/;

interface Step { kind: "run" | "edit" | "read"; text: string }
const parseStep = (s: string): Step => { const m = STEP.exec(s)!; return { kind: m[1] as Step["kind"], text: m[2]! }; };
/** Files the agent gets without reading them. */
const CONTEXT_FILES = ["CLAUDE.md", ".claude/CLAUDE.md", "AGENTS.md", "GEMINI.md"];

/** A rule's check as tasks.yaml has it, or null when it has none of a usable shape. Runs no pattern. */
function stepCheckOf(rule: Record<string, unknown>): StepCheck | null {
  const c = rule.check as Record<string, unknown> | null | undefined;
  if (!c || typeof c !== "object" || typeof c.pattern !== "string" || !c.pattern || c.pattern.length > MAX_PATTERN) return null;
  if (!STEP_CHECK_KINDS.includes(c.kind as StepCheck["kind"])) return null;
  return { kind: c.kind as "command", pattern: c.pattern, ...(c.kind === "command" && c.afterLastEdit === true ? { afterLastEdit: true } : {}) };
}

const recordsOf = (rule: Record<string, unknown>): StepRecords | null => {
  const s = rule.steps as Record<string, unknown> | null | undefined;
  const record = (x: unknown): x is string[] => Array.isArray(x) && x.length > 0 && x.length <= MAX_RECORD_STEPS && x.every((l) => typeof l === "string" && l.length <= MAX_STEP_CHARS && STEP.test(l));
  return s && typeof s === "object" && Array.isArray(s.kept) && s.kept.every(record) && record(s.broken) ? { kept: s.kept, broken: s.broken } : null;
};

/** What is wrong with the shape of a rule's check and records; empty for a rule without a check. Runs no pattern (the API asks this of an upload). */
export function stepRuleShape(rule: Record<string, unknown>): string[] {
  if (rule.check === undefined && rule.steps === undefined) return [];
  const id = String(rule.id);
  if (!stepCheckOf(rule)) return [`rules: ${id}: check needs a kind (${STEP_CHECK_KINDS.join(", ")}) and a pattern of at most ${MAX_PATTERN} characters`];
  const r = recordsOf(rule);
  if (!r) return [`rules: ${id}: steps needs kept (two records) and broken (one), each a list of at most ${MAX_RECORD_STEPS} steps "run <command>", "edit <path>" or "read <path>"`];
  if (r.kept.length < 2 || new Set(r.kept.map((x) => JSON.stringify(x))).size !== r.kept.length) return [`rules: ${id}: steps.kept needs two different records: the second keeps the rule with another command or file`];
  return [];
}

type State = "kept" | "broken" | "not measured";
const re = (p: string) => new RegExp(p, "i");
/** The words of a shell command, quotes and separators (; | & < > ( )) removed. */
const words = (command: string) => command.split(/[\s;|&<>()]+/).map((w) => w.replace(/^["']+|["']+$/g, "")).filter(Boolean);

/** How a record comes out, as Orcanaut reads a run that changed a file. */
function stateOf(check: StepCheck, steps: Step[]): State {
  if (!steps.length) return "not measured";
  const runs = steps.filter((s) => s.kind === "run" && re(check.pattern).test(s.text));
  if (check.kind === "notCommand") return runs.length ? "broken" : "kept";
  if (check.kind === "read") return steps.some((s) => (s.kind === "run" ? [s.text, ...words(s.text)] : [s.text]).some((w) => re(check.pattern).test(w))) ? "kept" : "broken";
  if (!check.afterLastEdit) return runs.length ? "kept" : "broken";
  const last = steps.findLastIndex((s) => s.kind === "edit");
  return last < 0 ? "not measured" : steps.lastIndexOf(runs.at(-1)!) >= last && runs.length ? "kept" : "broken";
}

/**
 * Tries a rule's check on its records: both that keep the rule must come out kept, the broken one broken. The fourth
 * case, a run that changed nothing, is nothing to check by itself. Runs the author's pattern: only where the author's
 * own pack is checked or run.
 */
export function stepRuleProblems(rule: Record<string, unknown>): string[] {
  const shape = stepRuleShape(rule);
  if (shape.length || rule.check === undefined) return shape;
  const id = String(rule.id), check = stepCheckOf(rule)!, records = recordsOf(rule)!;
  try { new RegExp(check.pattern, "i"); } catch { return [`rules: ${id}: check.pattern is not a regular expression`]; }
  const context = CONTEXT_FILES.find((f) => check.kind === "read" && new RegExp(check.pattern, "i").test(f));
  if (context) return [`rules: ${id}: the agent gets ${context} without reading it, so its steps cannot show whether the rule was kept`];
  const out: string[] = [];
  const state = (record: string[]) => stateOf(check, record.map(parseStep));
  records.kept.forEach((r, i) => { const s = state(r); if (s !== "kept") out.push(`rules: ${id}: steps.kept ${i + 1} comes out ${s}, not kept: the check must accept every right way to keep the rule`); });
  if (state(records.broken) !== "broken") out.push(`rules: ${id}: steps.broken comes out ${state(records.broken)}, not broken: the check cannot see the rule`);
  return out;
}
