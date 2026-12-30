// The API objects the CLI reads (openapi.yaml components, as app/api returns them). Only the fields
// the CLI uses are typed; the rest passes through to --json untouched.

export interface User { id: string; githubLogin: string; name?: string | null; avatarUrl?: string | null }
/** `defaultOrg`: the organization made at the first sign-in while the user is in it, else their first; null without any. */
export interface Me { user: User; orgs: { name: string; displayName: string; role: "admin" | "member" }[]; defaultOrg?: string | null }
export interface Org { name: string; displayName: string; role?: "admin" | "member" }

export interface DeviceStart { deviceCode: string; userCode: string; verificationUri: string; interval: number; expiresIn: number }
export interface DeviceToken { token: string; expiresAt?: string | null; user: User; defaultOrg?: string | null }

export interface ProjectCheck {
  id: string;
  status: "queued" | "running" | "done" | "error";
  commit: string | null;
  results: { step: string; ok: boolean; message?: string }[] | null;
  missing: string[] | null;
  testsPassed: number | null;
  finishedAt: string | null;
}
export interface Project {
  name: string;
  /** null until a repository is linked (`project link`); the default project starts without one */
  repo: { fullName: string; defaultBranch?: string } | null;
  /** the organization's default project: where `push` without --project puts a new skill */
  default?: boolean;
  repoStatus: "ok" | "repo unavailable" | "connection lost";
  /** USD per eval; null: not set */
  evalBudget: number | null;
  settingsVersion?: number;
  latestCheck: ProjectCheck | null;
}

/** GET/PUT …/projects/:project/settings: the settings document (free-form keys) with its version. */
/** A skill's or plugin's own settings (its required rules), and what applies to its evals with where each value was set. */
export interface SkillSettings {
  version: number;
  settings: { gate?: { requiredRules?: string[] } };
  effective: { evalBudget: { value: number; from: string }; gate: Record<string, { value: unknown; from: string }> };
}
export interface ProjectSettings { version: number; createdAt?: string; createdBy?: string; [k: string]: unknown }

/**
 * Whether a version has a rule list (`VersionRules`): found by Extract Rules, inherited from its parent (the rule files did
 * not change), or missing; topUp: new or changed rules, or missing with an earlier list. Older APIs do not send it.
 */
export interface VersionRulesStatus { status: "stored" | "inherited" | "missing"; base: number | null; topUp: boolean }
export interface LintIssue {
  severity: "error" | "warning";
  code: string;
  path: string;
  line?: number;
  message: string;
}
export interface SkillLint { checked: number; issues: LintIssue[] }

export interface SkillVersion { lint?: SkillLint | null; skill: string; version: number; sha256: string; parent: number | null; author?: string; rules?: VersionRulesStatus; createdAt: string }
/** A rule of a version, with how it relates to the base version's rules. */
export interface VersionRule { id: string; skill?: string; text?: string; testable?: string; /** its kind in the base version, only when it differs */ testableBefore?: string; change: "same" | "changed" | "new"; from?: string; /** the headings, list introduction and table header it stood under in the base version, only when they differ */ scopeBefore?: { kind: string; text: string }[]; /** the skill's own words the rule stands on */ quotes?: { file: string; quote: string; line?: number }[];
  /** Confirm Rules could not say that the sentence asks for what the skill asks for */ unsure?: { why: string; words?: string; proposed?: string }; /** what Find Rules wrote before Confirm Rules corrected it */ foundAs?: string; /** Confirm Rules gave no answer about it */ notConfirmed?: true }
