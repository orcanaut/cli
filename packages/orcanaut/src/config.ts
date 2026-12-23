// Local state of the CLI, outside any repository: the chosen organization (config.json) and the
// sign-in token (credentials.json, mode 0600). The folder is $ORCANAUT_CONFIG_DIR, else
// $XDG_CONFIG_HOME/orcanaut, else ~/.config/orcanaut (%APPDATA%\orcanaut on Windows).
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { EXIT, ExitError } from "./errors.js";

export const DEFAULT_API_URL = "https://api.orcanaut.com";

export interface Settings {
  /** Organization chosen with `orcanaut org use`. */
  org?: string;
  /** Project chosen with `orcanaut project use`, per organization. */
  projects?: Record<string, string>;
  /** The commands of a project's settings the user agreed to run here (`pack validate`), by API address, organization and project. */
  acceptedCommands?: Record<string, ProjectCommands>;
}

/** What `pack validate` takes from a project's settings and runs on this machine. */
export interface ProjectCommands { test?: string; install?: string }

export interface Credentials {
  /** User token from `orcanaut login` (`orc_u_…`). */
  token: string;
  /** The API the token belongs to. */
  apiUrl: string;
  githubLogin?: string;
  expiresAt?: string | null;
}

export function configDir(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): string {
  if (env.ORCANAUT_CONFIG_DIR) return env.ORCANAUT_CONFIG_DIR;
  if (platform === "win32" && env.APPDATA) return join(env.APPDATA, "orcanaut");
  return join(env.XDG_CONFIG_HOME || join(env.HOME || homedir(), ".config"), "orcanaut");
}

export function apiUrl(env: NodeJS.ProcessEnv): string {
  return (env.ORCANAUT_API_URL || DEFAULT_API_URL).replace(/\/+$/, "");
}

function readJson<T>(path: string): T | undefined {
  if (!existsSync(path)) return undefined;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    throw new ExitError(EXIT.config, `${path} is not valid JSON; fix or delete it`);
  }
}

function writePrivate(dir: string, file: string, data: unknown) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, file);
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
  // writeFileSync keeps the mode of an existing file: set it again.
  if (process.platform !== "win32") chmodSync(path, 0o600);
}

export class Store {
  constructor(readonly dir: string) {}

  settings(): Settings {
    return readJson<Settings>(join(this.dir, "config.json")) ?? {};
  }
  saveSettings(s: Settings) {
    writePrivate(this.dir, "config.json", s);
  }

  credentials(): Credentials | undefined {
    const c = readJson<Credentials>(join(this.dir, "credentials.json"));
    return c && typeof c.token === "string" ? c : undefined;
  }
  saveCredentials(c: Credentials) {
    writePrivate(this.dir, "credentials.json", c);
  }
  deleteCredentials(): boolean {
    const path = join(this.dir, "credentials.json");
    if (!existsSync(path)) return false;
    rmSync(path, { force: true });
    return true;
  }
}

export type TokenSource = "env" | "login";
export interface Token {
  value: string;
  source: TokenSource;
  /** `orc_u_…` is a user; any other `orc_…` is an API token (CI). */
  kind: "user" | "api";
}

export const tokenKind = (t: string): Token["kind"] => (t.startsWith("orc_u_") ? "user" : "api");

/** ORCANAUT_TOKEN wins over the stored sign-in; the stored token is used only for the API it came from. */
export function findToken(env: NodeJS.ProcessEnv, store: Store, url: string): Token | undefined {
  const fromEnv = env.ORCANAUT_TOKEN?.trim();
  if (fromEnv) return { value: fromEnv, source: "env", kind: tokenKind(fromEnv) };
  const c = store.credentials();
  if (c && (!c.apiUrl || c.apiUrl === url)) return { value: c.token, source: "login", kind: tokenKind(c.token) };
  return undefined;
}
