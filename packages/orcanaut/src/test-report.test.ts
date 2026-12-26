import { test } from "node:test";
import assert from "node:assert/strict";
import { dotnetUsesMtp, reportCases, reportPassed, reportPlan, testReport, trxToJunit } from "./test-report.js";

const added = (cmd: string) => { const p = reportPlan(cmd); assert.equal(p.kind, "added", `${cmd}: ${JSON.stringify(p)}`); return p.kind === "added" ? p.command : ""; };
/** The command the check runs: with the reporter added, else as it is. */
const commandOf = (command: string, repo = {}) => { const p = reportPlan(command, repo); return p.kind === "added" ? p.command : command; };

test("dotnet test gets the TRX logger and the report folder, right after the runner, so appended arguments still come last", () => {
  assert.equal(added("dotnet test"), "dotnet test --logger trx --results-directory /logs/verifier");
  assert.equal(added("dotnet test MyApp.sln -c Release"), "dotnet test --logger trx --results-directory /logs/verifier MyApp.sln -c Release");
  assert.equal(added("cd src && dotnet restore && dotnet test --no-restore"), "cd src && dotnet restore && dotnet test --logger trx --results-directory /logs/verifier --no-restore");
  // a task's testArgs are appended to the command as it comes out
  assert.equal(`${commandOf("dotnet test")} '--filter' 'FullyQualifiedName~Orders'`, "dotnet test --logger trx --results-directory /logs/verifier '--filter' 'FullyQualifiedName~Orders'");
  // a console logger of the user's stays and does not count as a report
  assert.equal(added("dotnet test --logger \"console;verbosity=normal\""), "dotnet test --logger trx --results-directory /logs/verifier --logger \"console;verbosity=normal\"");
  // the user's own report, or their own results folder: left as it is
  for (const own of ["dotnet test --logger trx", "dotnet test --logger:\"junit;LogFilePath=x.xml\"", "dotnet test -l trx", "dotnet test --results-directory out"]) assert.deepEqual(reportPlan(own), { kind: "own" }, own);
});

test("pytest gets --junitxml, in any of its usual forms", () => {
  assert.equal(added("pytest"), "pytest --junitxml=/logs/verifier/junit.xml");
  assert.equal(added("python -m pytest -q tests"), "python -m pytest --junitxml=/logs/verifier/junit.xml -q tests");
  assert.equal(added("uv run pytest -x"), "uv run pytest --junitxml=/logs/verifier/junit.xml -x");
  assert.equal(added("poetry run python3 -m pytest"), "poetry run python3 -m pytest --junitxml=/logs/verifier/junit.xml");
  assert.deepEqual(reportPlan("pytest --junitxml=out.xml"), { kind: "own" });
  assert.deepEqual(reportPlan("pytest --junit-xml out.xml"), { kind: "own" });
});

test("vitest gets the junit reporter and keeps the console output (the default reporter, or the user's own)", () => {
  assert.equal(added("npx vitest run"), "npx vitest run --reporter=default --reporter=junit --outputFile.junit=/logs/verifier/junit.xml");
  assert.equal(added("pnpm exec vitest run --reporter=dot"), "pnpm exec vitest run --reporter=junit --outputFile.junit=/logs/verifier/junit.xml --reporter=dot");
  assert.equal(added("./node_modules/.bin/vitest --run"), "./node_modules/.bin/vitest --reporter=default --reporter=junit --outputFile.junit=/logs/verifier/junit.xml --run");
  // vitest.config.ts is no invocation
  assert.equal(added("vitest run --config vitest.config.ts"), "vitest run --reporter=default --reporter=junit --outputFile.junit=/logs/verifier/junit.xml --config vitest.config.ts");
  assert.deepEqual(reportPlan("vitest run --reporter=junit --outputFile=/logs/verifier/junit.xml"), { kind: "own" });
});

test("node --test gets the junit reporter beside spec, paired by position with the user's reporters", () => {
  assert.equal(added("node --test"), "node --test --test-reporter=junit --test-reporter-destination=/logs/verifier/junit.xml --test-reporter=spec --test-reporter-destination=stdout");
  assert.equal(added("node --import=tsx --test src/"), "node --import=tsx --test --test-reporter=junit --test-reporter-destination=/logs/verifier/junit.xml --test-reporter=spec --test-reporter-destination=stdout src/");
  // reporters [junit, dot] pair with destinations [file, stdout]
  assert.equal(added("node --test --test-reporter=dot"), "node --test --test-reporter=junit --test-reporter-destination=/logs/verifier/junit.xml --test-reporter-destination=stdout --test-reporter=dot");
  assert.deepEqual(reportPlan("node --test --test-reporter=junit --test-reporter-destination=out.xml"), { kind: "own" });
});