/** GET …/versions/:version/rules */
export interface VersionRules extends VersionRulesStatus {
  skill: string; version: number; taskSetId?: string; inheritedFrom?: number; storedAt: string | null;
  rules: VersionRule[] | null; removed: { id: string; skill?: string }[] | null;
  /** withdrawn from any version's list; older APIs do not send it */
  retired?: { id: string; skill?: string }[];
  /** why the list may lack a rule: it is INCOMPLETE; null: no list */
  gaps?: RuleGap[] | null;
  /** every file of the version with its rules, or why it was not read; null: not known */
  files?: { path: string; skill?: string; rules: number; notRead: NotRead | null }[] | null;
}
export type NotRead = "not_text" | "not_document" | "not_named" | "too_large" | "failed";
export interface RuleGap { kind: string; skill?: string; file?: string; line?: number; quote?: string; id?: string; ids?: string[]; text?: string; reason?: string }
interface RegistryStatus {
  enabled: boolean;
  policy: "latest" | "latest_passing";
  publishedVersion: number | null;
  latestVersion: number | null;
  status: "unpublished" | "disabled" | "unavailable" | "waiting" | "unsupported" | "active" | "held_back" | "withheld";
  reason: string;
}
export interface Skill { registryStatus?: RegistryStatus; name: string; kind: string; project: string; latestVersion: SkillVersion | null; /** who published it to the Skill Registry and when; null: not published */ published?: { by: string; at: string } | null }
export interface SkillFiles { skill: string; version: number; sha256: string; files: { path: string; size: number; binary: boolean }[] }
/** `content` is null for a binary file or one over 512 KB (`omitted` says which). */
export interface SkillFile { skill: string; version: number; path: string; size: number; binary: boolean; omitted: "binary" | "too_large" | null; content: string | null }
export interface SkillFileDiff { path: string; status: "added" | "removed" | "modified"; binary: boolean; omitted: "binary" | "too_large" | null; additions: number; deletions: number; patch: string | null }
export interface SkillDiff { skill: string; from: SkillVersion; to: SkillVersion; files: SkillFileDiff[]; unchanged: number }
/** What an upload holds, as the API found it (`SkillContents`); older APIs do not send it. */
export interface SkillContents {
  kind: "skill" | "plugin";
  manifest: string | null;
  skills: { name: string | null; path: string }[];
  agents: string[];
  commands: string[];
  hooks: string[];
  mcpServers: string[];
  other: string[];
}
export type PartChange = "added" | "changed" | "removed";
/** What a plugin's push found besides its parts: files its skills share, and what differs from the version it is compared with. */
export interface PluginInfo {
  /** the version the changes are against (null: the first one) */
  from: number | null;
  sharedFiles: { path: string; skills: string[] }[];
  changes: {
    skills: { name: string; change: PartChange | null; sharedFiles: string[] }[];
    removedSkills: string[];
    sharedFiles: { path: string; skills: string[]; change: PartChange }[];
    pluginFiles: { path: string; part: string; change: PartChange }[];
  } | null;
  /** its skills no task tests */
  noTasks: string[];
}
export interface PushResult { /** Extract Rules after the push; off: the project's switch extractRules stopped it, the user can start it; null or absent: none was needed, or an older API */ extractRules?: { status: ExtractRulesStatus | "off"; url: string } | null; /** null or absent: a skill, or an older API */ plugin?: PluginInfo | null; registryStatus?: RegistryStatus; lint?: SkillLint | null; status: "created" | "unchanged"; version: SkillVersion; contents?: SkillContents | null; previewResult?: PreviewResult | null; /** the version connected agents get now, for a skill in the Skill Registry; null when they get none */ registry?: { version: number } | null }

export type ExtractRulesStatus = "queued" | "running" | "done" | "failed" | "skipped";
/** `GET …/versions/{version}/extract-rules`: how the version's rules were found, and the list it has now. */
export interface ExtractRulesAnswer {
  extractRules: { status: ExtractRulesStatus; reason: string | null; error: string | null; costUsd: number; steps: { name: string; status: string; startedAt?: string; finishedAt?: string; costUsd?: number; detail?: string }[] } | null;
  url: string;
  /** unread: the skills of a plugin Extract Rules could not read */
  rules: { source: "extractRules" | "taskSet" | "none"; total: number; new: number; changed: number; removed: number; withoutTask: number | null; unread: string[]; /** the list may lack a rule */ incomplete?: boolean; /** files no rule was looked for in */ filesNotRead?: { path: string; skill?: string; reason: NotRead }[] };
  /** why the version has no rule list; null: it has one */
  noRules: { reason: string; message: string } | null;
}

/** The eval of a preview with the same content as a pushed version, and whether its result applies to the version. */
export interface PreviewResult {
  label: string;
  evalId: string;
  verdict: string | null;
  /** the version the preview was compared with (null: none) */
  baseline: number | null;
  settingsVersion: number;
  finishedAt: string | null;
  pullRequest: number | null;
  commit: string | null;
  applies: boolean;
  /** why not: compared with another version than this version's parent, or run on another project */
  differs: "baseline" | "project" | null;
}

