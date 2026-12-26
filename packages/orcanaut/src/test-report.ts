// The test report of a test command: the per-test results (name and outcome) that check V4 needs to tell a rule's
// tests from the others. Read from /logs/verifier: JUnit XML (junit.xml) or TRX (*.trx, what dotnet test writes with
// --logger trx). For a test command it recognises, Orcanaut adds the reporter that needs no extra package; a command
// that already writes a report, or one it does not recognise, is left as it is. No I/O here. The same rules as Orcanaut
// Cloud's task check (its engine/packages/domain/src/test-report.ts): keep the two alike.

/** Where a test command writes its report: the sandbox's folder (on the host a folder of the check takes its place). */
export const REPORT_DIR = "/logs/verifier";

/** A test runner whose report Orcanaut can switch on from the command line. */
export type TestRunner = "dotnet test" | "pytest" | "vitest" | "node --test";

/**
 * What a test command does about a report:
 * - added: Orcanaut adds the reporter (runner) to the command,
 * - own: the command already names a report (a JUnit or TRX flag, junit or trx in its text, or /logs/verifier),
 * - none: no recognised runner and no report named (an npm script or a shell script, say): the report must come from it.
 */
export type ReportPlan = { kind: "added"; runner: TestRunner; command: string } | { kind: "own" } | { kind: "none"; why: string; howTo: string };

/** What reportPlan knows about the repository beyond the command. */
export interface RepoTestSetup {
  /** dotnet test runs on Microsoft.Testing.Platform (dotnetUsesMtp): it takes no --logger, its TRX option depends on the framework */
  dotnetMtp?: boolean;
}

/** A word boundary in a shell command: the start, a blank, an operator, a quote, a subshell or a path separator. */
const B = String.raw`(?<=^|[\s;&|("'/])`;
/** The end of a word in a shell command. */
const E = String.raw`(?=$|[\s;&|)"'])`;