test("a command Orcanaut does not recognise, or one running two runners, is left as it is; one naming a report is its own", () => {
  for (const cmd of ["npm test", "make test", "go test ./...", "cargo test"]) {
    const p = reportPlan(cmd);
    assert.equal(p.kind, "none", cmd);
    assert.equal(commandOf(cmd), cmd);
  }
  const two = reportPlan("pytest && npx vitest run");
  assert.equal(two.kind, "none");
  assert.match(two.kind === "none" ? two.why : "", /2 test runners \(pytest, vitest\)/);
  assert.deepEqual(reportPlan("bash scripts/test-junit.sh"), { kind: "own" });
  assert.deepEqual(reportPlan("npm test -- --reporter-options output=/logs/verifier/junit.xml"), { kind: "own" });
  assert.equal(commandOf("bash scripts/test-junit.sh"), "bash scripts/test-junit.sh");
});

const TRX = `<?xml version="1.0" encoding="utf-8"?>
<TestRun id="1" xmlns="http://microsoft.com/schemas/VisualStudio/TeamTest/2010">
  <Results>
    <UnitTestResult executionId="e1" testId="a" testName="Shop.Tests.OrderTests.Convention_R1_keeps_data" outcome="Failed" testType="x">
      <Output><ErrorInfo><Message>Assert.Equal() Failure</Message></ErrorInfo></Output>
    </UnitTestResult>
    <UnitTestResult executionId="e2" testId="b" testName="Shop.Tests.OrderTests.Lists(count: 2)" outcome="Passed" testType="x" />
    <UnitTestResult executionId="e3" testId="c" testName="Shop.Tests.OrderTests.Later" outcome="NotExecuted" testType="x" />
    <UnitTestResult executionId="e4" testId="d" testName="Rows" outcome="Failed" resultType="DataDrivenTest" testType="x">
      <InnerResults><UnitTestResult executionId="e5" parentExecutionId="e4" testId="d" testName="Rows (1)" outcome="Failed" resultType="DataDrivenDataRow" /></InnerResults>
    </UnitTestResult>
  </Results>
  <TestDefinitions>
    <UnitTest name="Convention_R1_keeps_data" id="a"><TestMethod className="Shop.Tests.OrderTests" name="Convention_R1_keeps_data" /></UnitTest>
    <UnitTest name="Lists" id="b"><TestMethod className="Shop.Tests.OrderTests" name="Lists" /></UnitTest>
  </TestDefinitions>
</TestRun>`;

test("TRX: each result a JUnit case with its full test name; failed, passed, not run; a data-driven parent left out", () => {
  const xml = trxToJunit(TRX);
  assert.match(xml, /<testcase classname="Shop\.Tests\.OrderTests" name="Shop\.Tests\.OrderTests\.Convention_R1_keeps_data"><failure message="Assert\.Equal\(\) Failure"\/><\/testcase>/);
  assert.match(xml, /<testcase classname="Shop\.Tests\.OrderTests" name="Shop\.Tests\.OrderTests\.Lists\(count: 2\)"\/>/);
  assert.match(xml, /name="Shop\.Tests\.OrderTests\.Later"><skipped\/>/);
  assert.match(xml, /name="Rows \(1\)"><failure/);
  assert.doesNotMatch(xml, /name="Rows"/);
  assert.equal(xml.match(/<testcase/g)?.length, 4);
});

test("the report of a run: junit.xml as it is, TRX files added, null without either", () => {
  assert.equal(testReport([]), null);
  assert.equal(testReport([{ name: "other.txt", text: "x" }]), null);
  assert.equal(testReport([{ name: "junit.xml", text: "<testsuite/>" }]), "<testsuite/>");
  const both = testReport([{ name: "junit.xml", text: "<testsuite><testcase name=\"j\"/></testsuite>" }, { name: "b.trx", text: TRX }, { name: "a.TRX", text: TRX }])!;
  assert.equal(both.match(/<testcase/g)?.length, 9);
});