/** A preview: content pushed from a pull request that never takes a version number. */
export interface Preview { lint?: SkillLint | null;
  skill: string;
  label: string;
  sha256: string;
  pullRequest: number | null;
  commit: string | null;
  createdAt: string;
  lastUsedAt: string;
  deletesAfter: string;
}
export interface PreviewPushResult { /** the project the skill is in; absent: an older API */ project?: string; plugin?: PluginInfo | null; lint?: SkillLint | null; status: "created" | "unchanged"; preview: Preview; contents?: SkillContents | null }
/** A likely secret in a pushed file: where and what kind, never the value (`line` null in a binary file). */

/** paused: budget or a paused task pack; valid saved runs are kept and `orcanaut eval resume <id>` runs the rest */
export type EvalStatus = "queued" | "building" | "running" | "done" | "error" | "cancelled" | "paused";
/** One of the four phases of an eval (prepare, execute, verify, verdict), as the API returns it. */
export interface EvalPhase {
  id: "prepare" | "execute" | "verify" | "verdict";
  status: "waiting" | "running" | "done" | "skipped" | "failed" | "paused";
  /** how many times the eval was resumed while this phase was paused or still to come */
  resumed?: number;
  pausedMs?: number;
  infraErrors?: number;
  startedAt?: string;
  finishedAt?: string;
  costUsd?: number;
  detail?: string;
  taskSetNumber?: number;
  reused?: boolean;
  step?: string;
  round?: number;
  cached?: boolean;
  done?: number;
  total?: number;
  passed?: number;
  arms?: { arm: "candidate" | "baseline" | "without"; done: number; total: number }[];
  verdict?: string;
}
export interface Progress { phase?: string; tasksDone?: number; tasksTotal?: number; spentUsd?: number; message?: string; phases?: EvalPhase[];
  /** tasks being generated: the four steps, one with nothing to do is skipped */ steps?: GenerateStep[] }
export interface GenerateStep { id: string; status: "waiting" | "running" | "done" | "skipped"; done?: number; of?: number }
export interface Verdict { verdict: "pass" | "fail" | "inconclusive" | "no_gate" | "error"; reasons: string[]; exitCode?: number;
  /** verdict error that the project's settings or its task pack cause: what to do (absent otherwise, and from an older API) */
  next?: { kind: string; text: string } }
export interface Estimate { value: number; ciLow?: number; ciHigh?: number }
export interface EvalSummary {
  compared?: string;
  tasks?: number;
  runs?: number;
  /** The report's conclusion in a word; only --json shows it: the verdict is the only rating in the text. */
  conclusion?: { kind: string; word: string | null; tone: string; headline: string } | null;
  /** A plugin's eval: its skills together, and the result of each (absent from an older API). */
  skills?: { headline: string; results: { skill: string; kind: string; word: string }[] } | null;
  /** New serious findings of the security check, and those of them no admin accepted; absent in evals from before the check. */
  security?: { newSerious: number; open: number };
  [k: string]: unknown;
}
export interface SkillStart { mode: "explicit" | "natural"; reason?: string }
/** Only on results from before Re-verify was removed (27 Dec 2026). */
export interface Reverification {
  sourceEvalId: string; previousTaskSetNumber: number; taskSetId: string; taskSetNumber: number;
  changedTasks: string[]; tasks: number; runs: number; maxCostUsd: number;
}
export interface Eval {
  reverify?: Reverification;
  reverifiedBy?: string[];
  id: string;
  project: string;
  skill: string;
  /** version null: a preview, named by its label */
  candidate: { version: number | null; sha256?: string; preview?: string | null; pullRequest?: number | null; commit?: string | null };
  baseline: { kind: "version"; version: number } | { kind: "none" };
  commit?: string;
  status: EvalStatus;
  /** queued until Extract Rules is over (absent from an older API) */
  waitsForExtractRules?: boolean;
  /** a cancelled eval that was paused: the report of its finished runs still opens, without a verdict (absent from an older API) */
  partialReport?: boolean;
  /** Whether the project has gate rules; without them a finished eval's verdict is `no_gate`. */
  gateRules?: boolean;
  progress?: Progress;
  /** The four phases (null for evals from before phases). */
  phases?: EvalPhase[] | null;
  /** skill or plugin (an API from before plugin evals: absent, a skill) */
  kind?: "skill" | "plugin";
  /**
   * A plugin's eval: its skills (changed against the baseline), the tasks per skill it runs (null: all) and its steps:
   * each changed skill alone (`skill-<name>`), then the whole plugin (`whole`), with their tasks.
   */
  plugin?: { skills: { name: string; changed: boolean }[]; tasksPerSkill: number | null; steps: { id: string; tasks: number }[]; parts?: { part: string; number: number }[] } | null;
  estimateUsd: number | null;
  /** the estimate's details, on the answer of a start or a dry run */
  estimate?: EvalEstimate;
  /** what the start already knew about a pack older than the project: its dependencies changed since (absent from an older API) */
  taskWarnings?: string[];
  budgetUsd?: number;
  /**
   * How the runs reach the skill: explicit (told to use it by name) or natural (the agent chooses), with the reason
   * when it is not the default; null or absent for an eval from before it was recorded (natural).
   */
  skillStart?: SkillStart | null;
  /** the agent both versions run: claude-code (Claude models) or codex (OpenAI models), and its model */
  harness?: string;
  model?: string | null;
  /** the size of every sandbox the eval ran (vCPUs, memory in MB), both versions alike; by the plan unless the project settings set environment.resources */
  sandbox?: { cpus: number; memoryMb: number } | null;
  /** status paused: why (budget: the LLM budget ran out) */
  pauseReason?: "budget" | null;
  /** how many times it was resumed */
  resumes?: number;
  blockedByTaskSet?: { taskSetId: string; evalId?: string };
  /** GET or a resume's dry run: the smallest budget that likely finishes the eval */
  resume?: { minBudgetUsd?: number };
  /** until when it can be resumed (29 days after it stopped), also when that is over; null: it cannot be */
  resumeUntil?: string | null;
  verdict: Verdict | null;
  summary: EvalSummary | null;
  webUrl?: string;
  createdAt: string;
  finishedAt?: string | null;
}

