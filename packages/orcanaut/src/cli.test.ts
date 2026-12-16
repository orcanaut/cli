import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { Store } from "./config.js";
import { apiError, FakeApi, runCli, tempDir } from "./test/fake-api.js";

const ME = { user: { id: "u1", githubLogin: "ana", name: "Ana" }, orgs: [{ name: "acme", displayName: "Acme", role: "admin" }] };
const VERSION = (n: number, parent: number | null) => ({ skill: "db-migrations", version: n, sha256: "a".repeat(64), parent, createdAt: "2026-12-01T00:00:00Z" });
const EVAL = {
  id: "ev1", project: "shop", skill: "db-migrations", candidate: { version: 3 }, baseline: { kind: "version", version: 2 },
  commit: "abcdef1234", status: "queued", progress: {}, estimateUsd: 4.5, budgetUsd: 20, verdict: null, summary: null,
  webUrl: "https://orcanaut.com/acme/evals/ev1", createdAt: "2026-12-16T10:00:00Z",
};

/** A config folder already signed in (user token) with an org chosen. */
function signedIn(org: string | null = "acme", apiUrl?: string) {
  const dir = tempDir();
  const s = new Store(dir);
  return {
    dir,
    with(url: string) {
      s.saveCredentials({ token: "orc_u_secret", apiUrl: apiUrl ?? url });
      if (org) s.saveSettings({ org });
      return dir;
    },
  };
}

async function withApi(f: (api: FakeApi) => Promise<void>) {
  const api = await new FakeApi().start();
  try {
    await f(api);
  } finally {
    await api.stop();
  }
}

