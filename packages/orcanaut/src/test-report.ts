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
  const found = RUNNERS.flatMap((r) => [...cmd.matchAll(r.at)].map((m) => ({ r, end: m.index! + m[0].length })));
  if (found.length === 1) {
    const { r, end } = found[0]!;
    if (r.own.test(cmd) || cmd.includes(REPORT_DIR)) return { kind: "own" };
    // Microsoft.Testing.Platform: --logger makes every test app stop with "Unknown option" (exit 5, zero tests ran),
    // and the TRX option is the framework's (--report-xunit-trx for xUnit v3, --report-trx with the TrxReport extension)
    if (r.runner === "dotnet test" && repo.dotnetMtp && !NAMES_REPORT.test(cmd)) return { kind: "none", why: "dotnet test runs on Microsoft.Testing.Platform (global.json test.runner), which takes no --logger and whose TRX option depends on the test framework", howTo: MTP_HOW_TO };
    const flags = r.flags(cmd);
    if (flags) return { kind: "added", runner: r.runner, command: `${cmd.slice(0, end)} ${flags}${cmd.slice(end)}` };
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

/** The test command with the reporter added when Orcanaut recognises it (reportPlan), else as it is. */
export const withTestReport = (command: string, repo: RepoTestSetup = {}): string => { const p = reportPlan(command, repo); return p.kind === "added" ? p.command : command; };

/** How to make a test command write a report, for messages. */
export const REPORT_HOW_TO = `run dotnet test, pytest, vitest or node --test directly in tests.command (Orcanaut adds the reporter), `
  + `or make the command write JUnit XML to ${REPORT_DIR}/junit.xml or TRX to ${REPORT_DIR}/<name>.trx`;

/**
 * A JUnit test case: name (classname > name), whether it failed, and whether it ran (not skipped). node --test's case
 * for a whole file counts as run: a file without test() calls is reported that way, and so is a file whose tests a
 * --test-name-pattern filtered out, which cannot be told apart (such a run without the change then passes: the task
 * is invalid, never wrongly valid).
 */
export interface ReportCase { name: string; failed: boolean; ran: boolean }

/**
 * A JUnit <testcase>: its attributes (quoted values may hold ">": node --test writes the failure message, with ">"
 * unescaped, into a failure attribute) and its body.
 */
const JUNIT_TESTCASE = /<testcase\b((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(?:\/>|>([\s\S]*?)<\/testcase>)/g;

/** The test cases of a JUnit report, in order. */
export function reportCases(junit: string | null): ReportCase[] {
  if (!junit) return [];
  return [...junit.matchAll(JUNIT_TESTCASE)].map((m) => {
    const name = attr(m[1]!, "name") ?? "";
    const failed = /<(failure|error)[ />]/.test(m[2] ?? "");
    const ran = failed || !/<skipped[ />]/.test(m[2] ?? "");
    return { name: [attr(m[1]!, "classname"), name].filter(Boolean).join(" > "), failed, ran };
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
  const cases = [...trx.matchAll(/<UnitTestResult\b([^>]*?)\/?>/g)].flatMap((m) => {
    const a = m[1]!;
    if (attr(a, "resultType") === "DataDrivenTest") return [];
    const name = attr(a, "testName") ?? "";
    const outcome = attr(a, "outcome") ?? "";
    const cls = classOf.get(attr(a, "testId") ?? "") ?? "";
    const body = TRX_FAILED.test(outcome) ? `<failure message="${outcome}"/>` : /^passed$/i.test(outcome) ? "" : "<skipped/>";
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
