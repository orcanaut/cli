// The command line: commands, options and exit codes. `main` takes its dependencies (environment,
// output, fetch, clock) so tests run it in-process against a fake API; `program` builds the command
// tree (the docs test walks it).
import { Command, CommanderError } from "commander";
import { login, logout, orgList, orgUse, whoami } from "./commands/account.js";
import { evalCommand, report, status } from "./commands/evals.js";
import { packCancel, packResume, packGenerate, packList, packPush, packShow, packSpec, packValidate } from "./commands/packs.js";
import { packInstructions } from "./pack-instructions.js";
import { packPull } from "./pack-pull.js";
import { projectCheck, projectLink, projectList, projectUse, settingsGet, settingsSet, settingsUnset, settingsValidate } from "./commands/projects.js";
import { push, skillAssign, skillDiff, skillList, skillShow } from "./commands/skills.js";
import { skillSettingsGet, skillSettingsSet, skillSettingsUnset } from "./commands/skill-settings.js";
import { Ctx, type Deps, type GlobalOptions } from "./context.js";
import { EXIT, ExitError, exitCodeOf } from "./errors.js";
import { terminalSafe } from "./format.js";

type Action = (ctx: Ctx, ...args: never[]) => Promise<number | void>;

const HELP_AFTER = `
Environment:
  ORCANAUT_TOKEN     API token for CI (orc_…); wins over \`orcanaut login\`
  ORCANAUT_ORG       organization (required with an API token unless --org is set)
  ORCANAUT_PROJECT   project for project commands (like --project; wins over \`project use\`)
  ORCANAUT_API_URL   API address (default https://api.orcanaut.com)

Organization administration (members, API tokens, GitHub connection, billing, new projects) is on
the web: https://cloud.orcanaut.com/<org>/settings

Exit codes: 0 pass/ok/no gate, 1 fail, 2 inconclusive or paused, 3 fix something on your side, 4 infrastructure

First eval on Developer: use project default. After push, use tasks instructions, tasks validate and
tasks push before eval --dry-run. See https://docs.orcanaut.com/get-started/quickstart/
Docs: https://docs.orcanaut.com`;

/**
 * The command tree. Every command runs its action with a fresh context and passes its exit code to
 * `setCode`. `--org` is accepted before the command (program option) and after it (command option).
 */