function skillDir(name = "db-migrations") {
  const dir = join(tempDir(), name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: Safe migrations\n---\n`);
  return dir;
}

test("login: device flow with pending and slow_down, stores the token 0600, picks the only org", () => withApi(async (api) => {
  let polls = 0;
  api.on("POST /v1/auth/device", { json: { deviceCode: "dc_1", userCode: "WDJB-MJHT", verificationUri: "https://github.com/login/device", interval: 5, expiresIn: 900 } })
    .on("POST /v1/auth/device/token", (r) => {
      assert.deepEqual(r.json, { deviceCode: "dc_1" });
      assert.equal(r.headers.authorization, undefined);
      polls++;
      if (polls === 1) return apiError(400, "authorization_pending", "Waiting");
      if (polls === 2) return apiError(400, "slow_down", "Polling too fast", { interval: 10 });
      return { json: { token: "orc_u_new", expiresAt: "2027-03-01T00:00:00Z", user: ME.user } };
    })
    .on("GET /v1/me", { json: ME });
  const sleeps: number[] = [];
  const dir = tempDir();
  const r = await runCli(["login", "--no-browser"], { api, configDir: dir, deps: { sleep: async (ms) => void sleeps.push(ms) } });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /WDJB-MJHT/);
  assert.match(r.err, /https:\/\/github\.com\/login\/device/);
  assert.match(r.out, /Signed in as ana/);
  assert.match(r.out, /Organization: acme/);
  assert.deepEqual(sleeps, [5000, 5000, 10000]);
  const creds = JSON.parse(readFileSync(join(dir, "credentials.json"), "utf8"));
  assert.equal(creds.token, "orc_u_new");
  if (process.platform !== "win32") assert.equal(statSync(join(dir, "credentials.json")).mode & 0o777, 0o600);
  assert.equal(new Store(dir).settings().org, "acme");
  assert.equal(api.find("GET /v1/me")[0]!.headers.authorization, "Bearer orc_u_new");
}));

test("login: access_denied is exit 3 and stores nothing", () => withApi(async (api) => {
  api.on("POST /v1/auth/device", { json: { deviceCode: "d", userCode: "U", verificationUri: "https://github.com/login/device", interval: 1, expiresIn: 60 } })
    .on("POST /v1/auth/device/token", apiError(400, "access_denied", "Sign-in was cancelled on GitHub"));
  const dir = tempDir();
  const r = await runCli(["login"], { api, configDir: dir });
  assert.equal(r.code, 3);
  assert.match(r.err, /cancelled on GitHub/);
  assert.equal(new Store(dir).credentials(), undefined);
}));

test("logout revokes the session and removes the token", () => withApi(async (api) => {
  api.on("POST /v1/auth/logout", { status: 204 });
  const dir = signedIn().with(api.url);
  const r = await runCli(["logout"], { api, configDir: dir });
  assert.equal(r.code, 0);
  assert.equal(api.find("POST /v1/auth/logout")[0]!.headers.authorization, "Bearer orc_u_secret");
  assert.equal(new Store(dir).credentials(), undefined);
}));

test("logout with ORCANAUT_TOKEN set says where API tokens are revoked", () => withApi(async (api) => {
  const r = await runCli(["logout"], { api, env: { ORCANAUT_TOKEN: "orc_ci_token" } });
  assert.equal(r.code, 0);
  assert.match(r.err, /revoked on the web \(Settings → API tokens\)/);
}));

test("whoami: user and --json; API token without /v1/me", () => withApi(async (api) => {
  api.on("GET /v1/me", { json: ME });
  const dir = signedIn().with(api.url);
  const r = await runCli(["whoami"], { api, configDir: dir });
  assert.match(r.out, /Signed in as ana \(Ana\)/);
  assert.match(r.out, /Organization: acme/);
  const j = await runCli(["whoami", "--json"], { api, configDir: dir });
  assert.equal(JSON.parse(j.out).org, "acme");
  const ci = await runCli(["whoami"], { api, env: { ORCANAUT_TOKEN: "orc_ci_token", ORCANAUT_ORG: "acme" } });
  assert.match(ci.out, /API token from ORCANAUT_TOKEN/);
  assert.equal(api.find("GET /v1/me").length, 2);
}));

test("not signed in: exit 3 with what to do", () => withApi(async (api) => {
  const r = await runCli(["project", "list"], { api });
  assert.equal(r.code, 3);
  assert.match(r.err, /orcanaut login/);
}));

test("401 tells to sign in again", () => withApi(async (api) => {
  api.on("GET /v1/orgs/acme/projects", apiError(401, "unauthenticated", "Sign in first"));
  const r = await runCli(["project", "list"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /Sign in first\. Your sign-in expired or was revoked: run `orcanaut login`/);
}));

test("426 client_too_old: clear message, exit 3", () => withApi(async (api) => {
  api.on("GET /v1/orgs/acme/projects", apiError(426, "client_too_old", "old", { minimum: "2.0.0" }));
  const r = await runCli(["project", "list"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /This orcanaut \(1\.2\.3\) is too old for the API; it needs 2\.0\.0 or newer/);
}));

test("org use checks the org and stores it; several orgs need a choice", () => withApi(async (api) => {
  api.on("GET /v1/orgs/beta", { json: { name: "beta", displayName: "Beta" } })
    .on("GET /v1/me", { json: { ...ME, orgs: [...ME.orgs, { name: "beta", displayName: "Beta", role: "member" }] } });
  const dir = signedIn(null).with(api.url);
  const none = await runCli(["project", "list"], { api, configDir: dir });
  assert.equal(none.code, 3);
  assert.match(none.err, /orcanaut org use <org> \(yours: acme, beta\)/);
  const r = await runCli(["org", "use", "beta"], { api, configDir: dir });
  assert.equal(r.code, 0);
  assert.equal(new Store(dir).settings().org, "beta");
}));

test("CI token: org from ORCANAUT_ORG, sent as bearer", () => withApi(async (api) => {
  api.on("GET /v1/orgs/acme/projects", { json: { items: [], nextCursor: null } });
  const r = await runCli(["project", "list", "--json"], { api, env: { ORCANAUT_TOKEN: "orc_ci", ORCANAUT_ORG: "acme" } });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.out), []);
  assert.equal(api.requests[0]!.headers.authorization, "Bearer orc_ci");
  const noOrg = await runCli(["project", "list"], { api, env: { ORCANAUT_TOKEN: "orc_ci" } });
  assert.equal(noOrg.code, 3);
  assert.match(noOrg.err, /--org <org> or ORCANAUT_ORG/);
}));

test("connect github: prints the install URL and waits for the new connection", () => withApi(async (api) => {
  let lists = 0;
  const conn = { id: "c1", provider: "github", installationId: 7, account: { login: "acme-gh", type: "Organization" }, repositorySelection: "selected", status: "active", connectedAt: "2026-12-16T10:00:00Z" };
  api.on("GET /v1/orgs/acme/connections", () => ({ json: { items: ++lists < 3 ? [] : [conn] } }))
    .on("POST /v1/orgs/acme/connections/github", { json: { installUrl: "https://github.com/apps/orcanaut/installations/new?state=s", expiresAt: "2099-01-01T00:00:00Z" } })
    .on("GET /v1/orgs/acme/repositories", { json: { items: [{ fullName: "acme-gh/shop", project: null }], nextCursor: null } });
  const r = await runCli(["connect", "github"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /installations\/new\?state=s/);
  assert.match(r.out, /Connected GitHub organization acme-gh \(selected repositories\)/);
  assert.match(r.out, /acme-gh\/shop/);
}));

test("project add: repo from the git remote; github_not_connected is exit 3", () => withApi(async (api) => {
  api.on("POST /v1/orgs/acme/projects", (r) => {
    assert.deepEqual(r.json, { repo: "acme-gh/shop" });
    return { status: 201, json: { name: "shop", repo: { fullName: "acme-gh/shop", defaultBranch: "main" }, repoStatus: "ok", evalBudgetUsd: null, latestCheck: { id: "k1", status: "queued" } } };
  });
  const dir = signedIn().with(api.url);
  const r = await runCli(["project", "add"], { api, configDir: dir, deps: { gitRepo: () => "acme-gh/shop" } });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Project shop added for acme-gh\/shop \(branch main\)/);
  assert.match(r.out, /eval budget/);

  api.on("POST /v1/orgs/acme/projects", apiError(409, "github_not_connected", "GitHub is not connected for this organization. Run `orcanaut connect github`"));
  const e = await runCli(["project", "add", "--repo", "acme-gh/other"], { api, configDir: dir });
  assert.equal(e.code, 3);
  assert.match(e.err, /orcanaut connect github/);

  const bad = await runCli(["project", "add"], { api, configDir: dir });
  assert.equal(bad.code, 3);
  assert.match(bad.err, /--repo owner\/repo/);
}));

const MEMBER = (githubLogin: string, role: string, pending = false) => ({
  githubLogin, role, pending, name: pending ? null : githubLogin.toUpperCase(), avatarUrl: `https://github.com/${githubLogin}.png?size=80`,
  addedAt: "2026-12-01T00:00:00Z", joinedAt: pending ? null : "2026-12-01T00:00:00Z",
});

