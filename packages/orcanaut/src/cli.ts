// The command line: commands, options and exit codes. `main` takes its dependencies (environment,
// output, fetch, clock) so tests run it in-process against a fake API; `program` builds the command
// tree (the docs test walks it).
import { Command, CommanderError } from "commander";
import { connectGithub, login, logout, orgList, orgUse, whoami } from "./commands/account.js";
import { report, startEval, status } from "./commands/evals.js";
import { packGenerate, packList, packShow } from "./commands/packs.js";
import { memberAdd, memberList, memberRemove, memberRole } from "./commands/members.js";
import { projectAdd, projectCheck, projectList, projectRepoSet } from "./commands/projects.js";
import { push, skillAssign, skillDiff, skillList, skillShow, skillUnassign } from "./commands/skills.js";
import { Ctx, type Deps, type GlobalOptions } from "./context.js";
import { EXIT, exitCodeOf } from "./errors.js";

type Action = (ctx: Ctx, ...args: never[]) => Promise<number | void>;

const HELP_AFTER = `
Environment:
  ORCANAUT_TOKEN     API token for CI (orc_…); wins over \`orcanaut login\`
  ORCANAUT_ORG       organization (like --org)
  ORCANAUT_PROJECT   project for project commands (like --project)
  ORCANAUT_API_URL   API address (default https://api.orcanaut.com)

Exit codes: 0 pass/ok, 1 fail, 2 inconclusive, 3 fix something on your side, 4 infrastructure`;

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
      const ctx = new Ctx(deps, { ...program.opts<GlobalOptions>(), ...(opts.org ? { org: opts.org } : {}) });
      const r = await (f as (c: Ctx, ...x: unknown[]) => Promise<number | void>)(ctx, ...a.slice(0, -1));
      if (typeof r === "number") setCode(r);
    });
  };

  program
    .description("Client for Orcanaut Cloud: push skills, run evals in the cloud, read verdicts and reports")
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

  const member = program.command("member").description("members of the organization, by GitHub login");
  run(member.command("list").description("members with their role; pending ones have not signed in yet"), memberList, { json: true });
  run(member.command("add <github-login>").description("add someone by GitHub login (admins); they join at their first sign-in")
    .option("--role <role>", "admin or member", "member"), memberAdd, { json: true });
  run(member.command("role <github-login> <role>").description("change a member's role to admin or member (admins)"), memberRole, { json: true });
  run(member.command("remove <github-login>").description("remove a member (admins); the last admin who has signed in stays"), memberRemove);

  const connect = program.command("connect").description("connect a code host");
  run(connect.command("github").description("install the Orcanaut GitHub App on repositories of the organization")
    .option("--no-browser", "do not open the browser")
    .option("--no-wait", "print the install link and exit")
    .option("--timeout <minutes>", "how long to wait for the installation", "15"), connectGithub);

  const project = program.command("project").description("projects: one test repository each");
  run(project.command("add [name]").description("add a project for a repository (default: this folder's GitHub remote)")
    .option("--repo <owner/repo>", "the repository")
    .option("--wait", "wait for the repo check and print it")
    .option("--timeout <minutes>", "how long to wait for the check", "15"), projectAdd, { json: true });
  run(project.command("list").description("projects of the organization with their latest check"), projectList, { json: true });
  run(project.command("check").description("run the repo check again")
    .option("--project <name>", "project (default: from this folder's GitHub remote)")
    .option("--wait", "wait for the result and print it")
    .option("--timeout <minutes>", "how long to wait", "15"), projectCheck, { json: true });

  const repo = project.command("repo").description("the project's repository");
  run(repo.command("set <owner/repo>").description("point the project at another repository (eval history stays)")
    .option("--project <name>", "project"), projectRepoSet, { json: true });
  run(program.command("push <folder>").description("upload a skill folder as a new version (never starts an eval)")
    .option("--name <name>", "skill name (default: name in SKILL.md)")
    .option("--project <name>", "assign the skill to this project in the same request"), push, { json: true });

  const skill = program.command("skill").description("skills of the organization");
  run(skill.command("assign <skill>").description("assign (or move) a skill to a project")
    .requiredOption("--project <name>", "project"), skillAssign, { json: true });
  run(skill.command("unassign <skill>").description("remove a skill's project"), skillUnassign, { json: true });
  run(skill.command("list").description("skills with their latest version and project")
    .option("--project <name>", "only this project's skills (`none`: unassigned)"), skillList, { json: true });
  run(skill.command("show <skill>").description("print SKILL.md (or another file) of a version as it was pushed")
    .option("--version <vN>", "version (default: latest)")
    .option("--file <path>", "this file instead of SKILL.md (path inside the skill folder)")
    .option("--files", "list the version's files instead"), skillShow, { json: true });
  run(skill.command("diff <skill> <vA> <vB>").description("unified diff of a skill from version vA to version vB"), skillDiff, { json: true });

  const pack = program.command("pack").description("task packs: the tasks an eval runs, stored per project and skill in the cloud");
  run(pack.command("list").description("the skill's packs, newest first; the current one is what evals run")
    .requiredOption("--skill <skill>", "skill"), packList, { json: true });
  run(pack.command("show").description("the skill's current pack: its tasks, the commit it was made on, when; and one being made")
    .requiredOption("--skill <skill>", "skill"), packShow, { json: true });
  run(pack.command("generate").description("make a pack in the cloud (the first eval does this on its own)")
    .requiredOption("--skill <skill>", "skill")
    .option("--regenerate", "make a new pack even though one exists (the current one stays until it is ready)")
    .option("--wait", "follow progress until the pack is ready")
    .option("--timeout <minutes>", "how long --wait waits", "120"), packGenerate, { json: true });
  run(program.command("eval <skill>").description("start an eval of a skill on its project in the cloud")
    .option("--version <vN>", "version under test (default: latest)")
    .option("--against <vM|previous|none>", "baseline (default: previous)")
    .option("--limit <tasks>", "run only this many tasks (a cheap trial)")
    .option("--runs <n>", "runs of each task per version (default 3; fewer only with --limit)")
    .option("--dry-run", "check and estimate only; start nothing")
    .option("--wait", "follow progress and exit with the gate's code")
    .option("--timeout <minutes>", "how long --wait waits", "180"), startEval, { json: true });
  run(program.command("status [skill]").description("running and recent evals (of a skill, or of the organization)")
    .option("--eval <id>", "one eval")
    .option("--limit <n>", "how many evals", "10"), status, { json: true });
  run(program.command("report [skill] [version]").description("report of the latest finished eval of a skill (or version)")
    .option("--eval <id>", "report of this eval"), report, { json: "the whole report (orcanaut.report/v1)" });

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
    deps.io.err(`error: ${(e as Error).message}`);
    return exitCodeOf(e);
  }
}