/** What an eval would cost, before it starts (the API's EvalEstimate). */
/** shared: only a shared file the skill uses changed; whole: the whole plugin, which decides the result. */
export interface EstimateStep { id: string; skill?: string; tasks: number; runs: number; usd: number; why: "first" | "new" | "changed" | "shared" | "whole"; sharedFiles?: string[]; changedFiles?: string[] }
export interface EvalEstimate {
  usd: number;
  perRunUsd: number;
  /** pack: from checking these tasks */
  basis: "project" | "pack" | "organization" | "default";
  /** the model those runs were made with, when this eval uses another: their tokens at this model's prices (absent when it is the same, and from an older API) */
  otherModel?: string;
  tasks: number;
  runs: number;
  totalRuns: number;
  /** beside totalRuns: the agent without the skill, for information; its cost is in usd (skipped: the budget does not cover it; minBudgetUsd: one that does, absent from an older API) */
  withoutSkill?: { runs: number; reusedRuns: number; usd: number; skipped?: true; minBudgetUsd?: number };
  /** of totalRuns, on a resume: the runs kept before the eval paused (not run nor paid again); absent when none */
  keptRuns?: number;
  /** of totalRuns, the previous version's runs reused from earlier evals (not paid again); absent when none */
  reusedRuns?: number;
  tasksUsd: number;
  /** Verify's part of usd: the runs AI reads for the rules no check can read (absent from an older API) */
  verifyUsd?: number;
  /** the AI Review's part of usd (absent from an older API) */
  reviewUsd?: number;
  /** where reviewUsd comes from; anything but skill is a guess (absent from an older API) */
  reviewBasis?: "skill" | "organization" | "default";
  /** a plugin's eval: its steps in order, each with its part of usd and why it runs (absent from an older API) */
  steps?: EstimateStep[];
  /** a plugin's skills no task tests; absent when every skill has tasks */
  notTested?: string[];
  budgetUsd: number;
  monthLeftUsd: number | null;
  fitsTasks: number | null;
  warnings: string[];
  /** the gate allows so small a drop that the eval's tasks can hardly pass it (the eval starts anyway); absent when they can */
  gateWarning?: string;
}

export const TERMINAL: readonly EvalStatus[] = ["done", "error", "cancelled", "paused"];

/** A task pack (stored per project × skill in Orcanaut Cloud; an eval runs the current one). */
export type PackStatus = "queued" | "generating" | "ready" | "error" | "cancelled" | "paused";

