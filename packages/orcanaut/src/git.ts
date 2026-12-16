// The GitHub repository of the current folder, from `git remote get-url origin`.
import { spawnSync } from "node:child_process";

/** `owner/repo` of a GitHub remote URL (https, ssh or scp-like), else null. */
export function parseGithubRemote(url: string): string | null {
  const m = /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|ssh:\/\/git@github\.com(?::\d+)?\/|git@github\.com:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

export function originRepo(cwd: string): string | null {
  const r = spawnSync("git", ["remote", "get-url", "origin"], { cwd, encoding: "utf8" });
  if (r.status !== 0 || !r.stdout) return null;
  return parseGithubRemote(r.stdout);
}