test("Microsoft.Testing.Platform: dotnet test is left as it is (--logger stops every test app), with the framework's TRX option as the fix", () => {
  assert.equal(dotnetUsesMtp([{ path: "global.json", text: '{ "sdk": { "version": "10.0.100" }, "test": { "runner": "Microsoft.Testing.Platform" } }' }]), true);
  assert.equal(dotnetUsesMtp([{ path: "src/dotnet.config", text: '[dotnet.test.runner]\nname = "Microsoft.Testing.Platform"\n' }]), true);
  assert.equal(dotnetUsesMtp([{ path: "global.json", text: '{ "sdk": { "version": "10.0.100", "rollForward": "latestFeature" } }' }]), false);
  assert.equal(dotnetUsesMtp([]), false);
  const p = reportPlan("dotnet test OrderHub.slnx", { dotnetMtp: true });
  assert.equal(p.kind, "none");
  assert.match(p.kind === "none" ? `${p.why} ${p.howTo}` : "", /Microsoft\.Testing\.Platform.*--report-xunit-trx --results-directory \/logs\/verifier \(xUnit v3\).*--report-trx/);
  assert.equal(commandOf("dotnet test OrderHub.slnx", { dotnetMtp: true }), "dotnet test OrderHub.slnx");
  // the fix it names is a report of the command's own
  assert.deepEqual(reportPlan("dotnet test OrderHub.slnx --report-xunit-trx --results-directory /logs/verifier", { dotnetMtp: true }), { kind: "own" });
  // other runners are not affected
  assert.equal(reportPlan("pytest", { dotnetMtp: true }).kind, "added");
});

test("a run passes only when a test ran: skipped cases (a filter that matched nothing) do not count", () => {
  // vitest -t <nothing>: every case skipped, exit 0
  const vitest = `<testsuites><testsuite><testcase classname="src/a.test.js" name="adds"><skipped/></testcase><testcase classname="src/a.test.js" name="subtracts">\n<skipped/>\n</testcase></testsuite></testsuites>`;
  assert.equal(reportPassed(0, vitest), false);
  // node --test: a file's own case counts (a file without test() calls is reported that way)
  assert.equal(reportPassed(0, `<testsuites><testcase name="test/report.test.mjs" time="0.06" classname="test"/></testsuites>`), true);
  // a file that fails to load still fails
  assert.equal(reportPassed(1, `<testsuites><testcase name="test/broken.test.mjs" classname="test"><failure/></testcase></testsuites>`), false);
  assert.deepEqual(reportCases(`<testcase classname="t" name="test/broken.test.mjs"><failure/></testcase>`), [{ name: "t > test/broken.test.mjs", failed: true, ran: true }]);
  // a real pass, with some skipped beside it; a test whose name merely mentions a file still counts
  assert.equal(reportPassed(1, `<testsuite><testcase name="adds"/><testcase name="later"><skipped/></testcase></testsuite>`), true);
  assert.equal(reportPassed(0, `<testsuite><testcase name="parses a.js"/></testsuite>`), true);
  // TRX: a filter that matched nothing writes no results; NotExecuted is skipped
  assert.equal(reportPassed(0, testReport([{ name: "a.trx", text: "<TestRun><Results></Results></TestRun>" }])), false);
  assert.equal(reportPassed(0, testReport([{ name: "a.trx", text: '<TestRun><Results><UnitTestResult testName="A.b" outcome="NotExecuted" /></Results></TestRun>' }])), false);
  assert.equal(reportPassed(1, null), false);
  assert.equal(reportPassed(0, null), true);
});

test("a JUnit attribute may hold \">\": node --test writes the failure message into a failure attribute with \">\" unescaped", () => {
  const xml = `<testsuites><testsuite name="t">
\t<testcase name="ok one" classname="test"/>
\t<testcase name="Convention_R1_ hides the value" classname="test" failure="Input: &quot;error: option '--token &lt;value>' argument 's3' is invalid&quot;">
\t\t<failure type="testCodeFailure" message="option '--token &lt;value>' argument"/>
\t</testcase>
\t<testcase name="ok two" classname="test"/>
</testsuite></testsuites>`;
  assert.deepEqual(reportCases(xml), [
    { name: "test > ok one", failed: false, ran: true },
    { name: "test > Convention_R1_ hides the value", failed: true, ran: true, message: "option '--token <value>' argument" },
    { name: "test > ok two", failed: false, ran: true },
  ]);
  assert.equal(reportPassed(1, xml), false);
});
