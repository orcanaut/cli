// What every command shares: the environment, output, the local store, the API client, and how the
// organization and project are chosen.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { Api, defaultSleep, seg, type Fetch } from "./api.js";
import { apiUrl, configDir, findToken, Store, type Token } from "./config.js";
import { ApiError, EXIT, ExitError } from "./errors.js";
import { terminalSafe, webUrl } from "./format.js";
import { originRepo } from "./git.js";
import type { Me, Project } from "./types.js";

/** The organization to use when none is chosen: the API's default if the user is in it, else their only one. */
export function defaultOrg(me: Me, fromToken?: string | null): string | null {
  const names = new Set(me.orgs.map((x) => x.name));
  for (const d of [me.defaultOrg, fromToken]) if (d && names.has(d)) return d;
  return me.orgs.length === 1 ? me.orgs[0]!.name : null;
}

export interface Io {
  out(text: string): void;
  err(text: string): void;
}

export interface Deps {
  env: NodeJS.ProcessEnv;
  cwd: string;
  io: Io;
  version: string;
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Opens a URL in the browser; false when it could not. */
  openUrl?: (url: string) => Promise<boolean>;
  /** Interactive terminal (questions are asked only then). */
  interactive?: boolean;
  ask?: (question: string) => Promise<string>;
  /** stdout / stderr is a terminal: control and escape characters are stripped from what is written there. */
  tty?: { out?: boolean; err?: boolean };
  /** `owner/repo` of the current folder's git remote. */
  gitRepo?: (cwd: string) => string | null;
}

export interface GlobalOptions {
  org?: string;
}

function openInBrowser(url: string): Promise<boolean> {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]]
    : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]]
    : ["xdg-open", [url]];
  return new Promise((resolve) => {
    try {
      const p = spawn(cmd, args as string[], { stdio: "ignore", detached: true });
      p.on("error", () => resolve(false));
      p.on("spawn", () => {
        p.unref();
        resolve(true);
      });
    } catch {
      resolve(false);
    }
  });
}

export async function askTerminal(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

export class Ctx {
  readonly store: Store;
  readonly apiUrl: string;
  readonly sleep: (ms: number) => Promise<void>;
  readonly now: () => number;
  private meCache?: Me;

  constructor(readonly deps: Deps, readonly global: GlobalOptions = {}) {
    this.store = new Store(configDir(deps.env));
    this.apiUrl = apiUrl(deps.env);
    this.sleep = deps.sleep ?? defaultSleep;
    this.now = deps.now ?? Date.now;
  }

  /**
   * Text output. Server text (skill files, diffs, task titles, progress, reasons) can hold escape
   * sequences, so a terminal gets it without them; a pipe or file gets the bytes unchanged.
   */
  out(text = "") {
    this.deps.io.out(this.deps.tty?.out ? terminalSafe(text) : text);
  }
  /** Messages and progress: stderr, so stdout stays clean for --json. */
  info(text = "") {
    this.deps.io.err(this.deps.tty?.err ? terminalSafe(text) : text);
  }
  /** JSON as is (`--json` stays raw; JSON escapes C0 control characters). */
  json(data: unknown) {
    this.deps.io.out(JSON.stringify(data, null, 2));
  }

  token(): Token | undefined {
    return findToken(this.deps.env, this.store, this.apiUrl);
  }

  api(token: Token | undefined | null = this.token()): Api {
    const hint = !token ? undefined
      : token.source === "env" ? "The token in ORCANAUT_TOKEN is not valid (revoked or expired)"
      : "Your sign-in expired or was revoked: run `orcanaut login`";
    return new Api({ baseUrl: this.apiUrl, token: token?.value, version: this.deps.version, fetch: this.deps.fetch, sleep: this.sleep, unauthenticatedHint: hint, unauthenticatedHintOnly: token?.source === "env" });
  }

  async me(): Promise<Me> {
    this.meCache ??= await this.api().request<Me>("GET", "/v2/me");
    return this.meCache;
  }

  /** For a command that asks the API nothing else: refuses without a sign-in the API accepts. */
  async requireSignIn(): Promise<void> {
    try {
      await this.me();
    } catch (e) {
      // /v2/me is for users: a valid API token gets 403, an invalid one 401
      if (!(this.token()?.kind === "api" && e instanceof ApiError && e.status === 403)) throw e;
    }
  }

  /** --org, ORCANAUT_ORG, `org use`, or the user's only organization. */
  async org(): Promise<string> {
    const chosen = this.global.org || this.deps.env.ORCANAUT_ORG || this.store.settings().org;
    if (chosen) return chosen;
    const t = this.token();
    if (!t) throw new ExitError(EXIT.config, "Not signed in: run `orcanaut login` (in CI set ORCANAUT_TOKEN and ORCANAUT_ORG)");
    if (t.kind === "api") throw new ExitError(EXIT.config, "With an API token, name the organization: --org <org> or ORCANAUT_ORG");
    const me = await this.me();
    const d = defaultOrg(me);
    if (d) return d;
    if (me.orgs.length === 0) {
      throw new ExitError(EXIT.config, "You are not a member of any organization yet. Create one on the web, or ask an admin to add your GitHub login");
    }
    throw new ExitError(EXIT.config, `Choose an organization: orcanaut org use <org> (yours: ${me.orgs.map((o) => o.name).join(", ")})`);
  }

  gitRepo(): string | null {
    return (this.deps.gitRepo ?? originRepo)(this.deps.cwd);
  }

  /** The project chosen with `orcanaut project use` in this organization. */
  chosenProject(org: string): string | undefined {
    return this.store.settings().projects?.[org];
  }

  /** --project, ORCANAUT_PROJECT, `project use`, or the project of the current folder's GitHub remote. */
  async project(org: string, explicit?: string): Promise<string> {
    const name = explicit || this.deps.env.ORCANAUT_PROJECT || this.chosenProject(org);
    if (name) return name;
    const repo = this.gitRepo();
    if (!repo) throw new ExitError(EXIT.config, "Name the project: --project <name>, or choose one with `orcanaut project use <name>` (or run this in a folder whose git remote origin is on GitHub)");
    const found = await this.projectOfRepo(org, repo);
    if (!found) throw new ExitError(EXIT.config, `${repo} is not linked to a project in ${org}: pass --project <name>, link one with \`orcanaut project link --project <name>\`, or create one on the web (${webUrl(`${seg(org)}/projects`)})`);
    return found;
  }

  async projectOfRepo(org: string, repo: string): Promise<string | null> {
    const page = await this.api().request<{ items: Project[] }>("GET", `/v2/orgs/${seg(org)}/projects`, { query: { repo } });
    return page.items[0]?.name ?? null;
  }

  async open(url: string): Promise<boolean> {
    return (this.deps.openUrl ?? openInBrowser)(url);
  }

  /** Asks in a terminal; without one the answer is no. Enter means yes, or no with `enter: false`. */
  async confirm(question: string, o: { enter?: boolean } = {}): Promise<boolean> {
    if (!this.deps.interactive || !this.deps.ask) return false;
    const enter = o.enter ?? true;
    const a = (await this.deps.ask(`${question} ${enter ? "[Y/n]" : "[y/N]"} `)).trim().toLowerCase();
    return a === "" ? enter : a === "y" || a === "yes";
  }
}