/** Runner invocations: the match ends where the reporter flags go (right after the runner, before any argument). */
const RUNNERS: { runner: TestRunner; at: RegExp; own: RegExp; flags: (cmd: string) => string | null }[] = [
  {
    runner: "dotnet test",
    at: new RegExp(`${B}dotnet\\s+test${E}`, "g"),
    // a TRX or JUnit logger of the user's own (or their own results folder, where ours would not land)
    own: /(?:--logger|\s-l)[\s:=]+["']?(?:trx|junit)|--results-directory/i,
    // the TRX logger is part of dotnet test (VSTest); one file per test project, named by the logger, so none overwrites another
    flags: () => `--logger trx --results-directory ${REPORT_DIR}`,
  },
  {
    runner: "pytest",
    at: new RegExp(`${B}(?:python3?\\s+-m\\s+pytest|py\\.test|pytest)${E}`, "g"),
    own: /--junit-?xml/i,
    flags: () => `--junitxml=${REPORT_DIR}/junit.xml`,
  },
  {
    runner: "vitest",
    at: new RegExp(`${B}vitest(?:\\s+run)?${E}`, "g"),
    own: /--reporter[\s=]+junit|--outputFile/i,
    // the user's reporters stay; without any, the default one keeps the output in the log
    flags: (cmd) => `${/--reporter[\s=]/.test(cmd) ? "" : "--reporter=default "}--reporter=junit --outputFile.junit=${REPORT_DIR}/junit.xml`,
  },
  {
    runner: "node --test",
    at: new RegExp(`${B}node(?:\\s+--?[\\w-]+(?:=\\S+)?)*?\\s+--test${E}`, "g"),
    own: /--test-reporter[\s=]+junit/i,
    // reporters and destinations pair by position, ours first: the user's reporters without a destination write to stdout
    flags: (cmd) => {
      const reporters = cmd.match(/--test-reporter[\s=]/g)?.length ?? 0;
      const destinations = cmd.match(/--test-reporter-destination[\s=]/g)?.length ?? 0;
      const rest = reporters ? " --test-reporter-destination=stdout".repeat(Math.max(0, reporters - destinations)) : " --test-reporter=spec --test-reporter-destination=stdout";
      return `--test-reporter=junit --test-reporter-destination=${REPORT_DIR}/junit.xml${rest}`;
    },
  },
];

/** A command that names a report itself: a report flag, junit or trx anywhere in it (a script called test-junit.sh), or the report folder. */
const NAMES_REPORT = /junit|trx|\/logs\/verifier/i;

/**
 * What Orcanaut does about the report of a test command (see ReportPlan). The flags go right after the one runner
 * invocation, so arguments appended to the command (a task's testArgs, test paths) still come last. A command with
 * more than one recognised invocation is left as it is: their reports would overwrite each other.
 */
export function reportPlan(command: string, repo: RepoTestSetup = {}): ReportPlan {
  const cmd = command.trim();
  const found = RUNNERS.flatMap((r) => [...cmd.matchAll(r.at)].map((m) => ({ r, match: m })));
  if (found.length === 1) {
    const { r, match } = found[0]!;
    if (r.own.test(cmd) || NAMES_REPORT.test(cmd)) return { kind: "own" };
    // Microsoft.Testing.Platform: --logger makes every test app stop with "Unknown option" (exit 5, zero tests ran),
    // and the TRX option is the framework's (--report-xunit-trx for xUnit v3, --report-trx with the TrxReport extension)
    if (r.runner === "dotnet test" && repo.dotnetMtp) return { kind: "none", why: "dotnet test runs on Microsoft.Testing.Platform (global.json test.runner), which takes no --logger and whose TRX option depends on the test framework", howTo: MTP_HOW_TO };
    const flags = r.flags(cmd);
    if (flags) {
      // Node pairs reporters and destinations by position. Keep our pair first even with a reporter before --test.
      const beforeTest = r.runner === "node --test" && match[0].includes("--test-reporter");
      const at = match.index! + (beforeTest ? "node".length : match[0].length);
      return { kind: "added", runner: r.runner, command: `${cmd.slice(0, at)} ${flags}${cmd.slice(at)}` };
    }
  }
  if (NAMES_REPORT.test(cmd)) return { kind: "own" };
  return {
    kind: "none",
    why: found.length > 1 ? `it runs ${found.length} test runners (${found.map((f) => f.r.runner).join(", ")}), whose reports would overwrite each other`
      : "it runs no test runner Orcanaut recognises (dotnet test, pytest, vitest, node --test)",
    howTo: REPORT_HOW_TO,
  };
}

/** How to get a TRX report from dotnet test on Microsoft.Testing.Platform, for messages. */
export const MTP_HOW_TO = `add the TRX option of your test framework to tests.command, after the project or solution: `
  + `--report-xunit-trx --results-directory ${REPORT_DIR} (xUnit v3), or --report-trx --results-directory ${REPORT_DIR} `
  + `(MSTest, NUnit and others, with the Microsoft.Testing.Extensions.TrxReport package)`;

/**
 * Whether dotnet test runs on Microsoft.Testing.Platform, from the repository's files (path and text): global.json
 * with test.runner Microsoft.Testing.Platform (.NET 10), or dotnet.config naming it (.NET 10 previews).
 */
export function dotnetUsesMtp(files: { path: string; text: string }[]): boolean {
  return files.some((f) => {
    const name = f.path.split("/").pop()!.toLowerCase();
    if (name === "dotnet.config") return /Microsoft\.Testing\.Platform/i.test(f.text);
    if (name !== "global.json") return false;
    try { return /^Microsoft\.Testing\.Platform$/i.test(String((JSON.parse(f.text) as { test?: { runner?: unknown } }).test?.runner ?? "")); }
    catch { return /"runner"\s*:\s*"Microsoft\.Testing\.Platform"/i.test(f.text); }
  });
}

/** The files dotnetUsesMtp reads. */
export const isDotnetSetupFile = (path: string) => /(^|\/)(global\.json|dotnet\.config)$/i.test(path);

/** How to make a test command write a report, for messages. */
export const REPORT_HOW_TO = `run dotnet test, pytest, vitest or node --test directly in tests.command (Orcanaut adds the reporter), `
  + `or make the command write JUnit XML to ${REPORT_DIR}/junit.xml or TRX to ${REPORT_DIR}/<name>.trx`;

/**
 * A JUnit test case: name (classname > name), whether it failed, and whether it ran (not skipped). node --test's case
 * for a whole file counts as run: a file without test() calls is reported that way, and so is a file whose tests a
 * --test-name-pattern filtered out, which cannot be told apart (such a run without the change then passes: the task
 * is invalid, never wrongly valid).
 */
export interface ReportCase { name: string; failed: boolean; ran: boolean; failureBody?: string;
  /** a test that says the situation it checks did not occur (NOTHING_TO_CHECK in its message); it failed or was skipped */
  nothing?: true;
  /** the first line of a failed case's message, or of a skipped one's when it is `nothing` */
  message?: string }

/**
 * What a rule's test says, as the first words of its failure (or of its skip reason), when the run never reached the
 * situation the rule is about: no request created anything, no error was raised. Not kept, but not broken either.
 */
export const NOTHING_TO_CHECK = "nothing to check";
/** Error names and node's codes a runner puts before the message ("AssertionError [ERR_ASSERTION]: ", "System.Exception : "). */
const ERROR_NAME = /^(?:[\w.$]*(?:Error|Exception|Failure)(?:\s*\[[\w ]+\])?\s*:\s*)+/;
const MESSAGE_CHARS = 200;

/** The first line of a failure's or skip's message: its message attribute, else its text. Never the rest: it may quote the test's source. */
function messageOf(body: string): string | undefined {
  const tag = /<(?:failure|error|skipped)\b((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(?:\/>|>([\s\S]*?)<\/(?:failure|error|skipped)>)/.exec(body);
  if (!tag) return undefined;
  const own = attr(tag[1]!, "message")?.trim() ? unescapeXml(attr(tag[1]!, "message")!) : "";
  const text = own || (tag[2] ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/^[\s\S]*$/, (s) => (/<!\[CDATA\[/.test(tag[2] ?? "") ? s : unescapeXml(s)));
  const line = text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").split("\n").map((l) => l.trim()).find(Boolean)?.replace(ERROR_NAME, "");
  // a TRX outcome alone is no message
  return line && !TRX_FAILED.test(line) ? line.slice(0, MESSAGE_CHARS) : undefined;
}
const saysNothing = (message: string | undefined) => !!message && message.toLowerCase().startsWith(NOTHING_TO_CHECK);

/**
 * A JUnit <testcase>: its attributes (quoted values may hold ">": node --test writes the failure message, with ">"
 * unescaped, into a failure attribute) and its body.
 */
const JUNIT_TESTCASE = /<testcase\b((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(?:\/>|>([\s\S]*?)<\/testcase>)/g;

/** The test cases of a JUnit report, in order. */
export function reportCases(junit: string | null, withFailureBody = false): ReportCase[] {
  if (!junit) return [];
  return [...junit.matchAll(JUNIT_TESTCASE)].map((m) => {
    const name = attr(m[1]!, "name") ?? "";
    const failed = /<(failure|error)[ />]/.test(m[2] ?? "");
    const ran = failed || !/<skipped[ />]/.test(m[2] ?? "");
    const message = failed || !ran ? messageOf(m[2] ?? "") : undefined, nothing = saysNothing(message);
    return { name: [attr(m[1]!, "classname"), name].filter(Boolean).join(" > "), failed, ran, ...(withFailureBody && failed ? { failureBody: m[2]! } : {}),
      ...(nothing ? { nothing: true as const } : {}), ...(message && (failed || nothing) ? { message } : {}) };
  });
}

/**
 * Whether a run passed: with a report, at least one test ran (skipped ones do not count: a filter that matches
 * nothing reports every test skipped, exit 0) and none failed; without one, the exit code.
 */
export function reportPassed(code: number, junit: string | null): boolean {
  if (junit === null) return code === 0;
  const cases = reportCases(junit);
  return cases.some((c) => c.ran) && !cases.some((c) => c.failed);
}

const attr = (a: string, k: string) => new RegExp(`\\s${k}="([^"]*)"`).exec(a)?.[1];

/** TRX outcomes that are a failure; the others (Passed, NotExecuted, Inconclusive…) are not. */
const TRX_FAILED = /^(failed|error|timeout|aborted)$/i;

/**
 * A TRX report (dotnet test --logger trx) as JUnit test cases: classname from the test's definition, name the TRX
 * testName (the full name: namespace, class, method and arguments), a <failure/> for a failed outcome and <skipped/> for
 * a test that did not run. A data-driven parent result (MSTest) is left out: its rows are results of their own.
 */
export function trxToJunit(trx: string): string {
  const classOf = new Map<string, string>();
  for (const m of trx.matchAll(/<UnitTest\b([^>]*)>([\s\S]*?)<\/UnitTest>/g)) {
    const id = attr(m[1]!, "id");
    const cls = /<TestMethod\b([^>]*)/.exec(m[2]!)?.[1];
    if (id && cls) classOf.set(id, attr(cls, "className") ?? "");
  }
  // a result's own output ends where the next one starts: a data-driven parent holds its rows
  const cases = [...trx.matchAll(/<UnitTestResult\b([^>]*?)(?:\/>|>((?:(?!<\/?UnitTestResult\b)[\s\S])*))/g)].flatMap((m) => {
    const a = m[1]!;
    if (attr(a, "resultType") === "DataDrivenTest") return [];
    const name = attr(a, "testName") ?? "";
    const outcome = attr(a, "outcome") ?? "";
    const cls = classOf.get(attr(a, "testId") ?? "") ?? "";
    // the message as it is in the TRX, already escaped; in an attribute it may hold no quote
    const said = /<ErrorInfo>[\s\S]*?<Message>([\s\S]*?)<\/Message>/.exec(m[2] ?? "")?.[1]?.trim().replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const body = TRX_FAILED.test(outcome) ? `<failure message="${said || outcome}"/>` : /^passed$/i.test(outcome) ? "" : said ? `<skipped message="${said}"/>` : "<skipped/>";
    return [`  <testcase classname="${cls}" name="${name}"${body ? `>${body}</testcase>` : "/>"}`];
  });
  return `<testsuite name="trx" tests="${cases.length}">\n${cases.join("\n")}\n</testsuite>`;
}

/**
 * The report of a run from the files in its report folder: junit.xml as it is, and each *.trx as JUnit (trxToJunit),
 * joined into one JUnit text. null when there is neither: the command wrote no report.
 */
export function testReport(files: { name: string; text: string }[]): string | null {
  const junit = files.find((f) => f.name === "junit.xml")?.text;
  const trx = files.filter((f) => f.name.toLowerCase().endsWith(".trx")).sort((a, b) => a.name.localeCompare(b.name)).map((f) => trxToJunit(f.text));
  if (junit === undefined && !trx.length) return null;
  if (!trx.length) return junit!;
  return [junit ?? "", ...trx].filter(Boolean).join("\n");
}

/** Says which report file names testReport reads. */
export const isReportFile = (name: string) => name === "junit.xml" || name.toLowerCase().endsWith(".trx");

/** The text in a test case's name that makes it one of a rule's tests: the rule's own `tests`, else the benchmark's naming. */
export const ruleTestMarks = (rule: { id: string; tests?: readonly string[] }): string[] => (rule.tests?.length ? [...rule.tests] : [`Convention_${rule.id}_`]);

const RULE_CASE = /Convention_([A-Za-z0-9.-]+?)_/i;

/**
 * THE definition of a rule's tests, for the pack check (V4), the run and the report: a case belongs to a rule when its
 * name contains one of the rule's marks (ruleTestMarks), case ignored; one case may belong to several rules. `own`: the
 * cases of no rule. `rules`: the task's (task.yaml); empty for a pack from before them, where the names alone say it.
 */
export function casesByRule<T extends { name: string }>(cases: readonly T[], rules: readonly { id: string; tests?: readonly string[] }[]): { rules: Map<string, T[]>; own: T[] } {
  const by = new Map<string, T[]>(), own: T[] = [];
  const marks = rules.map((r) => ({ id: r.id, marks: ruleTestMarks(r).map((m) => m.toLowerCase()) }));
  for (const c of cases) {
    const name = c.name.toLowerCase(), named = RULE_CASE.exec(c.name)?.[1];
    const ids = rules.length ? marks.filter((r) => r.marks.some((m) => name.includes(m))).map((r) => r.id) : named ? [named] : [];
    for (const id of ids) by.set(id, [...(by.get(id) ?? []), c]);
    if (!ids.length) own.push(c);
  }
  return { rules: by, own };
}

/** A hidden test file of a task: its path in the repository and its text. */
export interface TaskTestFile { path: string; text?: string }

/** Match a direct title or method declaration, including qualified TRX names. */
export function hiddenCaseName(name: string, f: TaskTestFile): string | undefined {
  const title = unescapeXml(name).split(" > ").at(-1)?.trim();
  if (!title || !f.text) return;
  // A computed title needs a unique literal anchor in a test declaration.
  // Never evaluate expressions in untrusted test files.
  const dynamic: string[] = [];
  for (const match of f.text.matchAll(/\b(?:it|test)\s*\(\s*(?:(["'])([^"'\n]+)\1\s*\+|`([^`$\n]+)\$\{)/g)) {
    const prefix = match[2] ?? match[3]!;
    if (prefix.trim() && title.startsWith(prefix) && title.length > prefix.length) dynamic.push(prefix);
  }
  if (dynamic.length) return dynamic.length === 1 ? dynamic[0] : undefined;
  if (JS.test(f.path)) return declares(f, title) ? title : undefined;
  const method = title.replace(/[[(].*$/, "").split(".").at(-1)?.trim();
  return method && declares(f, title) ? method : undefined;
}

const JS = /\.[cm]?[jt]sx?$/i;
/** A name or message as written in a report, for a person to read. */
export const unescapeXml = (s: string) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(lt|gt|quot|apos|amp));/gi, (_, d?: string, h?: string, n?: string) =>
  n ? { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[n.toLowerCase()]! : String.fromCodePoint(Math.min(parseInt(d ?? h!, d ? 10 : 16), 0x10ffff)));
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Whether the file has a test of this name: a quoted title (JavaScript), or a function or method. */
function declares(f: TaskTestFile, name: string): boolean {
  if (f.text === undefined || !name) return false;
  // vitest joins suites and the title with " > ", and a title may hold it too
  if (JS.test(f.path)) return name.split(" > ").some((_, i, all) => [`'`, `"`, "`"].some((q) => f.text!.includes(q + all.slice(i).join(" > ") + q)));
  const method = /([^\W\d]\w*)$/.exec(name.replace(/[[(].*$/s, "").trim())?.[1];
  return !!method && new RegExp(`(?<!\\w)${literal(method)}\\s*(?:<[^>()]*>)?\\s*\\(`).test(f.text);
}