test("member list: table with pending members, and --json", () => withApi(async (api) => {
  const items = [MEMBER("ana", "admin"), MEMBER("bo", "member", true)];
  api.on("GET /v1/orgs/acme/members", { json: { items, nextCursor: null } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["member", "list"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /LOGIN\s+NAME\s+ROLE\s+STATE/);
  assert.match(r.out, /ana\s+ANA\s+admin\s+joined/);
  assert.match(r.out, /bo\s+-\s+member\s+pending \(joins at first sign-in\)/);
  const j = await runCli(["member", "list", "--json", "--org", "acme"], { api, configDir: dir });
  assert.equal(j.code, 0, j.err);
  assert.deepEqual(JSON.parse(j.out), items);
}));

test("member add: by GitHub login with a role; pending until first sign-in; bad input is exit 3 before any request", () => withApi(async (api) => {
  api.on("POST /v1/orgs/acme/members", (r) => {
    const b = r.json as { githubLogin: string; role: string };
    if (b.githubLogin === "ghost") return apiError(422, "validation_failed", "No GitHub user is named ghost. Check the login");
    if (b.githubLogin === "down") return apiError(502, "github_unavailable", "GitHub did not answer whether this login exists. Try again in a moment");
    if (b.githubLogin === "ana") return apiError(409, "conflict", "ana is already a member of acme");
    return { status: 201, json: MEMBER(b.githubLogin.toLowerCase(), b.role, b.githubLogin !== "cy") };
  });
  const dir = signedIn().with(api.url);
  const r = await runCli(["member", "add", "@Bo-Dev"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(api.find("POST /v1/orgs/acme/members")[0]!.json, { githubLogin: "Bo-Dev", role: "member" });
  assert.match(r.out, /Added bo-dev to acme as member\. They join when they first sign in/);
  const admin = await runCli(["member", "add", "cy", "--role", "admin", "--json"], { api, configDir: dir });
  assert.equal(admin.code, 0, admin.err);
  assert.deepEqual(api.find("POST /v1/orgs/acme/members").at(-1)!.json, { githubLogin: "cy", role: "admin" });
  assert.equal(JSON.parse(admin.out).pending, false);

  const sent = api.find("POST /v1/orgs/acme/members").length;
  assert.equal((await runCli(["member", "add", "not a login"], { api, configDir: dir })).code, 3);
  const badRole = await runCli(["member", "add", "dee", "--role", "owner"], { api, configDir: dir });
  assert.equal(badRole.code, 3);
  assert.match(badRole.err, /admin or member/);
  assert.equal(api.find("POST /v1/orgs/acme/members").length, sent);

  const ghost = await runCli(["member", "add", "ghost"], { api, configDir: dir });
  assert.equal(ghost.code, 3);
  assert.match(ghost.err, /No GitHub user is named ghost/);
  assert.equal((await runCli(["member", "add", "ana"], { api, configDir: dir })).code, 3);
  const down = await runCli(["member", "add", "down"], { api, configDir: dir });
  assert.equal(down.code, 4);
  assert.match(down.err, /GitHub did not answer/);
}));

test("member role and remove: lowercase login in the path; the last admin is exit 3", () => withApi(async (api) => {
  api.on("PATCH /v1/orgs/acme/members/bo", (r) => ({ json: MEMBER("bo", (r.json as { role: string }).role) }))
    .on("PATCH /v1/orgs/acme/members/ana", apiError(409, "conflict", "The last admin cannot be demoted; make someone else admin first"))
    .on("DELETE /v1/orgs/acme/members/bo", { status: 204 })
    .on("DELETE /v1/orgs/acme/members/ana", apiError(409, "conflict", "The last admin cannot be removed"));
  const dir = signedIn().with(api.url);
  const r = await runCli(["member", "role", "Bo", "ADMIN"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(api.find("PATCH /v1/orgs/acme/members/bo")[0]!.json, { role: "admin" });
  assert.match(r.out, /bo is now admin in acme/);
  const last = await runCli(["member", "role", "ana", "member"], { api, configDir: dir });
  assert.equal(last.code, 3);
  assert.match(last.err, /last admin cannot be demoted/);
  assert.equal((await runCli(["member", "role", "bo", "owner"], { api, configDir: dir })).code, 3);

  const rm = await runCli(["member", "remove", "bo"], { api, configDir: dir });
  assert.equal(rm.code, 0, rm.err);
  assert.match(rm.out, /Removed bo from acme/);
  assert.equal((await runCli(["member", "remove", "ana"], { api, configDir: dir })).code, 3);
}));

test("project list: table and --json", () => withApi(async (api) => {
  const d = { name: "default", default: true, repo: null, repoStatus: "ok", evalBudgetUsd: null, latestCheck: null };
  const p = { name: "shop", repo: { fullName: "acme-gh/shop" }, repoStatus: "ok", evalBudgetUsd: 25, latestCheck: { id: "k", status: "done", results: [{ step: "clone", ok: true }], missing: [] } };
  api.on("GET /v1/orgs/acme/projects", { json: { items: [d, p], nextCursor: null } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["project", "list"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /NAME\s+REPO\s+REPO STATUS\s+CHECK\s+BUDGET/);
  assert.match(r.out, /default \(default\)\s+-\s+no repo yet\s+-/);
  assert.match(r.out, /shop\s+acme-gh\/shop\s+ok\s+ok\s+\$25\.00/);
  const j = await runCli(["project", "list", "--json"], { api, configDir: dir });
  assert.deepEqual(JSON.parse(j.out), [d, p]);
}));

test("project check --wait: project from the git remote, polls, exit 3 when something is missing", () => withApi(async (api) => {
  let polls = 0;
  api.on("GET /v1/orgs/acme/projects", (r) => {
    assert.equal(r.query.get("repo"), "acme-gh/shop");
    return { json: { items: [{ name: "shop" }], nextCursor: null } };
  })
    .on("POST /v1/orgs/acme/projects/shop/checks", { status: 202, json: { id: "k2", status: "queued" } })
    .on("GET /v1/orgs/acme/projects/shop/checks/k2", () => ({
      json: ++polls < 2 ? { id: "k2", status: "running" }
        : { id: "k2", status: "done", commit: "abc1234def", results: [{ step: "clone", ok: true }, { step: "test-command", ok: false, message: "no test command in AGENTS.md" }], missing: ["test command"], testsPassed: null },
    }));
  const r = await runCli(["project", "check", "--wait"], { api, configDir: signedIn().with(api.url), deps: { gitRepo: () => "acme-gh/shop" } });
  assert.equal(r.code, 3);
  assert.match(r.out, /FAIL test-command: no test command in AGENTS\.md/);
  assert.match(r.out, /Missing: test command/);
}));

test("project repo set needs --project", () => withApi(async (api) => {
  api.on("PUT /v1/orgs/acme/projects/shop/repo", (r) => {
    assert.deepEqual(r.json, { repo: "acme-gh/shop2" });
    return { json: { name: "shop", repo: { fullName: "acme-gh/shop2" }, repoStatus: "ok", evalBudgetUsd: 1, latestCheck: { id: "k", status: "queued" } } };
  });
  const dir = signedIn().with(api.url);
  assert.equal((await runCli(["project", "repo", "set", "acme-gh/shop2"], { api, configDir: dir })).code, 3);
  const r = await runCli(["project", "repo", "set", "acme-gh/shop2", "--project", "shop"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /now uses acme-gh\/shop2/);
}));

test("push: precheck, tarball with Idempotency-Key and the content hash", () => withApi(async (api) => {
  let sha = "";
  api.on("POST /v1/orgs/acme/skills/db-migrations/versions/precheck", (r) => {
    sha = (r.json as { sha256: string }).sha256;
    return { json: { status: "upload" } };
  })
    .on("POST /v1/orgs/acme/skills/db-migrations/versions", (r) => {
      assert.equal(r.headers["content-type"], "application/gzip");
      assert.equal(r.headers["x-content-sha256"], sha);
      assert.equal(r.headers["x-source"], "cli-push");
      assert.ok((r.headers["idempotency-key"] as string).length >= 8);
      assert.match(gunzipSync(r.body).toString("latin1"), /SKILL\.md/);
      return { status: 201, json: { status: "created", version: VERSION(3, 2) } };
    })
    .on("GET /v1/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const r = await runCli(["push", skillDir()], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(sha, /^[0-9a-f]{64}$/);
  assert.match(r.out, /new version: db-migrations v3 \(parent v2\)/);
  assert.match(r.out, /Project: shop/);
}));

test("push: unchanged content uploads nothing; --project goes in X-Assign-Project", () => withApi(async (api) => {
  api.on("POST /v1/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "unchanged", version: VERSION(2, 1) } })
    .on("POST /v1/orgs/acme/skills/db-migrations/versions", (r) => {
      assert.equal(r.headers["x-assign-project"], "shop");
      return { json: { status: "unchanged", version: VERSION(2, 1) } };
    })
    .on("GET /v1/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: null, latestVersion: VERSION(2, 1) } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["push", skillDir()], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /unchanged, db-migrations v2/);
  assert.match(r.out, /orcanaut skill assign db-migrations --project <project>/);
  assert.equal(api.find("POST /v1/orgs/acme/skills/db-migrations/versions").length, 0);

  const p = await runCli(["push", skillDir(), "--project", "shop", "--json"], { api, configDir: dir });
  assert.equal(p.code, 0, p.err);
  assert.equal(JSON.parse(p.out).status, "unchanged");
  assert.equal(api.find("POST /v1/orgs/acme/skills/db-migrations/versions").length, 1);
}));

test("push: a retried upload keeps its Idempotency-Key", () => withApi(async (api) => {
  const keys: string[] = [];
  api.on("POST /v1/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v1/orgs/acme/skills/db-migrations/versions", (r) => {
      keys.push(r.headers["idempotency-key"] as string);
      return keys.length === 1 ? { status: 503 } : { status: 201, json: { status: "created", version: VERSION(1, null) } };
    })
    .on("GET /v1/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: null, latestVersion: VERSION(1, null) } });
  const r = await runCli(["push", skillDir()], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
}));

test("push: interactive offer to assign the git remote's project", () => withApi(async (api) => {
  api.on("POST /v1/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "unchanged", version: VERSION(1, null) } })
    .on("GET /v1/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: null, latestVersion: VERSION(1, null) } })
    .on("GET /v1/orgs/acme/projects", { json: { items: [{ name: "shop" }], nextCursor: null } })
    .on("PUT /v1/orgs/acme/skills/db-migrations/project", (r) => {
      assert.deepEqual(r.json, { project: "shop" });
      return { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(1, null) } };
    });
  const questions: string[] = [];
  const r = await runCli(["push", skillDir()], {
    api, configDir: signedIn().with(api.url),
    deps: { interactive: true, gitRepo: () => "acme-gh/shop", ask: async (q) => (questions.push(q), "") },
  });
  assert.equal(r.code, 0, r.err);
  assert.match(questions[0]!, /Assign db-migrations to project shop \(from git remote\)\? \[Y\/n\]/);
  assert.match(r.out, /Project: shop/);
}));

test("push: a new skill in the default project is offered the git remote's project; another project is left alone", () => withApi(async (api) => {
  let project = "default";
  api.on("POST /v1/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v1/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(1, null) } })
    .on("GET /v1/orgs/acme/skills/db-migrations", () => ({ json: { name: "db-migrations", kind: "skill", project, latestVersion: VERSION(1, null) } }))
    .on("GET /v1/orgs/acme", { json: { name: "acme", displayName: "Acme", defaultProject: "default" } })
    .on("GET /v1/orgs/acme/projects", { json: { items: [{ name: "shop" }], nextCursor: null } })
    .on("PUT /v1/orgs/acme/skills/db-migrations/project", () => ({ json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(1, null) } }));
  const questions: string[] = [];
  const deps = { interactive: true, gitRepo: () => "acme-gh/shop", ask: async (q: string) => (questions.push(q), "n") };
  const dir = signedIn().with(api.url);
  const r = await runCli(["push", skillDir()], { api, configDir: dir, deps });
  assert.equal(r.code, 0, r.err);
  assert.match(questions[0]!, /Assign db-migrations to project shop/);
  assert.match(r.out, /Project: default/);

  project = "billing";
  const again = await runCli(["push", skillDir()], { api, configDir: dir, deps });
  assert.equal(again.code, 0, again.err);
  assert.equal(questions.length, 1);
  assert.match(again.out, /Project: billing/);
}));

test("push: a folder without SKILL.md is exit 3 before any request", () => withApi(async (api) => {
  const r = await runCli(["push", tempDir()], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /no SKILL\.md/);
  assert.equal(api.requests.length, 0);
}));

test("skill assign reports a move; unassign", () => withApi(async (api) => {
  api.on("GET /v1/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", project: "old" } })
    .on("PUT /v1/orgs/acme/skills/db-migrations/project", { json: { name: "db-migrations", project: "shop" } })
    .on("DELETE /v1/orgs/acme/skills/db-migrations/project", { json: { name: "db-migrations", project: null } });
  const dir = signedIn().with(api.url);
  const a = await runCli(["skill", "assign", "db-migrations", "--project", "shop"], { api, configDir: dir });
  assert.equal(a.code, 0, a.err);
  assert.match(a.out, /Moved db-migrations from old to shop\. Earlier evals stay with old\./);
  const u = await runCli(["skill", "unassign", "db-migrations"], { api, configDir: dir });
  assert.equal(u.code, 0);
  assert.equal((await runCli(["skill", "assign", "db-migrations"], { api, configDir: dir })).code, 3);
}));

test("skill show prints SKILL.md of a version, another file, the file list; a binary file is exit 3", () => withApi(async (api) => {
  const md = "---\nname: db-migrations\ndescription: Safe migrations\n---\n# DB migrations\n";
  api.on("GET /v1/orgs/acme/skills/db-migrations/versions/latest/file", (r) => {
    assert.equal(r.query.get("path"), "SKILL.md");
    return { json: { skill: "db-migrations", version: 3, path: "SKILL.md", size: md.length, binary: false, omitted: null, content: md } };
  })
    .on("GET /v1/orgs/acme/skills/db-migrations/versions/2/file", (r) => (r.query.get("path") === "logo.png"
      ? { json: { skill: "db-migrations", version: 2, path: "logo.png", size: 2048, binary: true, omitted: "binary", content: null } }
      : { json: { skill: "db-migrations", version: 2, path: "scripts/run.sh", size: 8, binary: false, omitted: null, content: "echo hi\n" } }))
    .on("GET /v1/orgs/acme/skills/db-migrations/versions/2/files", { json: { skill: "db-migrations", version: 2, sha256: "a".repeat(64), files: [{ path: "SKILL.md", size: 1300, binary: false }, { path: "logo.png", size: 2048, binary: true }] } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["skill", "show", "db-migrations"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, md.trimEnd());
  assert.match(r.err, /db-migrations v3: SKILL\.md/);
  const f = await runCli(["skill", "show", "db-migrations", "--version", "v2", "--file", "scripts/run.sh"], { api, configDir: dir });
  assert.equal(f.out, "echo hi");
  const l = await runCli(["skill", "show", "db-migrations", "--version", "2", "--files"], { api, configDir: dir });
  assert.match(l.out, /SKILL\.md\s+1\.3 KB/);
  assert.match(l.out, /logo\.png\s+2\.0 KB\s+binary/);
  const b = await runCli(["skill", "show", "db-migrations", "--version", "v2", "--file", "logo.png"], { api, configDir: dir });
  assert.equal(b.code, 3);
  assert.match(b.err, /logo\.png in db-migrations v2 is a binary file \(2\.0 KB\)/);
  assert.equal((await runCli(["skill", "show", "db-migrations", "--version", "two"], { api, configDir: dir })).code, 3);
}));

test("skill diff prints the unified diff from vA to vB and a summary on stderr", () => withApi(async (api) => {
  const v = (n: number) => ({ skill: "db-migrations", version: n, sha256: "a".repeat(64), parent: n > 1 ? n - 1 : null, createdAt: "2026-12-15T09:00:00Z" });
  api.on("GET /v1/orgs/acme/skills/db-migrations/diff", (r) => {
    assert.equal(r.query.get("from"), "1");
    assert.equal(r.query.get("to"), "3");
    return { json: { skill: "db-migrations", from: v(1), to: v(3), unchanged: 1, files: [
      { path: "SKILL.md", status: "modified", binary: false, omitted: null, additions: 1, deletions: 1, patch: "--- a/SKILL.md\n+++ b/SKILL.md\n@@ -1,1 +1,1 @@\n-old\n+new\n" },
      { path: "logo.png", status: "added", binary: true, omitted: "binary", additions: 0, deletions: 0, patch: null },
    ] } };
  });
  const r = await runCli(["skill", "diff", "db-migrations", "v1", "v3"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.equal(r.out, "--- a/SKILL.md\n+++ b/SKILL.md\n@@ -1,1 +1,1 @@\n-old\n+new\nBinary file logo.png added");
  assert.match(r.err, /db-migrations v1 and v3: 2 files changed, \+1 -1, 1 unchanged/);
}));

test("eval: Idempotency-Key, version and baseline, prints estimate and link", () => withApi(async (api) => {
  api.on("POST /v1/orgs/acme/skills/db-migrations/evals", (r) => {
    assert.deepEqual(r.json, { version: 3, against: "none", limit: 2 });
    assert.ok(r.headers["idempotency-key"]);
    return { status: 202, json: EVAL };
  });
  const r = await runCli(["eval", "db-migrations", "--version", "v3", "--against", "none", "--limit", "2"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Eval ev1 queued: db-migrations v3 vs v2 on project shop at abcdef1/);
  assert.match(r.out, /Estimate: \$4\.50, budget \$20\.00/);
  assert.match(r.out, /https:\/\/orcanaut\.com\/acme\/evals\/ev1/);
}));

test("eval: skill_not_assigned and budget_required are exit 3 with the API's message", () => withApi(async (api) => {
  api.on("POST /v1/orgs/acme/skills/db-migrations/evals", apiError(409, "skill_not_assigned", "Skill db-migrations is not assigned to a project. Assign it with `orcanaut skill assign db-migrations --project <project>` or on the skill page."));
  const r = await runCli(["eval", "db-migrations"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /orcanaut skill assign db-migrations --project <project>/);
  const bad = await runCli(["eval", "db-migrations", "--version", "latest"], { api, configDir: signedIn().with(api.url) });
  assert.equal(bad.code, 3);
}));

function sseEval(over: Record<string, unknown>) {
  return JSON.stringify({ ...EVAL, ...over });
}

test("eval --wait: streams progress, resumes with Last-Event-ID, exits with the gate's code", () => withApi(async (api) => {
  let streams = 0;
  api.on("POST /v1/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v1/orgs/acme/evals/ev1/events", (r, res) => {
      streams++;
      res.writeHead(200, { "content-type": "text/event-stream" });
      if (streams === 1) {
        res.write(`id: 1\nevent: status\ndata: ${sseEval({ status: "running" })}\n\n`);
        res.write(`id: 2\nevent: progress\ndata: {"phase":"run","tasksDone":1,"tasksTotal":4,"spentUsd":0.5}\n\n`);
        setTimeout(() => res.destroy(), 50);
        return;
      }
      assert.equal(r.headers["last-event-id"], "2");
      res.write(`id: 3\nevent: progress\ndata: {"phase":"run","tasksDone":4,"tasksTotal":4,"spentUsd":2}\n\n`);
      res.end(`id: 3\nevent: done\ndata: ${sseEval({ status: "done" })}\n\n`);
    })
    .on("GET /v1/orgs/acme/evals/ev1", {
      json: { ...EVAL, status: "done", verdict: { verdict: "fail", reasons: ["success rate dropped by 20 pp"], exitCode: 1 },
        summary: { successRate: { value: 0.6, ciLow: 0.4, ciHigh: 0.8 }, baselineSuccessRate: 0.8, tasks: 4, runs: 12 } },
    });
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 1, r.err);
  assert.match(r.err, /status: running/);
  assert.match(r.err, /run, 1\/4 tasks, \$0\.50 spent/);
  assert.match(r.err, /reconnecting/);
  assert.match(r.err, /run, 4\/4 tasks, \$2\.00 spent/);
  assert.match(r.out, /Verdict: FAIL \(db-migrations v3 vs v2 on shop\)/);
  assert.match(r.out, /success rate dropped by 20 pp/);
  assert.match(r.out, /Success rate: 60% \[40%, 80%\] \(baseline 80%\)/);
  assert.equal(streams, 2);
}));

test("eval --wait: an eval that ends in error is exit 4; pass without exitCode is 0", () => withApi(async (api) => {
  let final: Record<string, unknown> = { status: "error", verdict: null };
  api.on("POST /v1/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v1/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 9\nevent: done\ndata: ${sseEval(final)}\n\n`);
    })
    .on("GET /v1/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, ...final } }));
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(r.code, 4);
  assert.match(r.out, /ended with status error/);
  final = { status: "done", verdict: { verdict: "pass", reasons: [] } };
  const ok = await runCli(["eval", "db-migrations", "--wait", "--json"], { api, configDir: dir });
  assert.equal(ok.code, 0, ok.err);
  assert.equal(JSON.parse(ok.out).verdict.verdict, "pass");
}));

const PACK = {
  id: "pk1", number: 1, project: "shop", skill: "db-migrations", source: "generated", status: "ready", current: true, commit: "abcdef1234", sha256: "c".repeat(64),
  taskCount: 2, tasks: [{ id: "t1", title: "Add a column", difficulty: "easy" }, { id: "t2", title: "Rename a table" }], meta: {}, progress: {},
  budgetUsd: 5, usage: { totalUsd: 1.2 }, evalId: null, webUrl: "https://orcanaut.com/acme/skills/db-migrations", createdAt: "2026-12-15T09:00:00Z", finishedAt: "2026-12-15T09:20:00Z",
};

test("eval --runs: sent to the API; fewer than 3 only with --limit, else exit 3 before any request", () => withApi(async (api) => {
  api.on("POST /v1/orgs/acme/skills/db-migrations/evals", (r) => ({ status: 202, json: { ...EVAL, echo: r.json } }));
  const dir = signedIn().with(api.url);
  const bad = await runCli(["eval", "db-migrations", "--runs", "1"], { api, configDir: dir });
  assert.equal(bad.code, 3);
  assert.match(bad.err, /--limit/);
  assert.equal(api.find("POST /v1/orgs/acme/skills/db-migrations/evals").length, 0);
  const ok = await runCli(["eval", "db-migrations", "--runs", "1", "--limit", "2"], { api, configDir: dir });
  assert.equal(ok.code, 0, ok.err);
  assert.deepEqual(api.find("POST /v1/orgs/acme/skills/db-migrations/evals")[0]!.json, { limit: 2, runs: 1 });
  assert.equal((await runCli(["eval", "db-migrations", "--runs", "5"], { api, configDir: dir })).code, 0);
}));

test("pack show and list: the current pack's tasks and commit, the one being made; a skill without a pack", () => withApi(async (api) => {
  let cur: unknown = PACK;
  api.on("GET /v1/orgs/acme/skills/db-migrations/pack", () => ({ json: { project: "shop", current: cur, inProgress: { ...PACK, id: "pk2", number: 2, status: "generating", current: false, progress: { phase: "pack", message: "writing tasks" } } } }))
    .on("GET /v1/orgs/acme/skills/db-migrations/packs", { json: { items: [{ ...PACK, id: "pk2", number: 2, status: "generating", current: false, taskCount: null, commit: null, sha256: null }, PACK], nextCursor: null } });
  const dir = signedIn().with(api.url);
  const show = await runCli(["pack", "show", "--skill", "db-migrations"], { api, configDir: dir });
  assert.equal(show.code, 0, show.err);
  assert.match(show.out, /Pack 1 of db-migrations on project shop: 2 tasks, generated in the cloud on commit abcdef1/);
  assert.match(show.out, /t1\s+Add a column\s+easy/);
  assert.match(show.out, /Pack 2 is generating: writing tasks/);
  const list = await runCli(["pack", "list", "--skill", "db-migrations"], { api, configDir: dir });
  assert.match(list.out, /1 \(current\)\s+shop\s+generated\s+ready\s+2\s+abcdef1/);
  assert.match(list.out, /2\s+shop\s+generated\s+generating/);
  cur = null;
  const none = await runCli(["pack", "show", "--skill", "db-migrations"], { api, configDir: dir });
  assert.match(none.out, /has no pack on project shop yet/);
  assert.equal((await runCli(["pack", "show"], { api, configDir: dir })).code, 3);
}));

test("pack show: a calibrated pack prints how it was calibrated and each task's solves without the skill", () => withApi(async (api) => {
  const cal = { ...PACK, tasks: [{ id: "t1", title: "Add a column", difficulty: "hard", baseCommit: "abcdef1", solveRate: 0.6667, solved: { passed: 2, runs: 3 } }, { id: "t2", title: "Drop an index", baseCommit: "abcdef1" }],
    meta: { calibration: { runs: 3, band: { min: 0.2, max: 0.8 }, model: "claude-sonnet-5-5", rounds: 1, costUsd: 1.2,
      dropped: [{ id: "x", fit: "too-easy", passed: 3, runs: 3 }, { id: "y", fit: "too-easy", passed: 3, runs: 3 }, { id: "z", fit: "too-hard", passed: 0, runs: 3 }] } } };
  api.on("GET /v1/orgs/acme/skills/db-migrations/pack", { json: { project: "shop", current: cal, inProgress: null } });
  const dir = signedIn().with(api.url);
  const show = await runCli(["pack", "show", "--skill", "db-migrations"], { api, configDir: dir });
  assert.equal(show.code, 0, show.err);
  assert.match(show.out, /Calibrated: the agent without the skill \(claude-sonnet-5-5\) ran each task 3x; kept tasks it solved in 20%-80% of runs; dropped 3 \(2 too easy, 1 too hard\), 1 round\(s\) of replacements, \$1\.20/);
  assert.match(show.out, /SOLVED W\/O SKILL/);
  assert.match(show.out, /t1\s+Add a column\s+hard\s+67% \(2\/3\)/);
  assert.match(show.out, /t2\s+Drop an index\s+-\s+-/);
}));

test("pack generate: --regenerate is sent; pack_exists is exit 3; --wait follows the pack until ready", () => withApi(async (api) => {
  let exists = true;
  api.on("POST /v1/orgs/acme/skills/db-migrations/packs", (r) => {
    if (exists && !(r.json as { regenerate?: boolean } | undefined)?.regenerate) return apiError(409, "pack_exists", "db-migrations already has pack 1. Pass regenerate to make a new one");
    return { status: 202, json: { ...PACK, id: "pk2", number: 2, status: "queued", current: false, commit: null, sha256: null, taskCount: null } };
  })
    .on("GET /v1/orgs/acme/packs/pk2/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`id: 1\nevent: progress\ndata: {"phase":"pack","message":"writing tasks"}\n\n`);
      res.end(`id: 2\nevent: done\ndata: ${JSON.stringify({ ...PACK, id: "pk2", number: 2 })}\n\n`);
    })
    .on("GET /v1/orgs/acme/packs/pk2", { json: { ...PACK, id: "pk2", number: 2 } });
  const dir = signedIn().with(api.url);
  const no = await runCli(["pack", "generate", "--skill", "db-migrations"], { api, configDir: dir });
  assert.equal(no.code, 3);
  assert.match(no.err, /already has pack 1/);
  const yes = await runCli(["pack", "generate", "--skill", "db-migrations", "--regenerate"], { api, configDir: dir });
  assert.equal(yes.code, 0, yes.err);
  assert.deepEqual(api.find("POST /v1/orgs/acme/skills/db-migrations/packs").at(-1)!.json, { regenerate: true });
  assert.match(yes.out, /Pack 2 of db-migrations on project shop is queued/);
  const wait = await runCli(["pack", "generate", "--skill", "db-migrations", "--regenerate", "--wait"], { api, configDir: dir });
  assert.equal(wait.code, 0, wait.err);
  assert.match(wait.err, /pack, writing tasks/);
  assert.match(wait.out, /Pack 2 is ready: 2 tasks on commit abcdef1, SHA-256 cccccccccccc, \$1\.20 spent/);
}));

test("status: table of a skill's evals; --json", () => withApi(async (api) => {
  api.on("GET /v1/orgs/acme/skills/db-migrations/evals", (r) => {
    assert.equal(r.query.get("limit"), "10");
    return { json: { items: [{ ...EVAL, status: "running", progress: { phase: "run", tasksDone: 2, tasksTotal: 5, spentUsd: 1 } }], nextCursor: null } };
  });
  const dir = signedIn().with(api.url);
  const r = await runCli(["status", "db-migrations"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /EVAL\s+SKILL\s+VERSIONS/);
  assert.match(r.out, /ev1\s+db-migrations\s+v3 vs v2\s+shop\s+running\s+run, 2\/5 tasks, \$1\.00 spent/);
  const j = await runCli(["status", "db-migrations", "--json"], { api, configDir: dir });
  assert.equal(JSON.parse(j.out)[0].id, "ev1");
}));

test("report: latest finished eval of a version; text and --json", () => withApi(async (api) => {
  const report = {
    schema: "orcanaut.report/v1", id: "r1", versions: { compared: "db-migrations v3 (new) vs v2 (previous)" },
    verdict: { decision: { verdict: "pass", reasons: ["no regression"] } },
    testSuccess: { byVersion: { v3: { successRate: { value: 0.9, ciLow: 0.8, ciHigh: 1 } }, v2: { successRate: { value: 0.85, ciLow: 0.7, ciHigh: 0.95 } } } },
    tokens: { byVersion: { v3: { tokensPerVerifiedTask: 12000 } } }, environment: { hash: "env123" },
  };
  api.on("GET /v1/orgs/acme/skills/db-migrations/evals", (r) => {
    assert.equal(r.query.get("version"), "3");
    assert.equal(r.query.get("status"), "done");
    return { json: { items: [{ ...EVAL, status: "done" }], nextCursor: null } };
  })
    .on("GET /v1/orgs/acme/evals/ev1/report", { json: report });
  const dir = signedIn().with(api.url);
  const r = await runCli(["report", "db-migrations", "v3"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Compared: db-migrations v3 \(new\) vs v2 \(previous\)/);
  assert.match(r.out, /Verdict: PASS/);
  assert.match(r.out, /v3: 90% \[80%, 100%\]/);
  assert.match(r.out, /v3: 12,000/);
  const j = await runCli(["report", "db-migrations", "3", "--json"], { api, configDir: dir });
  assert.deepEqual(JSON.parse(j.out), report);

  api.on("GET /v1/orgs/acme/skills/db-migrations/evals", { json: { items: [], nextCursor: null } });
  const none = await runCli(["report", "db-migrations"], { api, configDir: dir });
  assert.equal(none.code, 3);
  assert.match(none.err, /No finished eval of db-migrations/);
}));

test("unknown command and --help", () => withApi(async (api) => {
  assert.equal((await runCli(["run"], { api })).code, 3);
  const h = await runCli(["--help"], { api });
  assert.equal(h.code, 0);
  for (const c of ["login", "logout", "whoami", "org", "connect", "project", "push", "skill", "eval", "status", "report"]) assert.match(h.out, new RegExp(`\\b${c}\\b`));
}));

test("login: stores defaultOrg from the API when no org is set, even with several orgs", () => withApi(async (api) => {
  const orgs = [{ name: "acme", displayName: "Acme", role: "member" }, { name: "ana", displayName: "ana", role: "admin" }];
  api.on("POST /v1/auth/device", { json: { deviceCode: "d", userCode: "U", verificationUri: "https://github.com/login/device", interval: 1, expiresIn: 60 } })
    .on("POST /v1/auth/device/token", { json: { token: "orc_u_new", user: ME.user, defaultOrg: "ana" } })
    .on("GET /v1/me", { json: { user: ME.user, orgs, defaultOrg: "ana" } });
  const dir = tempDir();
  const r = await runCli(["login"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.equal(new Store(dir).settings().org, "ana");
  assert.match(r.out, /Organization: ana \(switch with `orcanaut org use <org>`; yours: acme, ana\)/);

  // A chosen org stays.
  new Store(dir).saveSettings({ org: "acme" });
  await runCli(["login"], { api, configDir: dir });
  assert.equal(new Store(dir).settings().org, "acme");
}));

test("login: a new user's auto-created org from the token answer", () => withApi(async (api) => {
  api.on("POST /v1/auth/device", { json: { deviceCode: "d", userCode: "U", verificationUri: "https://github.com/login/device", interval: 1, expiresIn: 60 } })
    .on("POST /v1/auth/device/token", { json: { token: "orc_u_new", user: ME.user, defaultOrg: "ana" } })
    .on("GET /v1/me", { json: { user: ME.user, orgs: [{ name: "ana", displayName: "ana", role: "admin" }] } });
  const dir = tempDir();
  const r = await runCli(["login"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.equal(new Store(dir).settings().org, "ana");
  assert.doesNotMatch(r.out, /org use/);
}));

test("without a chosen org, whoami and commands use defaultOrg", () => withApi(async (api) => {
  const orgs = [{ name: "acme", displayName: "Acme", role: "member" }, { name: "ana", displayName: "ana", role: "admin" }];
  api.on("GET /v1/me", { json: { user: ME.user, orgs, defaultOrg: "ana" } })
    .on("GET /v1/orgs/ana/projects", { json: { items: [], nextCursor: null } });
  const dir = signedIn(null).with(api.url);
  const w = await runCli(["whoami"], { api, configDir: dir });
  assert.equal(w.code, 0, w.err);
  assert.match(w.out, /Organization: ana \(default\)/);
  const j = await runCli(["whoami", "--json"], { api, configDir: dir });
  assert.equal(JSON.parse(j.out).org, "ana");
  assert.equal(JSON.parse(j.out).defaultOrg, "ana");
  const p = await runCli(["project", "list"], { api, configDir: dir });
  assert.equal(p.code, 0, p.err);
  assert.equal(api.find("GET /v1/orgs/ana/projects").length, 1);
}));
