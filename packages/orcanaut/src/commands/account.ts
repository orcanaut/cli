// login, logout, whoami, org use|list, connect github.
import { ApiError, EXIT, ExitError } from "../errors.js";
import { seg } from "../api.js";
import { minutes } from "../args.js";
import { defaultOrg, type Ctx } from "../context.js";
import { table } from "../format.js";
import type { Connection, DeviceStart, DeviceToken, Me, Org, Repository } from "../types.js";

export interface LoginOptions { browser?: boolean }

export async function login(ctx: Ctx, o: LoginOptions) {
  if (ctx.deps.env.ORCANAUT_TOKEN) ctx.info("Note: ORCANAUT_TOKEN is set and takes precedence over this sign-in while it is set.");
  const anon = ctx.api(null);
  const start = await anon.request<DeviceStart>("POST", "/v1/auth/device", { anonymous: true });
  ctx.info(`First copy your one-time code: ${start.userCode}`);
  ctx.info(`Then open ${start.verificationUri} and enter it to sign in with GitHub.`);
  if (o.browser !== false && ctx.deps.interactive && (await ctx.open(start.verificationUri))) ctx.info("(Opened it in your browser.)");
  ctx.info("Waiting for you to finish on GitHub…");

  let interval = Math.max(1, start.interval);
  const deadline = ctx.now() + start.expiresIn * 1000;
  let done: DeviceToken | undefined;
  while (!done) {
    if (ctx.now() > deadline) throw new ExitError(EXIT.config, "The code expired before sign-in finished; run `orcanaut login` again");
    await ctx.sleep(interval * 1000);
    try {
      done = await anon.request<DeviceToken>("POST", "/v1/auth/device/token", { anonymous: true, body: { deviceCode: start.deviceCode } });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.apiCode === "authorization_pending") continue;
      if (e.apiCode === "slow_down") {
        interval = typeof e.details?.interval === "number" ? e.details.interval : interval + 5;
        continue;
      }
      throw e; // expired_token, access_denied: the message says what to do
    }
  }
  ctx.store.saveCredentials({ token: done.token, apiUrl: ctx.apiUrl, githubLogin: done.user.githubLogin, expiresAt: done.expiresAt ?? null });
  ctx.out(`Signed in as ${done.user.githubLogin}.`);

  const settings = ctx.store.settings();
  const me = await ctx.api({ value: done.token, source: "login", kind: "user" }).request<Me>("GET", "/v1/me");
  if (settings.org && !me.orgs.some((x) => x.name === settings.org)) {
    ctx.info(`You are not a member of ${settings.org} (chosen earlier); choose again with \`orcanaut org use <org>\`.`);
    ctx.store.saveSettings({ ...settings, org: undefined });
  }
  if (!ctx.store.settings().org) {
    // The API makes an organization at the first sign-in and names it as the default: use it, so a
    // new user needs no `org use`.
    const chosen = defaultOrg(me, done.defaultOrg);
    if (chosen) {
      ctx.store.saveSettings({ ...ctx.store.settings(), org: chosen });
      ctx.out(`Organization: ${chosen}${me.orgs.length > 1 ? ` (switch with \`orcanaut org use <org>\`; yours: ${me.orgs.map((x) => x.name).join(", ")})` : ""}`);
    } else if (me.orgs.length > 1) {
      ctx.out(`Choose an organization: orcanaut org use <org> (yours: ${me.orgs.map((x) => x.name).join(", ")})`);
    } else {
      ctx.out("You are not a member of any organization yet. Create one on the web, or ask an admin to add your GitHub login.");
    }
  }
}

export async function logout(ctx: Ctx) {
  const c = ctx.store.credentials();
  if (c) {
    try {
      await ctx.api({ value: c.token, source: "login", kind: "user" }).request("POST", "/v1/auth/logout");
    } catch (e) {
      // Already expired or revoked is fine; other failures leave the token valid on the server.
      if (!(e instanceof ApiError && e.status === 401)) ctx.info(`Could not revoke the token on the server (${(e as Error).message}); it is removed here.`);
    }
    ctx.store.deleteCredentials();
    ctx.out("Signed out.");
  } else {
    ctx.out("Not signed in.");
  }
  if (ctx.deps.env.ORCANAUT_TOKEN) ctx.info("ORCANAUT_TOKEN is still set; API tokens are revoked on the web (Settings → API tokens).");
}

export async function whoami(ctx: Ctx, o: { json?: boolean }) {
  const t = ctx.token();
  if (!t) throw new ExitError(EXIT.config, "Not signed in: run `orcanaut login` (in CI set ORCANAUT_TOKEN)");
  const org = ctx.global.org || ctx.deps.env.ORCANAUT_ORG || ctx.store.settings().org || null;
  if (t.kind === "api") {
    const info = { kind: "api-token", source: t.source, org, apiUrl: ctx.apiUrl };
    if (o.json) return ctx.json(info);
    ctx.out(`API token from ${t.source === "env" ? "ORCANAUT_TOKEN" : "the stored sign-in"} (CI)`);
    ctx.out(`Organization: ${org ?? "not set (use --org or ORCANAUT_ORG)"}`);
    return;
  }
  const me = await ctx.me();
  const current = org ?? defaultOrg(me);
  if (o.json) return ctx.json({ kind: "user", source: t.source, user: me.user, orgs: me.orgs, org: current, defaultOrg: me.defaultOrg ?? null, apiUrl: ctx.apiUrl });
  ctx.out(`Signed in as ${me.user.githubLogin}${me.user.name ? ` (${me.user.name})` : ""}`);
  ctx.out(`Organization: ${current ?? "not chosen (orcanaut org use <org>)"}${current && !org ? " (default)" : ""}`);
  if (me.orgs.length) ctx.out(`Organizations: ${me.orgs.map((x) => `${x.name} (${x.role})`).join(", ")}`);
}

export async function orgUse(ctx: Ctx, name: string) {
  const org = await ctx.api().request<Org>("GET", `/v1/orgs/${seg(name)}`);
  ctx.store.saveSettings({ ...ctx.store.settings(), org: org.name });
  ctx.out(`Using organization ${org.name}${org.displayName && org.displayName !== org.name ? ` (${org.displayName})` : ""}.`);
}

export async function orgList(ctx: Ctx, o: { json?: boolean }) {
  const me = await ctx.me();
  if (o.json) return ctx.json(me.orgs);
  const current = ctx.global.org || ctx.deps.env.ORCANAUT_ORG || ctx.store.settings().org || defaultOrg(me);
  if (!me.orgs.length) return ctx.out("No organizations.");
  ctx.out(table(["", "NAME", "DISPLAY NAME", "ROLE"], me.orgs.map((x) => [x.name === current ? "*" : "", x.name, x.displayName, x.role])));
}

export interface ConnectOptions { browser?: boolean; wait?: boolean; timeout?: string }

export async function connectGithub(ctx: Ctx, o: ConnectOptions) {
  const org = await ctx.org();
  const api = ctx.api();
  const path = `/v1/orgs/${seg(org)}/connections`;
  const before = new Map((await api.request<{ items: Connection[] }>("GET", path)).items.map((c) => [c.id, c.connectedAt]));
  const { installUrl, expiresAt } = await api.request<{ installUrl: string; expiresAt: string }>("POST", `${path}/github`);
  ctx.out(`Install the Orcanaut GitHub App for ${org} (read-only access to the repositories you pick):`);
  ctx.out(installUrl);
  if (o.browser !== false && ctx.deps.interactive && (await ctx.open(installUrl))) ctx.info("(Opened it in your browser.)");
  if (o.wait === false) return;

  ctx.info("Waiting for the installation to finish…");
  const limit = Math.min(Date.parse(expiresAt) || Infinity, ctx.now() + minutes(o.timeout, 15) * 60_000);
  for (;;) {
    await ctx.sleep(3000);
    const now = (await api.request<{ items: Connection[] }>("GET", path)).items;
    const fresh = now.find((c) => c.status === "active" && before.get(c.id) !== c.connectedAt);
    if (fresh) {
      ctx.out(`Connected GitHub ${fresh.account.type === "User" ? "user" : "organization"} ${fresh.account.login}${fresh.repositorySelection ? ` (${fresh.repositorySelection === "all" ? "all" : "selected"} repositories)` : ""}.`);
      const repos = await api.all<Repository>(`/v1/orgs/${seg(org)}/repositories`);
      if (repos.length) {
        ctx.out("Repositories:");
        for (const r of repos.slice(0, 30)) ctx.out(`  ${r.fullName}${r.project ? ` (project ${r.project})` : ""}`);
        if (repos.length > 30) ctx.out(`  … and ${repos.length - 30} more`);
      }
      ctx.out("Next: orcanaut project add (in a clone of one of them) or orcanaut project add --repo owner/repo");
      return;
    }
    if (ctx.now() > limit) throw new ExitError(EXIT.infra, "Timed out waiting for the GitHub App installation. If you finished it, check `orcanaut project add`; else run `orcanaut connect github` again");
  }
}