export function program(deps: Deps, setCode: (code: number) => void = () => {}): Command {
  const program = new Command("orcanaut");
  /**
   * Adds `--json` and `--org` (unless turned off) and the action. Commander passes
   * (args…, options, command); the command is dropped.
   */
  const run = (c: Command, f: Action, o: { json?: true | string; org?: false } = {}) => {
    if (o.json) c.option("--json", o.json === true ? "JSON output" : o.json);
    if (o.org !== false) c.option("--org <org>", "organization");
    c.action(async (...a: unknown[]) => {
      const opts = (a.at(-2) ?? {}) as GlobalOptions;
      const ctx = new Ctx(deps, { ...program.opts<GlobalOptions>(), ...(opts.org !== undefined ? { org: opts.org } : {}) });
      const r = await (f as (c: Ctx, ...x: unknown[]) => Promise<number | void>)(ctx, ...a.slice(0, -1));
      if (typeof r === "number") setCode(r);
    });
  };

  program
    .description("Client for Orcanaut Cloud: push a skill or plugin, verify Tasks, then estimate and run cloud evals")
    .version(deps.version, "-V, --version")
    .option("--org <org>", "organization to use (default: `orcanaut org use`, ORCANAUT_ORG)")
    .enablePositionalOptions() // `eval --version` is the skill version, `orcanaut --version` the CLI's
    .showHelpAfterError()
    .exitOverride()
    .configureOutput({ writeOut: (s) => deps.io.out(s.replace(/\n$/, "")), writeErr: (s) => deps.io.err(s.replace(/\n$/, "")) })
    .addHelpText("after", HELP_AFTER);

  run(program.command("login").description("sign in with GitHub (device flow)")
    .option("--no-browser", "do not open the browser"), login, { org: false });
  run(program.command("logout").description("sign out and revoke the stored token"), logout, { org: false });
  run(program.command("whoami").description("who is signed in and which organization is used"), whoami, { json: true });

  const org = program.command("org").description("organizations");
  run(org.command("use <org>").description("choose the organization for later commands"), orgUse);
  run(org.command("list").description("your organizations"), orgList, { json: true });

  const project = program.command("project").description("projects: one test repository each (create them on the web; the default project starts without one)");
  run(project.command("list").description("projects of the organization with their latest check"), projectList, { json: true });
  run(project.command("check").description("run the repo check again")
    .option("--project <name>", "project (default: from this folder's GitHub remote)")
    .option("--wait", "wait for the result and print it")
    .option("--timeout <minutes>", "how long to wait", "15"), projectCheck, { json: true });
  run(project.command("link [owner/repo]").description("link an existing project to a repository (default: this folder's GitHub remote); eval history stays")
    .option("--project <name>", "project"), projectLink, { json: true });
  run(project.command("use <name>").description("choose the project for later project commands in this organization"), projectUse);
  const settings = project.command("settings").description("the project's settings: eval budget (evalBudget, USD), eval tasks, calibration, …; units are in the schema, never in a key's name");
  run(settings.command("get [key]").description("print the settings, or one key (e.g. taskSets.target), numbers with their unit (USD, GB, percent)")
    .option("--project <name>", "project"), settingsGet, { json: true });
  run(settings.command("set <key> <value>").description("set one key and save a new settings version (value as JSON, else text), e.g. environment.resources.memory 4, gate.rulesScore.maxDrop 20")
    .option("--project <name>", "project"), settingsSet, { json: true });
  run(settings.command("unset <key>").description("remove one key and save a new settings version")
    .option("--project <name>", "project"), settingsUnset, { json: true });
  run(settings.command("validate [file]").description("check a settings file (JSON), or the project's current settings, against the settings schema; unknown keys are errors")
    .option("--project <name>", "project (without a file)")
    .option("--offline", "use the schema bundled with this CLI version, not the API's"), settingsValidate, { json: true });

  run(program.command("push <folder>").description("upload a skill or plugin. Identical content reuses a version. With --project the archive is still sent. Rule analysis uses credits for each changed skill. No eval starts")
    .option("--kind <kind>", "required: what the folder is, skill (SKILL.md at the top) or plugin (a manifest and its skills)")
    .option("--name <name>", "skill or plugin name (default: name in SKILL.md, or in the plugin manifest)")
    .option("--project <name>", "put the skill in this project in the same request (without it, a new skill goes to the organization's default project)")
    .option("--preview", "push a preview, not a version: for a pull request (its number and head commit are taken from a GitHub pull_request job); evaluate it with eval --version <label>")
    .option("--wait", "wait until the skill's rules are found, at most 10 minutes; the exit code is that of the push"), push, { json: true });

  const skill = program.command("skill").description("skills of the organization");
  run(skill.command("assign <skill>").description("move a skill to another project (every skill is in one)")
    .requiredOption("--project <name>", "project"), skillAssign, { json: true });
  run(skill.command("list").description("skills with their latest version, whether they are in the Skill Registry, and project")
    .option("--project <name>", "only this project's skills"), skillList, { json: true });
  run(skill.command("show <skill>").description("print SKILL.md (or another file) of a version as it was pushed")
    .option("--version <vN>", "version (default: latest)")
    .option("--file <path>", "this file instead of SKILL.md (path inside the skill folder)")
    .option("--files", "list the version's files instead"), skillShow, { json: true });
  const skillSettings = skill.command("settings").description("a skill's or plugin's required rules; its eval budget and gate limits are the project's");
  run(skillSettings.command("get <skill> [key]").description("print what the skill's evals run with and where each value was set, or one key (e.g. gate.rulesScore.maxDrop)"), skillSettingsGet, { json: true });
  run(skillSettings.command("set <skill> <key> <value>").description("set the required rules and save a new version: gate.requiredRules R1,R4"), skillSettingsSet, { json: true });
  run(skillSettings.command("unset <skill> <key>").description("remove the required rules (gate.requiredRules) and save a new version"), skillSettingsUnset, { json: true });
  run(skill.command("diff <skill> <vA> <vB>").description("unified diff of a skill from version vA to version vB"), skillDiff, { json: true });

  const pack = program.command("tasks").description("eval tasks: the tasks an eval runs, stored per project and skill in the cloud in numbered sets");
  run(pack.command("list").description("the skill's task sets, newest first; evals run the current one")
    .requiredOption("--skill <skill>", "skill"), packList, { json: true });
  run(pack.command("show").description("the skill's current tasks, the commit they were made on, when; and a set being made")
    .requiredOption("--skill <skill>", "skill")
    .option("--task <id>", "one task in full: its title, description and acceptance criteria"), packShow, { json: true });
  run(pack.command("generate").description("make tasks in the cloud with credits (Team and Enterprise): 20 tasks unless taskSets.target says otherwise, subject to the generation limit, taskSets.budget and the project eval budget; to write them with your own agent, without credits: tasks instructions")
    .requiredOption("--skill <skill>", "skill")
    .option("--regenerate", "make new tasks even though there are some (the current ones stay until the new ones are ready)")
    .option("--budget <usd>", "the most the tasks may cost, lower than that (a plugin: each skill's tasks)")
    .option("--wait", "follow progress until the tasks are ready")
    .option("--timeout <minutes>", "how long --wait waits"), packGenerate, { json: true });
  run(pack.command("instructions [name]").description("print the document your coding agent follows to write eval tasks for an uploaded skill or plugin on this machine (no credits)")
    .option("--kind <kind>", "skill or plugin: what the name was uploaded as (required)")
    .option("--version <vN>", "the uploaded version to write against (default: latest)")
    .option("--out <dir>", "the folder of the tasks (default: .orcanaut/tasks/<kind>/<name> of the repository)")
    .option("--repo <path>", "your checkout of the project's repository (default: this folder)")
    .option("--target <n>", "tasks to aim for (default: the project's taskSets.target, else 20)")
    .option("--test-command <cmd>", "local test command (required to run without a saved tests.command; Cloud detection does not save it)")
    .option("--install-command <cmd>", "the install command (default: the project's tests.install)")
    .option("--project <name>", "the project whose settings give the commands (default: the skill's project)")
    .option("--bootstrap <agent>", "print a file that teaches your agent to start here instead: claude-code (SKILL.md) or codex (AGENTS.md section)"), packInstructions, { json: true });
  run(pack.command("pull <skill>").description("write the current tasks of a skill or plugin to their folder in this checkout, so your agent can add more")
    .option("--out <dir>", "the folder of the tasks (default: .orcanaut/tasks/<kind>/<name> of the repository)")
    .option("--replace", "delete a folder of tasks with other content and take the current tasks instead"), packPull, { json: true });
  run(pack.command("spec").description("print the format of eval tasks: the folder layout and the JSON Schema of tasks.yaml and task.yaml"), packSpec,
    { json: "the JSON Schema only", org: false });
  run(pack.command("validate <dir>").description("check trusted tasks on this machine: the format, then every task's rule checks in a temporary worktree of your checkout (they accept the reference and supplied alternatives and reject rule violations)")
    .option("--skill <skill>", "the skill the tasks are for (checked against tasks.yaml)")
    .option("--repo <path>", "your checkout of the project's repository (default: this folder)")
    .option("--test-command <cmd>", "local test command (required to run without a saved tests.command; Cloud detection does not save it)")
    .option("--install-command <cmd>", "the install command (default: the project's tests.install)")
    .option("--project <name>", "the project whose settings give the commands (default: the project of tasks.yaml's repo)")
    .option("--accept-commands", "run the project's commands without asking, this once (CI)")
    .option("--task <id...>", "only these tasks")
    .option("--no-rules-check", "skip matching the instructions against the skill's text (the API; Orcanaut does it on push)")
    .option("--no-run", "skip tests. Add --no-rules-check for offline format validation")
    .option("--timeout <minutes>", "how long one command may run", "15"), packValidate, { json: true });
  run(pack.command("cancel <id>").description("permanently stop making a set of tasks that no eval started, also a paused one. Money already spent stays spent"), packCancel, { json: true });
  run(pack.command("resume <id>").description("go on making a paused set of tasks that no eval started")
    .option("--budget <usd>", "budget for remaining work (default: the project's eval budget)"), packResume, { json: true });
  run(pack.command("push <dir>").description("upload tasks written on this machine for a skill or plugin; once every task is verified, they replace the current ones for new evals")
    .option("--skill <skill>", "the skill or plugin (default: tasks.yaml's skill)")
    .option("--project <name>", "make sure the skill runs on this project")
    .option("--confirm-validation", "approve additional sandbox time for alternative checks (credits reserved per changed part, or the task budget with --calibrate)")
    .option("--calibrate", "also measure how often the agent keeps each task's rules without the skill (costs tokens; default off)")
    .option("--wait", "follow the verification until the tasks are verified or failed")
    .option("--timeout <minutes>", "how long --wait waits", "60"), packPush, { json: true });
  // the name until 0.28: no alias, only an error with the new name, whatever follows it (--help too)
  program.command("pack [args...]", { hidden: true }).description("the old name of orcanaut tasks").helpOption(false).allowUnknownOption()
    .action((args: string[]) => {
      const sub = args[0] !== undefined && pack.commands.some((c) => c.name() === args[0]) ? args[0] : "<command>";
      throw new ExitError(EXIT.config, `Use: orcanaut tasks ${sub}`);
    });
  const evalCmd = program.command("eval <skill> [id]").description("start an eval of a skill on its project in the cloud; `eval cancel <id>` permanently stops it and the tasks it was still making, keeping charges; `eval resume <id>` continues one that paused or that an infrastructure error ended")
    .option("--version <vN|label>", "version under test, or a preview's label (default: latest)")
    .option("--against <vM|previous|none>", "baseline (default: previous; a preview is always compared with the latest version)")
    .option("--limit <tasks>", "run only this many tasks (a cheap trial); a plugin: this many per skill")
    .option("--runs <n>", "runs of each task per version (Developer: exactly 3. Other plans: default 3, fewer only for skills with --limit, giving NO GATE)")
    .option("--harness <claude-code|codex>", "the agent for this eval instead of the project's (both versions run it)")
    .option("--model <id>", "the agent's model for this eval, e.g. claude-sonnet-5-5 or gpt-5.5 (default: the project's)")
    .option("--dry-run", "check and estimate only; start nothing")
    .option("--fresh", "run both versions on every task; reuse none of the previous version's runs from earlier evals")
    .option("--skill-start <explicit|natural>", "explicit: every run is told to use the skill by name; natural: the agent chooses (default: the project's setting, else explicit; natural when only the description changed)")
    .option("--gate <limit=value>", "tighten a limit for this eval. rulesScore=10 limits relative drop including coverage. Older rulesFollowed uses points on tested rules. Repeat for more", (v: string, all: string[] = []) => [...all, v])
    .option("--wait", "follow progress. Exit 0 includes PASS and NO GATE. Exit 2 includes INCONCLUSIVE and paused")
    .option("--budget <usd>", "the most this eval may spend, in US dollars (overrides the project budget, which defaults to the plan budget. Monthly credits are checked separately); eval resume: for the missing runs")
    .option("--timeout <minutes>", "how long --wait waits", "180");
  run(evalCmd, evalCommand, { json: true });
  // removed in 0.33: an error in words, whatever follows it, never an eval of a skill with this name
  evalCmd.helpCommand(false).usage("[options] <skill> [id]").command("re-verify [args...]", { hidden: true }).helpOption(false).allowUnknownOption().action(() => {
    throw new ExitError(EXIT.config, "orcanaut eval re-verify was removed. Nothing was started or charged. Start a new eval with orcanaut eval <skill>: the agent runs again and it spends new credits, so its result is not the same measurement. Earlier results: orcanaut status --eval <id>");
  });
  run(program.command("status [skill]").description("running and recent evals (of a skill, or of the organization)")
    .option("--eval <id>", "one eval")
    .option("--limit <n>", "how many evals", "10"), status, { json: true });
  run(program.command("report [skill] [version]").description("report of the latest finished eval of a skill (or version)")
    .option("--eval <id>", "report of this eval")
    .option("--skill <name>", "a plugin's eval: one skill of the plugin, its own step and the whole plugin on its tasks"), report,
  { json: "the whole report (orcanaut.report/v1); with --skill that skill's part (plugin.skills[]) and its rules in the whole plugin" });

  return program;
}

export async function main(argv: string[], deps: Deps): Promise<number> {
  let code: number = EXIT.ok;
  const cli = program(deps, (c) => (code = c));
  try {
    await cli.parseAsync(argv, { from: "user" });
    return code;
  } catch (e) {
    if (e instanceof CommanderError) {
      if (e.code === "commander.helpDisplayed" || e.code === "commander.version" || e.code === "commander.help") return EXIT.ok;
      return EXIT.config;
    }
    const msg = `error: ${(e as Error).message}`; // API error messages are server text
    deps.io.err(deps.tty?.err ? terminalSafe(msg) : msg);
    return exitCodeOf(e);
  }
}
