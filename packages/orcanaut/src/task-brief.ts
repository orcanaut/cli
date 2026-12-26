// What a task asks for (<task>/instruction.md): a title, a description and, when they help, acceptance criteria. One file in
// one fixed form, read and checked only here. A copy of Orcanaut Cloud's engine/packages/domain/src/task-brief.ts, so that
// generation, the check of a push and `tasks validate` say the same.
// The agent always gets the file as it is, the same for every version and without the skill; the parts are for people and checks.

/** The form, as people and coding agents are shown it (PACK_LAYOUT). */
export const TASK_BRIEF_FORM = `# <title: a few words that name the change>

<description: what to do and why, in one or more paragraphs>

## Acceptance criteria

- <optional section: usually 2 to 4 short points, each one can be checked>`;

/** Longest title: the same as task.yaml's title. */
const MAX_TITLE = 200;

interface TaskBrief {
  /** null: the task was written before the form, and description is its whole text */
  title: string | null;
  description: string;
  /** each point as Markdown, without its bullet; empty when the task has none */
  criteria: string[];
}

const CRITERIA_HEADING = /^##[ \t]+acceptance criteria:?(?:[ \t]+#+)?$/i;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const BULLET = /^ ?(?:[-*+]|\d{1,3}[.)])(?:\s+(.*))?$/;

/** Where the criteria headings are, outside code blocks. */
function criteriaHeadings(lines: string[]): number[] {
  const out: number[] = [];
  let fence: string | null = null;
  lines.forEach((l, i) => {
    const f = FENCE.exec(l)?.[1];
    if (f && fence === null) fence = f;
    else if (f && l.trim() === f && f[0] === fence![0] && f.length >= fence!.length) fence = null;
    else if (fence === null && l.length < 200 && CRITERIA_HEADING.test(l.trim())) out.push(i);
  });
  return out;
}

/** The list's points; null when the section holds anything but one list. */
function points(lines: string[]): string[] | null {
  const out: string[][] = [];
  for (const l of lines) {
    const b = BULLET.exec(l);
    if (b) out.push([(b[1] ?? "").replace(/^\[[ xX]\]\s+/, "")]);
    else if (!l.trim()) out.at(-1)?.push("");
    else if (out.length && /^\s{2,}\S/.test(l)) out.at(-1)!.push(l.replace(/^\s{2,4}/, ""));
    else return null;
  }
  return out.map((p) => p.join("\n").trim());
}

/**
 * A task's text in its parts. `problems`: what is wrong with it, for its author. `old`: it uses nothing of the form (written
 * before it), which is allowed. A text with any problem is shown whole as the description, so nothing of it is ever lost.
 */
export function readTaskBrief(instruction: string): { brief: TaskBrief; problems: string[]; old: boolean } {
  const whole = instruction.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  const lines = whole.split("\n");
  const head = /^#(?!\S)/.test(lines[0]!);
  const title = head ? lines[0]!.slice(1).trim() : null;
  const at = criteriaHeadings(lines);
  const description = lines.slice(head ? 1 : 0, at[0] ?? lines.length).join("\n").trim();
  const criteria = at.length ? points(lines.slice(at[0]! + 1)) : [];
  const problems: string[] = [];
  if (!title) problems.push('no title: start the file with "# <title>", a few words that name the change');
  else if (title.length > MAX_TITLE) problems.push(`the title has ${title.length} characters, at most ${MAX_TITLE}: keep it to a few words and put the rest in the description`);
  if (!description) problems.push("no description: under the title, say what to do and why");
  if (at.length > 1) problems.push('"## Acceptance criteria" is there more than once: keep one list, at the end of the file');
  else if (criteria === null) problems.push('"## Acceptance criteria" is not a list: write each point on its own line that starts with "- ", with nothing else after the heading');
  else if (at.length && (!criteria.length || criteria.some((c) => !c))) problems.push('"## Acceptance criteria" is empty or has an empty point: write the points, or leave the heading out');
  return { brief: problems.length ? { title: null, description: whole, criteria: [] } : { title, description, criteria: criteria! }, problems, old: !head && !at.length };
}

/**
 * What the author of a pack is told about one task's text. A text that uses the form must keep it (errors). One written before
 * the form goes on working (a warning), so a pack made earlier can be pushed and its unchanged tasks stay as they are.
 */
export function taskBriefCheck(instruction: string): { errors: string[]; warnings: string[] } {
  const { problems, old } = readTaskBrief(instruction);
  if (!old) return { errors: problems, warnings: [] };
  return { errors: [], warnings: ["has no title and is shown whole as the description. Write it as a title (# …), a description and optional acceptance criteria (orcanaut tasks spec)"] };
}
