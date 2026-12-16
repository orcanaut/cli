// The API objects the CLI reads (openapi.yaml components, as app/api returns them). Only the fields
// the CLI uses are typed; the rest passes through to --json untouched.

export interface User { id: string; githubLogin: string; name?: string | null; avatarUrl?: string | null }
/** `defaultOrg`: the organization made at the first sign-in while the user is in it, else their first; null without any. */
export interface Me { user: User; orgs: { name: string; displayName: string; role: "admin" | "member" }[]; defaultOrg?: string | null }
export interface Org { name: string; displayName: string; role?: "admin" | "member" }
export type Role = "admin" | "member";
/** A member of an organization; `pending` until their first sign-in to Orcanaut. */
export interface Member { githubLogin: string; role: Role; pending: boolean; name: string | null; avatarUrl: string | null; addedAt?: string; joinedAt: string | null }

export interface DeviceStart { deviceCode: string; userCode: string; verificationUri: string; interval: number; expiresIn: number }
export interface DeviceToken { token: string; expiresAt?: string | null; user: User; defaultOrg?: string | null }

export interface Connection {
  id: string;
  provider: string;
  installationId: number;
  account: { login: string; type: string };
  repositorySelection?: "all" | "selected";
  status: "active" | "suspended" | "deleted";
  settingsUrl?: string;
  connectedAt: string;
}
export interface Repository { fullName: string; defaultBranch?: string; private?: boolean; project: string | null }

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
  /** null until a repository is connected (`project repo set`); the default project starts without one */
  repo: { fullName: string; defaultBranch?: string } | null;
  /** the organization's default project: where `push` without --project puts a new skill */
  default?: boolean;
  repoStatus: "ok" | "repo unavailable" | "connection lost";
  evalBudgetUsd: number | null;
  settingsVersion?: number;
  latestCheck: ProjectCheck | null;
}

export interface SkillVersion { skill: string; version: number; sha256: string; parent: number | null; author?: string; createdAt: string }
export interface Skill { name: string; kind: string; project: string | null; latestVersion: SkillVersion | null }
export interface SkillFiles { skill: string; version: number; sha256: string; files: { path: string; size: number; binary: boolean }[] }
/** `content` is null for a binary file or one over 512 KB (`omitted` says which). */
export interface SkillFile { skill: string; version: number; path: string; size: number; binary: boolean; omitted: "binary" | "too_large" | null; content: string | null }
export interface SkillFileDiff { path: string; status: "added" | "removed" | "modified"; binary: boolean; omitted: "binary" | "too_large" | null; additions: number; deletions: number; patch: string | null }
export interface SkillDiff { skill: string; from: SkillVersion; to: SkillVersion; files: SkillFileDiff[]; unchanged: number }
export interface PushResult { status: "created" | "unchanged"; version: SkillVersion }

export type EvalStatus = "queued" | "building" | "running" | "done" | "error" | "cancelled";
export interface Progress { phase?: string; tasksDone?: number; tasksTotal?: number; spentUsd?: number; message?: string }
export interface Verdict { verdict: "pass" | "fail" | "inconclusive" | "error"; reasons: string[]; exitCode?: number }
export interface Estimate { value: number; ciLow?: number; ciHigh?: number }
export interface EvalSummary {
  compared?: string;
  successRate?: Estimate | number | null;
  baselineSuccessRate?: Estimate | number | null;
  successDelta?: Estimate | number | null;
  tokensPerVerifiedTask?: Estimate | number | null;
  tokensIncreasePct?: Estimate | number | null;
  tasks?: number;
  runs?: number;
  [k: string]: unknown;
}
export interface Eval {
  id: string;
  project: string;
  skill: string;
  candidate: { version: number; sha256?: string };
  baseline: { kind: "version"; version: number } | { kind: "none" };
  commit?: string;
  status: EvalStatus;
  progress?: Progress;
  estimateUsd: number | null;
  budgetUsd?: number;
  verdict: Verdict | null;
  summary: EvalSummary | null;
  webUrl?: string;
  createdAt: string;
  finishedAt?: string | null;
}

export const TERMINAL: readonly EvalStatus[] = ["done", "error", "cancelled"];

/** A task pack (stored per project × skill in Orcanaut Cloud; an eval runs the current one). */
export type PackStatus = "queued" | "generating" | "ready" | "error" | "cancelled";
export interface Pack {
  id: string;
  number: number;
  project: string;
  skill: string;
  source: "generated" | "repo";
  status: PackStatus;
  current?: boolean;
  commit: string | null;
  sha256: string | null;
  taskCount: number | null;
  /**
   * A calibrated pack's measurement: solveRate (0-1) is the share of the agent's runs without the skill that solved
   * the task, solved those runs counted
   */
  tasks?: { id: string; title: string; difficulty?: string; baseCommit?: string; solveRate?: number; solved?: { passed: number; runs: number } }[];
  meta?: { dir?: string; calibration?: PackCalibration; [k: string]: unknown };
  progress?: Progress;
  error?: string | null;
  budgetUsd?: number | null;
  usage?: { totalUsd?: number; [k: string]: unknown } | null;
  evalId?: string | null;
  webUrl?: string;
  createdAt: string;
  finishedAt?: string | null;
}
/** How a generated pack was calibrated: the agent without the skill ran every task `runs` times; tasks in the band stayed. */
export interface PackCalibration {
  runs: number;
  band: { min: number; max: number };
  model?: string;
  rounds?: number;
  dropped?: { id: string; fit: string; passed: number; runs: number; why?: string }[];
  costUsd?: number;
  note?: string;
}
/** GET …/skills/:skill/pack: the current pack on the skill's project and the one being made. */
export interface SkillPack { project: string; current: Pack | null; inProgress: Pack | null }
export const PACK_TERMINAL: readonly PackStatus[] = ["ready", "error", "cancelled"];