export interface Pack {
  id: string;
  number: number;
  project: string;
  skill: string;
  /** a plugin's pack: the part it holds (a skill of the plugin) */
  part?: string | null;
  source: "generated" | "repo" | "pushed";
  /** source in words: generated by Orcanaut, imported from the repository, pushed from the CLI */
  origin?: string;
  /** whether its tasks were checked in the sandbox; a pushed or imported pack lists every task's outcome */
  verification?: PackVerification;
  status: PackStatus;
  /** status paused: why (budget: its limit is used up; failed: a step or the worker failed, see error) */
  pauseReason?: "budget" | "failed" | null;
  /** until when a paused set no eval started can be resumed, also when that is over; null: it cannot be */
  resumeUntil?: string | null;
  current?: boolean;
  commit: string | null;
  sha256: string | null;
  taskCount: number | null;
  /**
   * A calibrated pack's measurement: solveRate (0-1) is the share of the agent's runs without the skill that kept
   * the task's rules, solved those runs counted
   */
  tasks?: { id: string; title: string; difficulty?: string; baseCommit?: string; solveRate?: number; solved?: { passed: number; runs: number }; weakChecks?: WeakCheck[] }[];
  createPurposeBrief?: string | null;
  meta?: { dir?: string; calibration?: PackCalibration; checkRulesLeakage?: PackRulesLeakageCheck; generatorCheck?: GeneratorCheck;
    /** of a generated set: the rules it has no task for (a set from before 29 Dec 2026 has no text) */ ruleLinks?: { without?: { id: string; text?: string; why: string }[] }; [k: string]: unknown };
  progress?: Progress;
  error?: string | null;
  budgetUsd?: number | null;
  usage?: { totalUsd?: number; [k: string]: unknown } | null;
  evalId?: string | null;
  webUrl?: string;
  createdAt: string;
  finishedAt?: string | null;
}
/** What generating tasks would cost (POST task-sets with dryRun). `budgetUsd` is the most one set may spend; a plugin has one per part. */
export interface GenerationEstimate { tasks: number; complexity: string; parts?: string[]; lowUsd: number; highUsd: number; /** the limit of the whole generation */ budgetUsd: number; /** the most the limit can be */ maxBudgetUsd: number }
/** What the rest of a paused generation would cost (`tasks resume --dry-run`). */
export interface RestEstimate { tasks: number; finished: number; lowUsd: number; highUsd: number; budgetUsd: number; maxBudgetUsd: number }
/** How a generated pack was calibrated: the agent without the skill ran every task `runs` times; tasks in the band stayed. */
/** meta.checkRulesLeakage of a generated pack: no task's instruction gives away a rule of the skill (both arms get the same instruction). */
export interface PackRulesLeakageCheck { status: "passed"; tasks: number; rewritten: number; rejected: number; judge: boolean }
/** What Orcanaut read of a generated pack's tasks.yaml generator: the generation instructions' version and their state. */
export interface GeneratorCheck { instructions: string; status: "current" | "retired" | "refused" | "unknown" | "changed"; message: string }

export interface PackCalibration {
  runs: number;
  band: { min: number; max: number };
  model?: string;
  rounds?: number;
  dropped?: { id: string; fit: string; passed: number; runs: number; why?: string }[];
  costUsd?: number;
  note?: string;
}
export interface PackVerification {
  status: "unverified" | "verified" | "failed" | "cancelled";
  checkedAt?: string | null;
  tasks?: { id: string; status: string; reason?: string; rules?: string[] }[] | null;
  /** check V4 (rule-broken answers): tasks and rules it checked, the seconds of its test runs and that sandbox time in dollars */
  ruleBroken?: { tasks: number; rules: number; seconds: number; usd: number } | null;
}
/** GET …/skills/:skill/pack: the current pack on the skill's project, the one being made, and a newer one whose check failed. */
interface PackState { current: Pack | null; inProgress: Pack | null; failed?: Pack | null }
export interface SkillPack extends PackState { project: string; parts?: (PackState & { part: string })[] | null }
/** GET /v2/orgs/:org/task-sets/:taskSetId/tasks/:taskId, what the CLI reads of it. An API from before the parts has the whole text only. */
export interface PackTaskDetail {
  task: { id: string; title: string; difficulty?: string; instruction: string; description?: string; acceptanceCriteria?: string[] };
  webUrl?: string;
}
export const PACK_TERMINAL: readonly PackStatus[] = ["ready", "error", "cancelled", "paused"];

/** A rule whose checks in a task prove little, and why; skill: in a plugin, the skill the rule is from. */
export interface WeakCheck { rule: string; skill?: string; why: string[] }
/** One hit of the rules check (POST …/rules-check): what of the skill's text an instruction contains, and where it is from. */
/** A rules check hit: name, token, format and phrase refuse; example (a name of the skill's example code) only warns. */
export interface LeakHit { kind: "name" | "token" | "format" | "phrase" | "example"; text: string; from: string }
