// The pull request a GitHub Actions job runs for, read from the job's environment.
import { readFileSync } from "node:fs";

export interface PullRequest { number: number; commit: string | null }

/** Whether this is a GitHub Actions job started by a pull request. */
export function inPullRequestJob(env: NodeJS.ProcessEnv): boolean {
  return env.GITHUB_ACTIONS === "true" && (env.GITHUB_EVENT_NAME === "pull_request" || env.GITHUB_EVENT_NAME === "pull_request_target");
}

/**
 * The pull request's number and head commit from the event file of a pull_request job; null elsewhere or
 * when the file cannot be read. The head commit, not GITHUB_SHA: that is the merge commit GitHub makes.
 */
export function pullRequestOf(env: NodeJS.ProcessEnv): PullRequest | null {
  if (!inPullRequestJob(env) || !env.GITHUB_EVENT_PATH) return null;
  try {
    const ev = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8")) as { pull_request?: { number?: unknown; head?: { sha?: unknown } } };
    const n = ev.pull_request?.number;
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1) return null;
    const sha = ev.pull_request?.head?.sha;
    return { number: n, commit: typeof sha === "string" && /^[0-9a-f]{40}$/i.test(sha) ? sha.toLowerCase() : null };
  } catch {
    return null;
  }
}

/** A preview's label as the API makes it: preview-pr42-a1b2c3d, or preview-<hex> outside a pull request. */
export const PREVIEW_LABEL = /^preview-(pr[1-9][0-9]{0,8}-)?[0-9a-f]{7,64}$/;
