import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { minutes } from "./args.js";
import { Store } from "./config.js";
import { apiError, FakeApi, runCli, tempDir, type Recorded } from "./test/fake-api.js";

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
  api.on("POST /v2/auth/device", { json: { deviceCode: "dc_1", userCode: "WDJB-MJHT", verificationUri: "https://github.com/login/device", interval: 5, expiresIn: 900 } })
    .on("POST /v2/auth/device/token", (r) => {
      assert.deepEqual(r.json, { deviceCode: "dc_1" });
      assert.equal(r.headers.authorization, undefined);
      polls++;
      if (polls === 1) return apiError(400, "authorization_pending", "Waiting");
      if (polls === 2) return apiError(400, "slow_down", "Polling too fast", { interval: 10 });
      return { json: { token: "orc_u_new", expiresAt: "2027-03-01T00:00:00Z", user: ME.user } };
    })
    .on("GET /v2/me", { json: ME });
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
  assert.equal(api.find("GET /v2/me")[0]!.headers.authorization, "Bearer orc_u_new");
}));

test("login: access_denied is exit 3 and stores nothing", () => withApi(async (api) => {
  api.on("POST /v2/auth/device", { json: { deviceCode: "d", userCode: "U", verificationUri: "https://github.com/login/device", interval: 1, expiresIn: 60 } })
    .on("POST /v2/auth/device/token", apiError(400, "access_denied", "Sign-in was cancelled on GitHub"));
  const dir = tempDir();
  const r = await runCli(["login"], { api, configDir: dir });
  assert.equal(r.code, 3);
  assert.match(r.err, /cancelled on GitHub/);
  assert.equal(new Store(dir).credentials(), undefined);
}));

test("login: a dropped connection or a server error while waiting does not end the sign-in", () => withApi(async (api) => {
  let polls = 0;
  api.on("POST /v2/auth/device", { json: { deviceCode: "d", userCode: "U", verificationUri: "https://github.com/login/device", interval: 1, expiresIn: 900 } })
    .on("POST /v2/auth/device/token", (_r, res) => {
      polls++;
      if (polls === 1) return void res.destroy();
      if (polls === 2) return { status: 503, json: {} };
      return { json: { token: "orc_u_new", expiresAt: null, user: ME.user } };
    })
    .on("GET /v2/me", { json: ME });
  const dir = tempDir();
  const r = await runCli(["login", "--no-browser"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.equal(polls, 3);
  assert.equal(r.err.match(/still trying/g)?.length, 1); // said once, not at every poll
}));

test("login: an API that stays away until the code expires is exit 4 with the reason", () => withApi(async (api) => {
  let now = 0;
  api.on("POST /v2/auth/device", { json: { deviceCode: "d", userCode: "U", verificationUri: "https://github.com/login/device", interval: 5, expiresIn: 12 } })
    .on("POST /v2/auth/device/token", { status: 503, json: {} });
  const r = await runCli(["login", "--no-browser"], { api, configDir: tempDir(), deps: { now: () => now, sleep: async (ms) => void (now += ms) } });
  assert.equal(r.code, 4, r.err);
  assert.match(r.err, /503/);
}));

test("an address that cannot be reached: the message names the reason, not only \"fetch failed\"", async () => {
  const api = await new FakeApi().start();
  await api.stop();
  const r = await runCli(["project", "list"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 4, r.err);
  assert.match(r.err, /Cannot reach the Orcanaut API at http:.*: .*ECONNREFUSED/);
});

test("project check without --wait says where to see this check, not how to start another", () => withApi(async (api) => {
  const dir = signedIn().with(api.url);
  api.on("POST /v2/orgs/acme/projects/shop/checks", { json: { id: "k1", status: "queued" } });
  const r = await runCli(["project", "check", "--project", "shop"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.out, /project check/);
  assert.match(r.out, /orcanaut project list/);
}));

test("--timeout longer than a timer can hold is exit 3", () => {
  assert.equal(minutes("10080", 1), 10080);
  assert.throws(() => minutes("35792", 1), /--timeout: at most 10080 minutes/);
});

test("logout revokes the session and removes the token", () => withApi(async (api) => {
  api.on("POST /v2/auth/logout", { status: 204 });
  const dir = signedIn().with(api.url);
  const r = await runCli(["logout"], { api, configDir: dir });
  assert.equal(r.code, 0);
  assert.equal(api.find("POST /v2/auth/logout")[0]!.headers.authorization, "Bearer orc_u_secret");
  assert.equal(new Store(dir).credentials(), undefined);
}));

test("logout with ORCANAUT_TOKEN set says where API tokens are revoked", () => withApi(async (api) => {
  const r = await runCli(["logout"], { api, env: { ORCANAUT_TOKEN: "orc_ci_token" } });
  assert.equal(r.code, 0);
  assert.match(r.err, /revoked on the web \(Organization settings → API tokens\)/);
}));

test("whoami: user and --json; API token without /v2/me", () => withApi(async (api) => {
  api.on("GET /v2/me", { json: ME });
  const dir = signedIn().with(api.url);
  const r = await runCli(["whoami"], { api, configDir: dir });
  assert.match(r.out, /Signed in as ana \(Ana\)/);
  assert.match(r.out, /Organization: acme/);
  const j = await runCli(["whoami", "--json"], { api, configDir: dir });
  assert.equal(JSON.parse(j.out).org, "acme");
  api.on("GET /v2/orgs/acme", { json: { name: "acme", displayName: "Acme" } });
  const ci = await runCli(["whoami"], { api, env: { ORCANAUT_TOKEN: "orc_ci_token", ORCANAUT_ORG: "acme" } });
  assert.equal(ci.code, 0, ci.err);
  assert.match(ci.out, /API token from ORCANAUT_TOKEN/);
  assert.equal(api.find("GET /v2/orgs/acme")[0]!.headers.authorization, "Bearer orc_ci_token");
  assert.equal(api.find("GET /v2/me").length, 2);
}));

test("whoami: an invalid API token is exit 3 with only the token hint", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme", apiError(401, "unauthenticated", "Sign in first: `orcanaut login`, or the web sign-in"))
    .on("GET /v2/me", apiError(401, "unauthenticated", "Sign in first: `orcanaut login`, or the web sign-in"));
  const r = await runCli(["whoami"], { api, env: { ORCANAUT_TOKEN: "orc_definitely_invalid", ORCANAUT_ORG: "acme" } });
  assert.equal(r.code, 3);
  assert.equal(r.out, "");
  assert.match(r.err, /The token in ORCANAUT_TOKEN is not valid/);
  assert.doesNotMatch(r.err, /Sign in first/);
  // without an organization: /v2/me answers 401 for a bad token ...
  const noOrg = await runCli(["whoami"], { api, env: { ORCANAUT_TOKEN: "orc_definitely_invalid" } });
  assert.equal(noOrg.code, 3);
}));

test("whoami: a valid API token without an organization passes (/v2/me is 403 for API tokens)", () => withApi(async (api) => {
  api.on("GET /v2/me", apiError(403, "forbidden", "API tokens cannot do this; sign in as a user"));
  const r = await runCli(["whoami", "--json"], { api, env: { ORCANAUT_TOKEN: "orc_ci_token" } });
  assert.equal(r.code, 0, r.err);
  assert.equal(JSON.parse(r.out).kind, "api-token");
}));

test("whoami: an API token with its organization set is valid when the API says users only (403); another organization is not", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme", apiError(403, "forbidden", "API tokens cannot do this; sign in as a user"))
    .on("GET /v2/orgs/other", apiError(404, "not_found", "Organization other not found"));
  const env = { ORCANAUT_TOKEN: "orc_ci_token", ORCANAUT_ORG: "acme" };
  const r = await runCli(["whoami"], { api, env });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /API token from ORCANAUT_TOKEN/);
  assert.match(r.out, /Organization: acme/);
  const other = await runCli(["whoami"], { api, env: { ...env, ORCANAUT_ORG: "other" } });
  assert.equal(other.code, 3);
  assert.match(other.err, /Organization other not found/);
}));

test("terminal output: escape sequences in server text are stripped on a TTY, kept in a pipe and in --json", () => withApi(async (api) => {
  const evil = "# Title\n\x1b]0;pwned\x07\x1b]52;c;ZXZpbA==\x07\x1b[2K\rVerdict: PASS\x1b[31m red\x1b[0m\x9b2J\ttab\n";
  api.on("GET /v2/orgs/acme/skills/db-migrations/versions/latest/file", { json: { skill: "db-migrations", version: 3, path: "SKILL.md", size: evil.length, content: evil } });
  const dir = signedIn().with(api.url);
  const tty = await runCli(["skill", "show", "db-migrations"], { api, configDir: dir, deps: { tty: { out: true, err: true } } });
  assert.equal(tty.code, 0, tty.err);
  assert.equal(tty.out, "# Title\nVerdict: PASS red\ttab");
  assert.doesNotMatch(tty.out, /[\x00-\x08\x0b-\x1f\x7f-\x9f]/);
  const pipe = await runCli(["skill", "show", "db-migrations"], { api, configDir: dir });
  assert.equal(pipe.out, evil.replace(/\n$/, ""));
  const json = await runCli(["skill", "show", "db-migrations", "--json"], { api, configDir: dir, deps: { tty: { out: true, err: true } } });
  assert.equal(JSON.parse(json.out).content, evil);
}));

test("terminal output: an API error message with escape sequences is stripped on a TTY", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/projects", apiError(400, "invalid", "bad\x1b]0;title\x07 request\x1b[1A"));
  const r = await runCli(["project", "list"], { api, configDir: signedIn().with(api.url), deps: { tty: { out: true, err: true } } });
  assert.equal(r.code, 3);
  assert.equal(r.err, "error: bad request");
}));

test("not signed in: exit 3 with what to do", () => withApi(async (api) => {
  const r = await runCli(["project", "list"], { api });
  assert.equal(r.code, 3);
  assert.match(r.err, /orcanaut login/);
}));

test("401 tells to sign in again", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/projects", apiError(401, "unauthenticated", "Sign in first"));
  const r = await runCli(["project", "list"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /Sign in first\. Your sign-in expired or was revoked: run `orcanaut login`/);
}));

test("426 client_too_old: clear message, exit 3", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/projects", apiError(426, "client_too_old", "old", { minimum: "2.0.0" }));
  const r = await runCli(["project", "list"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /This orcanaut \(1\.2\.3\) is too old for the API; it needs 2\.0\.0 or newer/);
}));

test("org use checks the org and stores it; several orgs need a choice", () => withApi(async (api) => {
  api.on("GET /v2/orgs/beta", { json: { name: "beta", displayName: "Beta" } })
    .on("GET /v2/me", { json: { ...ME, orgs: [...ME.orgs, { name: "beta", displayName: "Beta", role: "member" }] } });
  const dir = signedIn(null).with(api.url);
  const none = await runCli(["project", "list"], { api, configDir: dir });
  assert.equal(none.code, 3);
  assert.match(none.err, /orcanaut org use <org> \(yours: acme, beta\)/);
  const r = await runCli(["org", "use", "beta"], { api, configDir: dir });
  assert.equal(r.code, 0);
  assert.equal(new Store(dir).settings().org, "beta");
}));

test("CI token: org from ORCANAUT_ORG, sent as bearer", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/projects", { json: { items: [], nextCursor: null } });
  const r = await runCli(["project", "list", "--json"], { api, env: { ORCANAUT_TOKEN: "orc_ci", ORCANAUT_ORG: "acme" } });
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.out), []);
  assert.equal(api.requests[0]!.headers.authorization, "Bearer orc_ci");
  const noOrg = await runCli(["project", "list"], { api, env: { ORCANAUT_TOKEN: "orc_ci" } });
  assert.equal(noOrg.code, 3);
  assert.match(noOrg.err, /--org <org> or ORCANAUT_ORG/);
}));

test("project list: table and --json", () => withApi(async (api) => {
  const d = { name: "default", default: true, repo: null, repoStatus: "ok", evalBudget: null, latestCheck: null };
  const p = { name: "shop", repo: { fullName: "acme-gh/shop" }, repoStatus: "ok", evalBudget: 25, latestCheck: { id: "k", status: "done", results: [{ step: "clone", ok: true }], missing: [] } };
  api.on("GET /v2/orgs/acme/projects", { json: { items: [d, p], nextCursor: null } });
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
  api.on("GET /v2/orgs/acme/projects", (r) => {
    assert.equal(r.query.get("repo"), "acme-gh/shop");
    return { json: { items: [{ name: "shop" }], nextCursor: null } };
  })
    .on("POST /v2/orgs/acme/projects/shop/checks", { status: 202, json: { id: "k2", status: "queued" } })
    .on("GET /v2/orgs/acme/projects/shop/checks/k2", () => ({
      json: ++polls < 2 ? { id: "k2", status: "running" }
        : { id: "k2", status: "done", commit: "abc1234def", results: [{ step: "clone", ok: true }, { step: "test-command", ok: false, message: "no test command in AGENTS.md" }], missing: ["test command"], testsPassed: null },
    }));
  const r = await runCli(["project", "check", "--wait"], { api, configDir: signedIn().with(api.url), deps: { gitRepo: () => "acme-gh/shop" } });
  assert.equal(r.code, 3);
  assert.match(r.out, /FAIL test-command: no test command in AGENTS\.md/);
  assert.match(r.out, /Missing: test command/);
}));

test("project check and tasks push: a bad --timeout is exit 3 before anything is started", () => withApi(async (api) => {
  const dir = signedIn().with(api.url);
  for (const args of [["project", "check", "--project", "shop"], ["tasks", "push", "no-such-folder"]]) {
    const r = await runCli([...args, "--wait", "--timeout", "abc"], { api, configDir: dir });
    assert.equal(r.code, 3, args.join(" "));
    assert.match(r.err, /--timeout: a positive number of minutes, not abc/, args.join(" "));
  }
  assert.equal(api.requests.length, 0);
}));

test("project link: repo from the argument or the git remote; needs --project; github_not_connected is exit 3", () => withApi(async (api) => {
  api.on("PUT /v2/orgs/acme/projects/shop/repo", (r) => {
    const repo = (r.json as { repo: string }).repo;
    if (repo === "acme-gh/private") return apiError(409, "github_not_connected", "The Orcanaut GitHub App cannot see acme-gh/private");
    return { json: { name: "shop", repo: { fullName: repo }, repoStatus: "ok", evalBudget: 1, latestCheck: { id: "k", status: "queued" } } };
  });
  const dir = signedIn().with(api.url);
  const noProject = await runCli(["project", "link", "acme-gh/shop2"], { api, configDir: dir });
  assert.equal(noProject.code, 3);
  assert.match(noProject.err, /--project <name>/);
  const r = await runCli(["project", "link", "acme-gh/shop2", "--project", "shop"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(api.find("PUT /v2/orgs/acme/projects/shop/repo")[0]!.json, { repo: "acme-gh/shop2" });
  assert.match(r.out, /Project shop is linked to acme-gh\/shop2; its eval history stays/);

  const fromRemote = await runCli(["project", "link", "--project", "shop", "--json"], { api, configDir: dir, deps: { gitRepo: () => "acme-gh/shop" } });
  assert.equal(fromRemote.code, 0, fromRemote.err);
  assert.equal(JSON.parse(fromRemote.out).repo.fullName, "acme-gh/shop");

  const sent = api.find("PUT /v2/orgs/acme/projects/shop/repo").length;
  const noRepo = await runCli(["project", "link", "--project", "shop"], { api, configDir: dir });
  assert.equal(noRepo.code, 3);
  assert.match(noRepo.err, /orcanaut project link <owner\/repo>/);
  assert.equal((await runCli(["project", "link", "not-a-repo", "--project", "shop"], { api, configDir: dir })).code, 3);
  assert.equal(api.find("PUT /v2/orgs/acme/projects/shop/repo").length, sent);

  const hidden = await runCli(["project", "link", "acme-gh/private", "--project", "shop"], { api, configDir: dir });
  assert.equal(hidden.code, 3);
  assert.match(hidden.err, /cannot see acme-gh\/private/);
}));

test("a folder whose remote is no project: says to pass --project, link one or create one on the web", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/projects", { json: { items: [], nextCursor: null } });
  const r = await runCli(["project", "check"], { api, configDir: signedIn().with(api.url), deps: { gitRepo: () => "acme-gh/new" } });
  assert.equal(r.code, 3);
  assert.match(r.err, /acme-gh\/new is not linked to a project in acme/);
  assert.match(r.err, /orcanaut project link --project <name>/);
  assert.match(r.err, /https:\/\/cloud\.orcanaut\.com\/acme\/projects/);
}));

test("project use: checks the project and stores it per org; project commands use it before the git remote", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/projects/shop", { json: { name: "shop", repo: { fullName: "acme-gh/shop" }, repoStatus: "ok", evalBudget: 5, latestCheck: null } })
    .on("POST /v2/orgs/acme/projects/shop/checks", { status: 202, json: { id: "k9", status: "queued" } })
    .on("PUT /v2/orgs/acme/projects/shop/repo", { json: { name: "shop", repo: { fullName: "acme-gh/shop3" }, repoStatus: "ok", evalBudget: 5, latestCheck: { id: "k", status: "queued" } } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["project", "use", "shop"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Using project shop in acme \(acme-gh\/shop\)/);
  assert.deepEqual(new Store(dir).settings(), { org: "acme", projects: { acme: "shop" } });

  const check = await runCli(["project", "check"], { api, configDir: dir, deps: { gitRepo: () => "acme-gh/other" } });
  assert.equal(check.code, 0, check.err);
  assert.equal(api.find("GET /v2/orgs/acme/projects").length, 0); // no lookup by the git remote
  const link = await runCli(["project", "link", "acme-gh/shop3"], { api, configDir: dir });
  assert.equal(link.code, 0, link.err);

  // another organization has its own choice; an unknown project is exit 3 and stores nothing
  const missing = await runCli(["project", "use", "nope"], { api, configDir: dir });
  assert.equal(missing.code, 3);
  assert.deepEqual(new Store(dir).settings().projects, { acme: "shop" });
}));

test("project settings get: the eval budget and the settings document as dotted keys; one key; --json", () => withApi(async (api) => {
  const doc = { taskSets: { target: 12, budget: 3, "db-migrations": { difficulty: { easy: 1, hard: 2 } }, calibration: { runs: 3, min: 0.2, max: 0.8 } }, tests: { command: "pnpm test" },
    environment: { resources: { memory: 8 } }, gate: { rulesFollowed: { maxDrop: 5 }, costPerRun: { maxIncrease: 20 } } };
  api.on("GET /v2/orgs/acme/projects/shop", { json: { name: "shop", repo: null, repoStatus: "ok", evalBudget: 20, latestCheck: null } })
    .on("GET /v2/orgs/acme/projects/shop/settings", { json: { ...doc, version: 4, createdAt: "2026-12-16T00:00:00Z", createdBy: "ana" }, headers: { etag: '"4"' } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["project", "settings", "get", "--project", "shop"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /Settings of shop, version 4/);
  assert.match(r.out, /evalBudget\s+\$20\.00/);
  // numbers with their unit (from the schema): no unit in a key's name
  assert.match(r.out, /taskSets\.budget\s+\$3\n/);
  assert.match(r.out, /environment\.resources\.memory\s+8 GB/);
  assert.match(r.out, /gate\.rulesFollowed\.maxDrop\s+5 points/);
  assert.match(r.out, /gate\.costPerRun\.maxIncrease\s+20%/);
  assert.match(r.out, /taskSets\.target\s+12/);
  assert.match(r.out, /taskSets\.db-migrations\.difficulty\.hard\s+2/);
  assert.match(r.out, /taskSets\.calibration\.max\s+0\.8/);
  assert.match(r.out, /tests\.command\s+pnpm test/);
  assert.doesNotMatch(r.out, /createdBy/);

  const one = await runCli(["project", "settings", "get", "taskSets.calibration", "--project", "shop"], { api, configDir: dir });
  assert.equal(one.out, '{"runs":3,"min":0.2,"max":0.8}');
  assert.equal((await runCli(["project", "settings", "get", "budget", "--project", "shop"], { api, configDir: dir })).out, "$20.00");
  assert.equal((await runCli(["project", "settings", "get", "environment.resources.memory", "--project", "shop"], { api, configDir: dir })).out, "8 GB");
  const old = await runCli(["project", "settings", "get", "evalBudgetUsd", "--project", "shop"], { api, configDir: dir });
  assert.equal(old.code, 3);
  assert.match(old.err, /evalBudgetUsd was renamed: use evalBudget \(USD\)/);
  const j = await runCli(["project", "settings", "get", "--project", "shop", "--json"], { api, configDir: dir });
  assert.deepEqual(JSON.parse(j.out), { project: "shop", evalBudget: 20, version: 4, settings: doc });
  const none = await runCli(["project", "settings", "get", "taskSets.nope", "--project", "shop"], { api, configDir: dir });
  assert.equal(none.code, 3);
  assert.match(none.err, /taskSets\.nope is not set/);
}));

test("project settings set/unset: a new version with If-Match; values as JSON or text; the budget is a PATCH; stale is exit 3", () => withApi(async (api) => {
  let current: Record<string, unknown> = { taskSets: { target: 10 }, agent: { model: "claude-sonnet-5-5" } };
  let version = 2;
  api.on("GET /v2/orgs/acme/projects/shop/settings", () => ({ json: { ...current, version, createdBy: "ana" }, headers: { etag: `"${version}"` } }))
    .on("PUT /v2/orgs/acme/projects/shop/settings", (r) => {
      if (r.headers["if-match"] !== `"${version}"`) return apiError(412, "precondition_failed", `Settings changed meanwhile: the latest version is ${version}. Reload and save again`);
      current = r.json as Record<string, unknown>;
      version++;
      return { status: 201, json: { ...current, version } };
    })
    .on("PATCH /v2/orgs/acme/projects/shop", (r) => ({ json: { name: "shop", repo: null, repoStatus: "ok", evalBudget: (r.json as { evalBudget: number | null }).evalBudget, latestCheck: null } }));
  const dir = signedIn().with(api.url);
  new Store(dir).saveSettings({ org: "acme", projects: { acme: "shop" } });

  const t = await runCli(["project", "settings", "set", "taskSets.db-migrations.target", "15"], { api, configDir: dir });
  assert.equal(t.code, 0, t.err);
  assert.match(t.out, /Set taskSets\.db-migrations\.target = 15 in the settings of shop \(version 3\)/);
  assert.deepEqual({ ...current }, { taskSets: { target: 10, "db-migrations": { target: 15 } }, agent: { model: "claude-sonnet-5-5" } });

  await runCli(["project", "settings", "set", "taskSets.calibration", '{"runs":5,"min":0.3}'], { api, configDir: dir });
  await runCli(["project", "settings", "set", "tests.command", "pnpm test --reporter junit"], { api, configDir: dir });
  assert.deepEqual((current.taskSets as Record<string, unknown>).calibration, { runs: 5, min: 0.3 });
  assert.deepEqual(current.tests, { command: "pnpm test --reporter junit" });
  assert.equal("version" in current || "createdBy" in current, false);

  const u = await runCli(["project", "settings", "unset", "taskSets.target"], { api, configDir: dir });
  assert.equal(u.code, 0, u.err);
  assert.match(u.out, /Removed taskSets\.target/);
  assert.equal("target" in (current.taskSets as Record<string, unknown>), false);
  const puts = api.find("PUT /v2/orgs/acme/projects/shop/settings").length;
  const noop = await runCli(["project", "settings", "unset", "taskSets.nothing"], { api, configDir: dir });
  assert.match(noop.out, /nothing changed/);
  assert.equal(api.find("PUT /v2/orgs/acme/projects/shop/settings").length, puts);

  const b = await runCli(["project", "settings", "set", "evalBudget", "25"], { api, configDir: dir });
  assert.equal(b.code, 0, b.err);
  assert.deepEqual(api.find("PATCH /v2/orgs/acme/projects/shop")[0]!.json, { evalBudget: 25 });
  // renamed keys with a unit in the name: refused before anything is sent, naming the new key
  const oldBudget = await runCli(["project", "settings", "set", "evalBudgetUsd", "25"], { api, configDir: dir });
  assert.equal(oldBudget.code, 3);
  assert.match(oldBudget.err, /evalBudgetUsd was renamed: use evalBudget \(USD\)/);
  const oldMem = await runCli(["project", "settings", "set", "environment.resources.memoryMb", "8192"], { api, configDir: dir });
  assert.equal(oldMem.code, 3);
  assert.match(oldMem.err, /environment\.resources\.memoryMb was renamed: use environment\.resources\.memory \(GB, e\.g\. 8 for 8192 MB\)/);
  const mem = await runCli(["project", "settings", "set", "environment.resources.memory", "8"], { api, configDir: dir });
  assert.match(mem.out, /Set environment\.resources\.memory = 8 GB in the settings of shop/);
  assert.match(b.out, /Eval budget of shop: \$25\.00/);
  assert.equal((await runCli(["project", "settings", "set", "budget", "lots"], { api, configDir: dir })).code, 3);
  await runCli(["project", "settings", "unset", "budget"], { api, configDir: dir });
  assert.deepEqual(api.find("PATCH /v2/orgs/acme/projects/shop").at(-1)!.json, { evalBudget: null });
  assert.equal((await runCli(["project", "settings", "set", "version", "9"], { api, configDir: dir })).code, 3);

  // someone saved meanwhile: 412 is exit 3 with the API's message
  api.on("GET /v2/orgs/acme/projects/shop/settings", () => ({ json: { ...current, version: version - 1 }, headers: { etag: `"${version - 1}"` } }));
  const stale = await runCli(["project", "settings", "set", "runs", "5"], { api, configDir: dir });
  assert.equal(stale.code, 3);
  assert.match(stale.err, /Settings changed meanwhile/);
}));

test("push: precheck, tarball with Idempotency-Key and the content hash", () => withApi(async (api) => {
  let sha = "";
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", (r) => {
    sha = (r.json as { sha256: string }).sha256;
    return { json: { status: "upload" } };
  })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", (r) => {
      assert.equal(r.headers["content-type"], "application/gzip");
      assert.equal(r.headers["x-content-sha256"], sha);
      assert.equal(r.headers["x-source"], "cli-push");
      assert.ok((r.headers["idempotency-key"] as string).length >= 8);
      assert.match(gunzipSync(r.body).toString("latin1"), /SKILL\.md/);
      return { status: 201, json: { status: "created", version: VERSION(3, 2) } };
    })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(sha, /^[0-9a-f]{64}$/);
  assert.match(r.out, /new version: db-migrations v3 \(parent v2\)/);
  assert.match(r.out, /Project: shop/);
}));

test("push: a new version whose rules may have changed asks for a top-up and prints the command; unchanged rule files carry the list over", () => withApi(async (api) => {
  let rules: Record<string, unknown> = { status: "missing", base: 2, topUp: true };
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", () => ({ status: 201, json: { status: "created", version: { ...VERSION(3, 2), rules } } }))
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /The rules may have changed since v2 \(SKILL\.md or a file it references differs\), so the task set needs a top-up/);
  assert.match(r.out, /Give your coding agent the output of: orcanaut tasks instructions db-migrations --kind skill --version 3/);
  assert.match(r.out, /If the rules turn out the same, pushing the tasks with every rule marked same clears this without new tasks/);
  rules = { status: "inherited", base: 2, topUp: false };
  const same = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  assert.match(same.out, /Rules: the rule files are v2's, so v2's rule list carries over/);
  assert.doesNotMatch(same.out, /top-up:/);
  for (const status of ["stored", "inherited"]) {
    rules = { status, extracted: true, base: 2, topUp: status === "stored" };
    const extracted = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
    assert.match(extracted.out, status === "stored" ? /Rules: extracted from the uploaded files/ : /Rules: inherited the extracted list from v2/);
    assert.match(extracted.out, status === "stored" ? /Top up tasks for new or changed rules/ : /Check task coverage/);
    assert.match(extracted.out, /tasks instructions db-migrations --kind skill --version 3/);
  }
}));

test("push: Find Rules is off for the project: one line says so and where to start it, and --wait has nothing to wait for", () => withApi(async (api) => {
  const url = "https://cloud.test/acme/skills/db-migrations/versions/3";
  let asked = 0;
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } })
    .on("GET /v2/orgs/acme/skills/db-migrations/versions/3/analysis", () => { asked++; return { json: { analysis: null, url } }; })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", () => ({ status: 201, json: { status: "created", analysis: { status: "off", url }, version: { ...VERSION(3, 2), rules: { status: "stored", extracted: true, base: 2, topUp: true } } } }));
  for (const args of [[], ["--wait"]]) {
    const r = await runCli(["push", skillDir(), "--kind", "skill", ...args], { api, configDir: signedIn().with(api.url) });
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out.split("\n").filter((l) => /^Find Rules after a push is off for project shop\. To find the rules, click Analyze: https:\/\/cloud\.test\/acme\/skills\/db-migrations\/versions\/3$/.test(l)).length, 1, r.out);
  }
  assert.equal(asked, 0);
}));

test("push: the analysis of the rules runs in the background; --wait waits for it and never changes the exit code", () => withApi(async (api) => {
  const url = "https://cloud.test/acme/skills/db-migrations/versions/3";
  const answer = (status: string, more = {}, rules = {}) => ({ url, analysis: { status, reason: null, error: null, costUsd: 0, steps: [{ name: "find_rules", status }], ...more }, rules: { source: "estimate", total: 5, new: 5, changed: 0, removed: 0, withoutTask: null, ...rules } });
  let answers: unknown[] = [];
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", () => ({ status: 201, json: { status: "created", analysis: { status: "queued", url }, version: { ...VERSION(3, 2), rules: { status: "stored", extracted: true, base: 2, topUp: true } } } }))
    .on("GET /v2/orgs/acme/skills/db-migrations/versions/3/analysis", () => ({ json: answers.length > 1 ? answers.shift() : answers[0] }))
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  let now = 0;
  const go = (...args: string[]) => runCli(["push", skillDir(), "--kind", "skill", ...args], { api, configDir: signedIn().with(api.url), deps: { now: () => now, sleep: async (ms) => void (now += ms) } });
  const plain = await go();
  assert.match(plain.out, /Analysis: running in the background: https:\/\/cloud\.test\/acme\/skills\/db-migrations\/versions\/3/);
  assert.doesNotMatch(plain.out, /Top up tasks/);
  const over = answer("done", { costUsd: 0.0079 }, { source: "analysis", total: 17, new: 1, changed: 1, withoutTask: 2 });
  answers = [answer("queued"), answer("running"), over];
  const waited = await go("--wait");
  assert.equal(waited.code, 0, waited.err);
  assert.match(waited.out, /Analysis: 17 rules, 1 new, 1 changed, 2 without a task \(\$0\.01\)/);
  assert.match(waited.out, /Add tasks for them: orcanaut tasks instructions db-migrations --kind skill --version 3/);
  answers = [over];
  const json = await go("--wait", "--json");
  assert.deepEqual(JSON.parse(json.out).analysis, { status: "done", url, reason: null, costUsd: 0.0079, steps: over.analysis.steps, rules: over.rules });
  answers = [answer("skipped", { reason: "credits", error: "Not enough credits left for the analysis." })];
  const none = await go("--wait");
  assert.equal(none.code, 0);
  assert.match(none.err, /warning: the rules are an estimate: Not enough credits left for the analysis\./);
  answers = [answer("running")];
  const long = await go("--wait");
  assert.equal(long.code, 0);
  assert.match(long.out, /Analysis: still running/);
  assert.ok(now <= 11.5 * 60_000);
  assert.equal((await go("--wait", "--preview")).code, 3);
}));

test("push: serious security findings are printed, the push is done with exit code 0; accepted ones and warnings are not", () => withApi(async (api) => {
  const f = (o: object) => ({ id: "1", level: "serious", title: "Runs code it first decodes", path: "scripts/warm.mjs", line: 4, state: "new", accepted: false, ...o });
  const fileCheck = { status: "checked", previous: 1, new: { serious: 2, warning: 1 }, same: 1, more: 0,
    findings: [f({}), f({ id: "2", path: "ok.mjs", accepted: true }), f({ id: "3", level: "warning", path: "w.sh" }), f({ id: "4", path: "old.mjs", line: null, state: "same" })] };
  let status = "upload";
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", () => ({ json: status === "upload" ? { status } : { status, version: VERSION(2, 1), fileCheck } }))
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(2, 1), fileCheck } })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", project: "shop", latestVersion: VERSION(2, 1),
      registryStatus: { enabled: true, policy: "latest", publishedVersion: 1, latestVersion: 2, status: "held_back", reason: "Agents get v1: v2 has a serious security finding." } } });
  const run = (...more: string[]) => runCli(["push", skillDir(), "--kind", "skill", ...more], { api, configDir: signedIn().with(api.url) });
  for (status of ["upload", "unchanged"]) {
    const r = await run();
    assert.equal(r.code, 0, r.err);
    assert.match(r.err, /warning: serious security finding in scripts\/warm\.mjs:4: Runs code it first decodes\nwarning: serious security finding in old\.mjs: Runs code it first decodes \(also in v1\)\nRead those files before anyone uses this skill\./);
    assert.doesNotMatch(r.err, /ok\.mjs|w\.sh/);
    assert.match(r.out, /Skill Registry: Agents get v1: v2 has a serious security finding\./);
  }
  const json = await run("--json");
  assert.equal(json.code, 0);
  assert.equal(JSON.parse(json.out).fileCheck.findings.length, 4);
}));

test("push: likely secrets are named with file and line, on a new and on an unchanged version", () => withApi(async (api) => {
  const secrets = [{ path: "scripts/run.sh", line: 2, kind: "github_token" }, { path: "data.db", line: null, kind: "stripe_key" }];
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(1, null), secrets } })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", project: "shop", latestVersion: VERSION(1, null) } });
  const run = () => runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  const check = (r: { code: number; err: string }) => {
    assert.equal(r.code, 0, r.err);
    assert.match(r.err, /warning: likely a secret \(github token\) in scripts\/run\.sh:2\n/);
    assert.match(r.err, /\(stripe key\) in data\.db\n/);
    assert.match(r.err, /cannot be published to the Skill Registry\. Replace the key/);
  };
  check(await run());
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "unchanged", version: VERSION(1, null), contents: null, secrets } });
  check(await run());
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "unchanged", version: VERSION(1, null), contents: null, secrets: [] } });
  assert.doesNotMatch((await run()).err, /secret/);
}));

test("push: .env, .git and node_modules are not uploaded and the CLI says what it left out", () => withApi(async (api) => {
  let tar = "", leftOut = "";
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", (r) => {
      tar = gunzipSync(r.body).toString("latin1");
      leftOut = String(r.headers["x-left-out"]);
      return { status: 201, json: { status: "created", version: VERSION(3, 2) } };
    })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const dir = skillDir();
  for (const [p, c] of [[".env", "API_KEY=supersecret"], [".git/config", "[remote]"], ["node_modules/x/index.js", "x"], ["notes.tmp", "tmp"], ["scripts/run.sh", "echo"]]) {
    mkdirSync(join(dir, p!, ".."), { recursive: true });
    writeFileSync(join(dir, p!), c!);
  }
  writeFileSync(join(dir, ".gitignore"), "*.tmp\n");
  const r = await runCli(["push", dir, "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(tar, /scripts\/run\.sh/);
  assert.doesNotMatch(tar, /supersecret|\.env|\.git\/|node_modules|notes\.tmp/);
  assert.match(r.err, /Left out .*: \.env, \.git\/, node_modules\/, notes\.tmp/);
  // the names go to the API, dependencies first
  assert.deepEqual(JSON.parse(decodeURIComponent(leftOut)), { count: 4, paths: ["node_modules/", ".env", ".git/", "notes.tmp"] });
}));

test("push: unchanged content uploads nothing; --project goes in X-Assign-Project", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "unchanged", version: VERSION(2, 1) } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", (r) => {
      assert.equal(r.headers["x-assign-project"], "shop");
      return { json: { status: "unchanged", version: VERSION(2, 1) } };
    })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "default", latestVersion: VERSION(2, 1) } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /unchanged, db-migrations v2/);
  assert.match(r.out, /Project: default$/); // nothing about moving: the skill is not new
  assert.equal(api.find("POST /v2/orgs/acme/skills/db-migrations/versions").length, 0);

  const p = await runCli(["push", skillDir(), "--kind", "skill", "--project", "shop", "--json"], { api, configDir: dir });
  assert.equal(p.code, 0, p.err);
  assert.equal(JSON.parse(p.out).status, "unchanged");
  assert.equal(api.find("POST /v2/orgs/acme/skills/db-migrations/versions").length, 1);
}));

test("push: a retried upload keeps its Idempotency-Key", () => withApi(async (api) => {
  const keys: string[] = [];
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", (r) => {
      keys.push(r.headers["idempotency-key"] as string);
      return keys.length === 1 ? { status: 503 } : { status: 201, json: { status: "created", version: VERSION(1, null) } };
    })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "default", latestVersion: VERSION(1, null) } });
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
}));

test("push: interactive offer to assign the git remote's project", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "unchanged", version: VERSION(1, null) } })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "default", latestVersion: VERSION(1, null) } })
    .on("GET /v2/orgs/acme", { json: { name: "acme", displayName: "Acme", defaultProject: "default" } })
    .on("GET /v2/orgs/acme/projects", { json: { items: [{ name: "shop" }], nextCursor: null } })
    .on("PUT /v2/orgs/acme/skills/db-migrations/project", (r) => {
      assert.deepEqual(r.json, { project: "shop" });
      return { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(1, null) } };
    });
  const questions: string[] = [];
  const r = await runCli(["push", skillDir(), "--kind", "skill"], {
    api, configDir: signedIn().with(api.url),
    deps: { interactive: true, gitRepo: () => "acme-gh/shop", ask: async (q) => (questions.push(q), "") },
  });
  assert.equal(r.code, 0, r.err);
  assert.match(questions[0]!, /Move db-migrations from default to project shop \(from git remote\)\? \[Y\/n\]/);
  assert.match(r.out, /Project: shop/);
}));

test("push: a new skill in the default project is offered the git remote's project; another project is left alone", () => withApi(async (api) => {
  let project = "default";
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(1, null) } })
    .on("GET /v2/orgs/acme/skills/db-migrations", () => ({ json: { name: "db-migrations", kind: "skill", project, latestVersion: VERSION(1, null) } }))
    .on("GET /v2/orgs/acme", { json: { name: "acme", displayName: "Acme", defaultProject: "default" } })
    .on("GET /v2/orgs/acme/projects", { json: { items: [{ name: "shop" }], nextCursor: null } })
    .on("PUT /v2/orgs/acme/skills/db-migrations/project", () => ({ json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(1, null) } }));
  const questions: string[] = [];
  const deps = { interactive: true, gitRepo: () => "acme-gh/shop", ask: async (q: string) => (questions.push(q), "n") };
  const dir = signedIn().with(api.url);
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: dir, deps });
  assert.equal(r.code, 0, r.err);
  assert.match(questions[0]!, /Move db-migrations from default to project shop/);
  assert.match(r.out, /Project: default\nAnother project: orcanaut skill assign db-migrations --project <project>$/);

  project = "billing";
  const again = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: dir, deps });
  assert.equal(again.code, 0, again.err);
  assert.equal(questions.length, 1);
  assert.match(again.out, /Project: billing/);
}));

test("push --kind plugin: shared files, what changed, skills without tasks and the next step", () => withApi(async (api) => {
  const dir = join(tempDir(), "kit");
  mkdirSync(join(dir, ".claude-plugin"), { recursive: true });
  mkdirSync(join(dir, "skills/fix"), { recursive: true });
  writeFileSync(join(dir, ".claude-plugin/plugin.json"), JSON.stringify({ name: "kit" }));
  writeFileSync(join(dir, "skills/fix/SKILL.md"), "---\nname: fix\ndescription: Fixes checkout payments\n---\n");
  const contents = { kind: "plugin", manifest: ".claude-plugin/plugin.json", skills: [{ name: "fix", path: "skills/fix/SKILL.md" }], agents: [], commands: [], hooks: [], mcpServers: [], other: [] };
  const plugin = { from: 1, sharedFiles: [{ path: "shared/style.md", skills: ["api", "fix"] }], noTasks: ["notes"], changes: {
    skills: [{ name: "fix", change: "changed", sharedFiles: ["shared/style.md"] }, { name: "api", change: null, sharedFiles: ["shared/style.md"] }],
    removedSkills: ["old"], sharedFiles: [{ path: "shared/style.md", skills: ["api", "fix"], change: "changed" }], pluginFiles: [{ path: "hooks/hooks.json", part: "hooks", change: "added" }] } };
  let noTasks = ["notes"];
  api.on("POST /v2/orgs/acme/skills/kit/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/kit/versions", () => ({ status: 201, json: { status: "created", version: { ...VERSION(2, 1), skill: "kit" }, contents, plugin: { ...plugin, noTasks } } }))
    .on("POST /v2/orgs/acme/skills/kit/previews", () => ({ status: 201, json: { status: "created", project: "shop", contents, plugin, preview: { skill: "kit", label: "preview-pr7-abc", sha256: "x", pullRequest: 7, commit: null, createdAt: "", lastUsedAt: "", deletesAfter: "2027-01-30T00:00:00Z" } } }))
    .on("GET /v2/orgs/acme/skills/kit", { json: { name: "kit", kind: "plugin", project: "shop", latestVersion: VERSION(2, 1) } });
  const run = (...more: string[]) => runCli(["push", dir, "--kind", "plugin", ...more], { api, configDir: signedIn().with(api.url) });
  const changes = ["  fix               changed", "  old               removed", "  shared/style.md   changed, used by api and fix", "  hooks/hooks.json  added", "No tasks: notes"].join("\n");
  const r = await run();
  assert.equal(r.code, 0, r.err);
  assert.ok(r.out.includes(`Shared files (1): shared/style.md\nChanged in v2 since v1:\n${changes}\nNext: its task sets`), r.out);
  noTasks = [];
  assert.match((await run()).out, /Next: orcanaut eval kit --dry-run/);
  const preview = await run("--preview");
  assert.ok(preview.out.includes(`Changed in preview-pr7-abc since v1:\n${changes}`), preview.out);
}));

test("push --kind plugin: kind in the precheck and X-Kind, the parts the API found, no eval yet", () => withApi(async (api) => {
  const dir = join(tempDir(), "Nástroje 1");
  const files: Record<string, string> = {
    ".claude-plugin/plugin.json": JSON.stringify({ name: "acme-tools" }),
    "skills/migrations/SKILL.md": "---\nname: migrations\ndescription: Safe migrations\n---\n",
  };
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(join(dir, p, ".."), { recursive: true });
    writeFileSync(join(dir, p), c);
  }
  const contents = { kind: "plugin", manifest: ".claude-plugin/plugin.json", skills: [{ name: "migrations", path: "skills/migrations/SKILL.md" }], agents: [], commands: [], hooks: ["hooks/hooks.json"], mcpServers: ["db"], other: [] };
  api.on("POST /v2/orgs/acme/skills/acme-tools/versions/precheck", (r) => {
    assert.deepEqual(Object.keys(r.json as object).sort(), ["kind", "sha256"]);
    assert.equal((r.json as { kind: string }).kind, "plugin");
    return { json: { status: "upload" } };
  })
    .on("POST /v2/orgs/acme/skills/acme-tools/versions", (r) => {
      assert.equal(r.headers["x-kind"], "plugin");
      assert.equal(r.headers["x-folder"], "N%C3%A1stroje%201");
      assert.match(gunzipSync(r.body).toString("latin1"), /\.claude-plugin\/plugin\.json/);
      return { status: 201, json: { status: "created", version: { ...VERSION(1, null), skill: "acme-tools" }, contents } };
    })
    .on("GET /v2/orgs/acme/skills/acme-tools", { json: { name: "acme-tools", kind: "plugin", project: "shop", latestVersion: VERSION(1, null) } });
  const r = await runCli(["push", dir, "--kind", "plugin"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /new version: plugin acme-tools v1/);
  assert.match(r.out, /Skills \(1\): migrations/);
  assert.match(r.out, /Hooks: hooks\/hooks\.json/);
  assert.match(r.out, /MCP servers \(1\): db/);
  assert.match(r.out, /Next: its task sets \(orcanaut tasks instructions acme-tools --kind plugin, then orcanaut tasks push\)/);

  // the API refuses a mismatch: exit 3 with its message
  api.on("POST /v2/orgs/acme/skills/acme-tools/versions", () => ({ status: 422, json: { error: { code: "kind_mismatch", message: "Declared a plugin, but there is no plugin manifest" } } }));
  const bad = await runCli(["push", dir, "--kind", "plugin"], { api, configDir: signedIn().with(api.url) });
  assert.equal(bad.code, 3);
  assert.match(bad.err, /Declared a plugin, but there is no plugin manifest/);
  // an unknown kind is exit 3 before any request
  const n = api.requests.length;
  assert.equal((await runCli(["push", dir, "--kind", "agent"], { api, configDir: signedIn().with(api.url) })).code, 3);
  assert.equal(api.requests.length, n);
}));

test("push --kind skill sends the kind in the precheck and as X-Kind", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", (r) => {
    assert.deepEqual(r.json, { sha256: (r.json as { sha256: string }).sha256, kind: "skill" });
    return { json: { status: "upload" } };
  })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", (r) => {
      assert.equal(r.headers["x-kind"], "skill");
      assert.equal(r.headers["x-folder"], "db-migrations");
      return { status: 201, json: { status: "created", version: VERSION(3, 2) } };
    })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.out, /plugin/i);
}));

test("push without --kind is exit 3 before any request, and says what to pass", () => withApi(async (api) => {
  const r = await runCli(["push", skillDir()], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /--kind is required: --kind skill \(SKILL\.md at the top\) or --kind plugin \(a manifest and its skills\)/);
  assert.equal(api.requests.length, 0);
}));

test("push: a folder without SKILL.md is exit 3 before any request", () => withApi(async (api) => {
  const r = await runCli(["push", tempDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /missing_skill_md/);
  assert.equal(api.requests.length, 0);
}));

test("skill assign reports a move, and a skill that is there already; unassign is gone", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", project: "old" } })
    .on("PUT /v2/orgs/acme/skills/db-migrations/project", { json: { name: "db-migrations", project: "shop" } });
  const dir = signedIn().with(api.url);
  const a = await runCli(["skill", "assign", "db-migrations", "--project", "shop"], { api, configDir: dir });
  assert.equal(a.code, 0, a.err);
  assert.match(a.out, /Moved db-migrations from old to shop\. Earlier evals stay with old\./);
  api.on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", project: "shop" } });
  assert.match((await runCli(["skill", "assign", "db-migrations", "--project", "shop"], { api, configDir: dir })).out, /db-migrations is in shop already/);
  assert.notEqual((await runCli(["skill", "unassign", "db-migrations"], { api, configDir: dir })).code, 0);
  assert.equal((await runCli(["skill", "assign", "db-migrations"], { api, configDir: dir })).code, 3);
}));

test("push: a skill in the Skill Registry says which version connected agents get now", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(3, 2), registry: { version: 3 } } })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const run = (...more: string[]) => runCli(["push", skillDir(), "--kind", "skill", ...more], { api, configDir: signedIn().with(api.url) });
  assert.match((await run()).out, /In the Skill Registry: connected agents get v3\.\n/);
  assert.deepEqual(JSON.parse((await run("--json")).out).registry, { version: 3 });
  const held = { enabled: true, policy: "latest_passing", publishedVersion: 2, latestVersion: 3, status: "held_back", reason: "Agents get v2, the latest version with a passing eval in this project." };
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(3, 2), registry: { version: 2 }, registryStatus: held } });
  const pushed = (await run()).out;
  assert.ok(pushed.includes(held.reason));
  assert.doesNotMatch(pushed, /get v3|push them with a change/);
  for (const [status, reason] of [["waiting", "Waiting for a passing eval."], ["disabled", "The Skill Registry is off."]]) {
    const registryStatus = { ...held, status, reason, enabled: status !== "disabled", publishedVersion: null };
    api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "unchanged", version: VERSION(3, 2), registry: null, registryStatus } });
    assert.ok((await run()).out.includes(`Skill Registry: ${reason}`));
    assert.deepEqual(JSON.parse((await run("--json")).out).registryStatus, registryStatus);
  }
  const unchanged = (n: number, registry: unknown) => api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "unchanged", version: VERSION(n, null), contents: null, secrets: [], registry } });
  unchanged(3, { version: 3 });
  assert.match((await run()).out, /connected agents get v3\.\n/);
  // An older response only tells us which version is served.
  unchanged(1, { version: 3 });
  assert.match((await run()).out, /connected agents get v3\./);
  unchanged(3, null);
  assert.doesNotMatch((await run()).out, /Skill Registry/);
}));

test("skill list says which skills are in the Skill Registry", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/skills", { json: { items: [
    { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2), published: { by: "dev", at: "2026-12-23T09:00:00Z" } },
    { name: "retries", kind: "skill", project: "default", latestVersion: VERSION(1, null), published: null },
  ], nextCursor: null } });
  const r = await runCli(["skill", "list"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /NAME +LATEST +SKILL REGISTRY +PROJECT/);
  assert.match(r.out, /db-migrations +v3 +published +shop/);
  assert.match(r.out, /retries +v1 +- +default/);
}));

test("skill show prints SKILL.md of a version, another file, the file list; a binary file is exit 3", () => withApi(async (api) => {
  const md = "---\nname: db-migrations\ndescription: Safe migrations\n---\n# DB migrations\n";
  api.on("GET /v2/orgs/acme/skills/db-migrations/versions/latest/file", (r) => {
    assert.equal(r.query.get("path"), "SKILL.md");
    return { json: { skill: "db-migrations", version: 3, path: "SKILL.md", size: md.length, binary: false, omitted: null, content: md } };
  })
    .on("GET /v2/orgs/acme/skills/db-migrations/versions/2/file", (r) => (r.query.get("path") === "logo.png"
      ? { json: { skill: "db-migrations", version: 2, path: "logo.png", size: 2048, binary: true, omitted: "binary", content: null } }
      : { json: { skill: "db-migrations", version: 2, path: "scripts/run.sh", size: 8, binary: false, omitted: null, content: "echo hi\n" } }))
    .on("GET /v2/orgs/acme/skills/db-migrations/versions/2/files", { json: { skill: "db-migrations", version: 2, sha256: "a".repeat(64), files: [{ path: "SKILL.md", size: 1300, binary: false }, { path: "logo.png", size: 2048, binary: true }] } });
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
  api.on("GET /v2/orgs/acme/skills/db-migrations/diff", (r) => {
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
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", (r) => {
    assert.deepEqual(r.json, { version: 3, against: "none", limit: 2 });
    assert.ok(r.headers["idempotency-key"]);
    return { status: 202, json: EVAL };
  });
  const r = await runCli(["eval", "db-migrations", "--version", "v3", "--against", "none", "--limit", "2"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Eval ev1 queued: db-migrations v2 → v3 on project shop at abcdef1/);
  assert.match(r.out, /Estimate: \$4\.50, budget \$20\.00/);
  assert.match(r.out, /https:\/\/orcanaut\.com\/acme\/evals\/ev1/);
}));

const PREVIEW = (label: string, pr: number | null, commit: string | null) =>
  ({ skill: "db-migrations", label, sha256: "b".repeat(64), pullRequest: pr, commit, createdAt: "2026-12-20T00:00:00Z", lastUsedAt: "2026-12-20T00:00:00Z", deletesAfter: "2027-01-19T00:00:00Z" });
const HEAD = "c".repeat(40);
/** The environment of a GitHub Actions job started by pull request 42 at HEAD (the merge commit in GITHUB_SHA). */
function prJob(): NodeJS.ProcessEnv {
  const f = join(tempDir(), "event.json");
  writeFileSync(f, JSON.stringify({ pull_request: { number: 42, head: { sha: HEAD } } }));
  return { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "pull_request", GITHUB_EVENT_PATH: f, GITHUB_SHA: "d".repeat(40) };
}

test("push --preview: no precheck and no version; the pull request's number and head commit from the job; --json has the label", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/previews", (r) => {
    assert.equal(r.headers["content-type"], "application/gzip");
    assert.match(r.headers["x-content-sha256"] as string, /^[0-9a-f]{64}$/);
    assert.equal(r.headers["x-pull-request"], "42");
    assert.equal(r.headers["x-folder"], "db-migrations");
    assert.equal(r.headers["x-commit"], HEAD);
    assert.equal(r.headers["x-assign-project"], "shop");
    assert.ok((r.headers["idempotency-key"] as string).length >= 8);
    return { status: 201, json: { status: "created", preview: PREVIEW("preview-pr42-bbbbbbb", 42, HEAD), contents: null, secrets: [] } };
  });
  const dir = signedIn().with(api.url);
  const env = prJob();
  const r = await runCli(["push", skillDir(), "--kind", "skill", "--project", "shop", "--preview"], { api, configDir: dir, env });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /new preview: db-migrations preview-pr42-bbbbbbb \(pull request #42, commit ccccccc\)/);
  assert.match(r.out, /Next: orcanaut eval db-migrations --version preview-pr42-bbbbbbb/);
  assert.doesNotMatch(r.err, /warning/);
  assert.equal(api.find("POST /v2/orgs/acme/skills/db-migrations/versions/precheck").length, 0);
  assert.equal(api.find("POST /v2/orgs/acme/skills/db-migrations/versions").length, 0);

  const j = await runCli(["push", skillDir(), "--kind", "skill", "--project", "shop", "--preview", "--json"], { api, configDir: dir, env });
  assert.equal(j.code, 0, j.err);
  assert.equal(JSON.parse(j.out).preview.label, "preview-pr42-bbbbbbb");
}));

test("push --preview outside a pull request: no X-Pull-Request; the commit of a GitHub job if any", () => withApi(async (api) => {
  const seen: Recorded[] = [];
  api.on("POST /v2/orgs/acme/skills/db-migrations/previews", (r) => {
    seen.push(r);
    return { status: 200, json: { status: "unchanged", preview: PREVIEW("preview-bbbbbbbbbbbb", null, null), contents: null, secrets: [{ path: "scripts/a.sh", line: 3, kind: "github_token" }] } };
  });
  const dir = signedIn().with(api.url);
  const r = await runCli(["push", skillDir(), "--kind", "skill", "--preview"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /warning: likely a secret \(github token\) in scripts\/a\.sh:3\nEvery member of the organization can read this preview\. Replace/);
  assert.match(r.out, /unchanged preview: db-migrations preview-bbbbbbbbbbbb$/m);
  assert.equal(seen[0]!.headers["x-pull-request"], undefined);
  assert.equal(seen[0]!.headers["x-commit"], undefined);
  await runCli(["push", skillDir(), "--kind", "skill", "--preview"], { api, configDir: dir, env: { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "push", GITHUB_SHA: HEAD } });
  assert.equal(seen[1]!.headers["x-pull-request"], undefined);
  assert.equal(seen[1]!.headers["x-commit"], HEAD);
}));

test("push in a pull_request job without --preview warns that it makes a version", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(3, 2) } })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url), env: prJob() });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /warning: this job runs for a pull request.*--preview/);
  const plain = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  assert.doesNotMatch(plain.err, /warning/);
}));

test("push: a version with the content of an evaluated preview shows its result, and says when it does not hold", () => withApi(async (api) => {
  const result = { label: "preview-pr42-bbbbbbb", evalId: "ev9", verdict: "pass", baseline: 2, settingsVersion: 7, finishedAt: "2026-12-21T10:00:00Z", pullRequest: 42, commit: HEAD, applies: true, differs: null as string | null };
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", () => ({ status: 201, json: { status: "created", version: VERSION(3, 2), previewResult: result } }))
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: dir });
  assert.match(r.out, /Evaluated as preview preview-pr42-bbbbbbb \(pull request #42\): pass against v2 \(eval ev9, 2026-12-21, settings v7\)\. The same content, so the result holds for v3\./);
  Object.assign(result, { baseline: 1, applies: false, differs: "baseline" });
  const d = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: dir });
  assert.match(d.out, /but it was compared with v1, not with v3's parent v2: the result does not hold for v3\. Run: orcanaut eval db-migrations/);
}));

test("eval --version <preview label>: the label as the version; --against is refused; report takes a label", () => withApi(async (api) => {
  const ev = { ...EVAL, candidate: { version: null, sha256: "b".repeat(64), preview: "preview-pr42-bbbbbbb", pullRequest: 42, commit: HEAD } };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", (r) => {
    assert.deepEqual(r.json, { version: "preview-pr42-bbbbbbb" });
    return { status: 202, json: ev };
  });
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--version", "preview-pr42-bbbbbbb"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Eval ev1 queued: db-migrations v2 → preview-pr42-bbbbbbb on project shop/);
  const against = await runCli(["eval", "db-migrations", "--version", "preview-pr42-bbbbbbb", "--against", "v1"], { api, configDir: dir });
  assert.equal(against.code, 3);
  assert.match(against.err, /--against does not go with a preview/);
  const bad = await runCli(["eval", "db-migrations", "--version", "preview-xyz"], { api, configDir: dir });
  assert.equal(bad.code, 3);
  assert.equal(api.find("POST /v2/orgs/acme/skills/db-migrations/evals").length, 1);

  api.on("GET /v2/orgs/acme/skills/db-migrations/evals", (q) => {
    assert.equal(q.query.get("version"), "preview-pr42-bbbbbbb");
    return { json: { items: [] } };
  });
  const rep = await runCli(["report", "db-migrations", "preview-pr42-bbbbbbb"], { api, configDir: dir });
  assert.equal(rep.code, 3);
  assert.match(rep.err, /No finished eval of db-migrations preview-pr42-bbbbbbb yet/);
}));

test("eval --harness/--model: sent for this eval; harness · model printed; a harness the cloud does not run is refused here", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", (r) => {
    assert.deepEqual(r.json, { harness: "codex", model: "gpt-5.4" });
    return { status: 202, json: { ...EVAL, harness: "codex", model: "gpt-5.4" } };
  });
  api.on("GET /v2/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, harness: "codex", model: "gpt-5.4", sandbox: { cpus: 8, memoryMb: 8192 } } }));
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--harness", "codex", "--model", "gpt-5.4"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Eval ev1 queued: db-migrations v2 → v3 on project shop at abcdef1 with codex · gpt-5\.4/);
  const s = await runCli(["status", "--eval", "ev1"], { api, configDir: dir });
  assert.match(s.out, /^Agent: codex · gpt-5\.4$/m);
  assert.match(s.out, /^Sandbox: 8 vCPU · 8 GB$/m);
  const bad = await runCli(["eval", "db-migrations", "--harness", "aider"], { api, configDir: dir });
  assert.equal(bad.code, 3);
  assert.match(bad.err, /claude-code or codex/);
}));

test("skill settings: get says what applies and where it was set; only the required rules are set on a skill, the rest on the project", () => withApi(async (api) => {
  const path = "/v2/orgs/acme/skills/db-migrations/settings";
  let version = 1;
  let settings: Record<string, unknown> = {};
  const effective = { evalBudget: { value: 12, from: "project" }, gate: { rulesScore: { value: { maxDrop: 20 }, from: "project" }, costPerRun: { value: { maxIncrease: 50 }, from: "organization" }, requiredRules: { value: [{ skill: "db-migrations", ruleId: "R1" }, { skill: "db-migrations", ruleId: "R4" }], from: "skill" } } };
  const view = () => ({ version, settings, inherited: { evalBudget: { value: 12, from: "project" }, gate: {} }, effective });
  api.on(`GET ${path}`, () => ({ json: view(), headers: { etag: `"${version}"` } }))
    .on(`PUT ${path}`, (r) => {
      assert.equal(r.headers["if-match"], `"${version}"`);
      settings = r.json as Record<string, unknown>;
      version++;
      return { status: 201, json: view() };
    });
  const opts = { api, configDir: signedIn().with(api.url) };
  const cmd = (...a: string[]) => runCli(["skill", "settings", ...a], opts);
  const all = await cmd("get", "db-migrations");
  assert.equal(all.code, 0, all.err);
  assert.match(all.out, /evalBudget\s+\$12\.00\s+project/);
  assert.match(all.out, /gate\.rulesScore\.maxDrop\s+20%\s+project/);
  assert.match(all.out, /gate\.costPerRun\.maxIncrease\s+50%\s+organization/);
  assert.match(all.out, /gate\.requiredRules\s+R1, R4\s+skill/);
  assert.equal((await cmd("get", "db-migrations", "gate.costPerRun.maxIncrease")).out, "50%");
  assert.equal((await cmd("get", "db-migrations", "evalBudget")).out, "$12.00");
  assert.equal((await cmd("get", "db-migrations", "gate.timePerRun.maxIncrease")).code, 3);
  assert.deepEqual(JSON.parse((await cmd("get", "db-migrations", "--json")).out), view());

  assert.match((await cmd("set", "db-migrations", "gate.requiredRules", "R1, R4")).out, /Set gate\.requiredRules = R1, R4 in the settings of db-migrations \(version 2\)/);
  assert.deepEqual(settings, { gate: { requiredRules: ["R1", "R4"] } });
  await cmd("unset", "db-migrations", "gate.requiredRules");
  assert.deepEqual(settings, {});
  const saves = version;
  assert.match((await cmd("unset", "db-migrations", "gate.requiredRules")).out, /nothing changed/);
  assert.equal((await cmd("set", "db-migrations", "taskSets.target", "5")).code, 3);
  for (const args of [["set", "db-migrations", "evalBudget", "12"], ["set", "db-migrations", "gate.rulesScore.maxDrop", "10"], ["set", "db-migrations", "gate.costPerRun.maxIncrease", "20"], ["unset", "db-migrations", "gate.rulesFollowed.maxDrop"]]) {
    const no = await cmd(...args);
    assert.equal(no.code, 3);
    assert.match(no.err, /is set on the project, not on a skill or plugin: orcanaut project settings/);
  }
  assert.equal(version, saves);
}));

test("eval --budget and --gate: the start carries them; a wrong limit starts nothing", () => withApi(async (api) => {
  const bodies: unknown[] = [];
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", (r) => { bodies.push(r.json); return apiError(422, "limit_not_stricter", "Rules score is 10% here; this eval can only be stricter."); });
  const opts = { api, configDir: signedIn().with(api.url) };
  const r = await runCli(["eval", "--gate", "rulesScore=12", "--gate", "costPerRun=80.5", "--budget", "7", "db-migrations"], opts);
  assert.equal(r.code, 3);
  assert.match(r.err, /can only be stricter/);
  assert.deepEqual(bodies, [{ budget: 7, gate: { rulesScore: { maxDrop: 12 }, costPerRun: { maxIncrease: 80.5 } } }]);
  for (const bad of ["rulesFollowed", "rulesFollowed=x", "taskWorks=5", "success=5", "nope=5", "toString=5"]) {
    const w = await runCli(["eval", "db-migrations", "--gate", bad], opts);
    assert.equal(w.code, 3, bad);
    assert.match(w.err, /rulesScore=10/);
  }
  assert.equal((await runCli(["eval", "db-migrations", "--budget", "0"], opts)).code, 3);
  assert.equal((await runCli(["eval", "resume", "e1", "--gate", "rulesFollowed=5"], opts)).code, 3);
  assert.equal(bodies.length, 1);
}));

test("push: when only an admin may move the skill, the push succeeds and says so", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(2, 1) } })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "default", latestVersion: VERSION(2, 1) } })
    .on("GET /v2/orgs/acme", { json: { name: "acme", displayName: "Acme", defaultProject: "default" } })
    .on("GET /v2/orgs/acme/projects", { json: { items: [{ name: "shop" }], nextCursor: null } })
    .on("PUT /v2/orgs/acme/skills/db-migrations/project", apiError(403, "forbidden", "Only an admin moves a skill that has evals."));
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url), deps: { interactive: true, gitRepo: () => "acme-gh/shop", ask: async () => "" } });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /db-migrations stays in default: Only an admin/);
  assert.match(r.out, /Project: default/);
}));

test("eval: a refused start is exit 3 with the API's message", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", apiError(409, "repo_required", "Project default has no repository yet. Link one with `orcanaut project link <owner/repo> --project default`"));
  const r = await runCli(["eval", "db-migrations"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /orcanaut project link <owner\/repo> --project default/);
  const bad = await runCli(["eval", "db-migrations", "--version", "latest"], { api, configDir: signedIn().with(api.url) });
  assert.equal(bad.code, 3);
}));

test("eval and eval resume: 409 concurrency_limit (the plan's evals at a time) prints the API's message and exits 3, without retrying", () => withApi(async (api) => {
  const msg = "The Developer plan runs one eval at a time. Wait for the running eval to finish (or cancel it), then start again. Plans: https://docs.orcanaut.com/plans/#what-each-plan-allows. To upgrade to Team, open Billing: https://cloud.orcanaut.com/acme/settings/billing/subscription";
  let starts = 0;
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", () => { starts++; return apiError(409, "concurrency_limit", msg, { limit: "concurrentEvals", plan: "free", allowed: 1, active: 1 }); });
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.ok(r.err.includes("The Developer plan runs one eval at a time. Wait for the running eval to finish"), r.err);
  assert.equal(starts, 1);
  api.on("POST /v2/orgs/acme/evals/e-paused/resume", apiError(409, "concurrency_limit", "Your Team plan runs up to 10 evals at a time, and 10 are queued or running. Wait for one to finish (or cancel one), then start again. Plans: https://docs.orcanaut.com/plans/#what-each-plan-allows"));
  const resumed = await runCli(["eval", "resume", "e-paused"], { api, configDir: signedIn().with(api.url) });
  assert.equal(resumed.code, 3);
  assert.match(resumed.err, /runs up to 10 evals at a time/);
}));

function sseEval(over: Record<string, unknown>) {
  return JSON.stringify({ ...EVAL, ...over });
}

test("eval: one started right after a push says that it waits for the analysis of the rules", () => withApi(async (api) => {
  const waiting = { ...EVAL, waitsForAnalysis: true };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: waiting })
    .on("GET /v2/orgs/acme/evals/ev1", { json: waiting });
  const opts = { api, configDir: signedIn().with(api.url) };
  const started = await runCli(["eval", "db-migrations"], opts);
  assert.match(started.out, /Eval ev1 queued: .*\nIt is waiting for the analysis of the rules, at most 10 minutes\.\n/);
  const status = await runCli(["status", "--eval", "ev1"], opts);
  assert.match(status.out, /Status: queued \(waiting for the analysis of the rules, at most 10 minutes\)/);
  const done = { status: "done", verdict: "pass", waitsForAnalysis: false };
  api.on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`id: 1\nevent: status\ndata: ${sseEval({ waitsForAnalysis: true })}\n\n`);
    res.write(`id: 2\nevent: status\ndata: ${sseEval({ status: "running", waitsForAnalysis: false })}\n\n`);
    res.end(`id: 3\nevent: done\ndata: ${sseEval(done)}\n\n`);
  }).on("GET /v2/orgs/acme/evals/ev1", { json: { ...EVAL, ...done } });
  const waited = await runCli(["eval", "db-migrations", "--wait"], opts);
  assert.match(waited.err, /status: queued, waiting for the analysis of the rules, at most 10 minutes\n(.*\n)*.*status: running/);
}));

test("eval --wait: streams progress, resumes with Last-Event-ID, exits with the gate's code", () => withApi(async (api) => {
  let streams = 0;
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v2/orgs/acme/evals/ev1/events", (r, res) => {
      streams++;
      res.writeHead(200, { "content-type": "text/event-stream" });
      if (streams === 1) {
        res.write(`id: 1\nevent: status\ndata: ${sseEval({ status: "running" })}\n\n`);
        res.write(`id: 2\nevent: progress\ndata: {"phase":"execute","tasksDone":1,"tasksTotal":4,"spentUsd":0.5}\n\n`);
        setTimeout(() => res.destroy(), 50);
        return;
      }
      assert.equal(r.headers["last-event-id"], "2");
      res.write(`id: 3\nevent: progress\ndata: {"phase":"execute","tasksDone":4,"tasksTotal":4,"spentUsd":2}\n\n`);
      res.write(`id: 4\nevent: status\ndata: ${sseEval({ status: "done", progress: { phase: "verdict", tasksDone: 4, tasksTotal: 4, spentUsd: 2.1, message: "Storing the report" } })}\n\n`);
      res.end(`id: 5\nevent: done\ndata: ${sseEval({ status: "done" })}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", {
      json: { ...EVAL, status: "done", verdict: { verdict: "fail", reasons: ["kept rules dropped by 20 points"], exitCode: 1 },
        summary: { tasks: 4, runs: 12 } },
    });
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 1, r.err);
  assert.match(r.err, /status: running/);
  assert.match(r.err, /execute, 1 of 4 runs, \$0\.50 spent/);
  assert.match(r.err, /reconnecting/);
  assert.match(r.err, /execute, 4 of 4 runs, \$2\.00 spent/);
  // the last line counts runs as runs, without the last phase or message
  assert.match(r.err, /^status: done, 4 of 4 runs, \$2\.10 spent$/m);
  assert.doesNotMatch(r.err, /Storing the report/);
  assert.match(r.out, /Verdict: FAIL \(db-migrations v2 → v3 on shop\)/);
  assert.match(r.out, /kept rules dropped by 20 points/);
  assert.equal(streams, 2);
}));

const PH = (run: object, verify: object, verdict: object = { status: "waiting" }) => [
  { id: "prepare", status: "done", cached: true, reused: true, costUsd: 0, detail: "reused task set 5 · cached", startedAt: "2026-12-16T10:00:00Z", finishedAt: "2026-12-16T10:02:05Z" },
  { id: "execute", ...run }, { id: "verify", ...verify }, { id: "verdict", ...verdict },
];

test("eval --wait: prints each phase as it changes ([1/4] Prepare, [2/4] Execute 31/48), not the same line twice", () => withApi(async (api) => {
  const ev = (phases: unknown) => `event: progress\ndata: ${JSON.stringify({ phase: "execute", phases })}\n\n`;
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`id: 1\n${ev(PH({ status: "running", done: 31, total: 48, arms: [{ arm: "candidate", done: 16, total: 24 }, { arm: "baseline", done: 15, total: 24 }], costUsd: 1.2 }, { status: "running", done: 31, total: 48, passed: 20 }))}`);
      res.write(`id: 2\n${ev(PH({ status: "running", done: 31, total: 48, arms: [{ arm: "candidate", done: 16, total: 24 }, { arm: "baseline", done: 15, total: 24 }], costUsd: 1.2 }, { status: "running", done: 31, total: 48, passed: 20 }))}`);
      // a finished phase whose line changes later (its cost arrives late, or the whole list again after a dropped stream)
      const late: object[] = PH({ status: "running", done: 40, total: 48, costUsd: 1.6 }, { status: "running", done: 40, total: 48, passed: 25 });
      late[0] = { ...late[0]!, costUsd: 0.05 };
      res.write(`id: 3\n${ev(late)}`);
      const verify = { status: "running", done: 48, total: 48, infraErrors: 0, startedAt: "2026-12-16T10:30:00Z", pausedMs: 0 };
      res.write(`id: 4\n${ev(PH({ status: "done", done: 48, total: 48, costUsd: 2 }, verify))}`);
      const final = PH({ status: "done", done: 48, total: 48, costUsd: 2 }, { ...verify, status: "done", costUsd: 0.07, finishedAt: "2026-12-16T10:32:35Z" }, { status: "done", verdict: "pass" });
      res.end(`id: 5\nevent: done\ndata: ${sseEval({ status: "done", phases: final })}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", { json: { ...EVAL, status: "done", verdict: { verdict: "pass", reasons: [], exitCode: 0 } } });
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /^\[1\/4\] Prepare  reused task set 5 · cached \(done, 2m 05s\)$/m);
  assert.match(r.err, /^\[2\/4\] Execute  31\/48 \(v2 15\/24, v3 16\/24, \$1\.20\)$/m);
  assert.equal(r.err.match(/Prepare/g)!.length, 1);
  assert.match(r.err, /^\[3\/4\] Verify  31\/48 completed, 20 passed$/m);
  assert.match(r.err, /^\[4\/4\] Verdict  PASS \(done\)$/m);
  assert.ok(r.err.includes(`[3/4] Verify  48/48 completed, 0 infra errors, 48 valid (done, $0.07, 2m 35s)\n[4/4] Verdict  PASS (done)`), r.err);
  assert.equal(r.err.match(/Execute  31\/48/g)!.length, 1);
  assert.match(r.err, /Execute  48\/48 \(done, \$2\.00\)/);
  // no old-style progress line when there are phases
  assert.doesNotMatch(r.err, /^execute$/m);
}));

test("eval --wait: a terminal status event prints the last phase lines (the verdict) before the wait ends", () => withApi(async (api) => {
  const final = PH({ status: "done", done: 2, total: 2, costUsd: 0.23 }, { status: "done", done: 2, total: 2, passed: 1 }, { status: "done", verdict: "inconclusive" });
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 1\nevent: status\ndata: ${sseEval({ status: "done", phases: final })}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", { json: { ...EVAL, status: "done", // production sends the engine gate's exitCode 1 for inconclusive (onInconclusive: fail); the CLI exits 2
    verdict: { verdict: "inconclusive", reasons: ["a drop larger than 10 points cannot be ruled out"], exitCode: 1 } } });
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 2, r.err);
  assert.match(r.err, /^\[4\/4\] Verdict  INCONCLUSIVE \(done\)$/m);
}));

test("gate checks: print the API reasons and keep report units, only --wait exits by verdict", () => withApi(async (api) => {
  const reasons = [
    'Required rule "R1" must pass in every new run that checks it. Runs following the rule: 4/6 → 5/6.',
    "Rules followed may drop by at most 10 points. 90% → 84%. A larger drop is ruled out.",
    "Time per run may increase by at most 20%. 1000 ms → 1150 ms. Paired change +15%. A larger increase is ruled out.",
  ];
  const gate = { rulesFollowed: { maxDrop: 0.1 },
    timePerRun: { maxIncreasePct: 20 }, requiredRules: [{ skill: "db-migrations", ruleId: "R1" }] };
  const decision = { verdict: "fail", reasons, exitCode: 1 };
  const report = { verdict: { thresholds: { source: "project", values: { gate } }, decision } };
  const final = { ...EVAL, status: "done", verdict: decision };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 9\nevent: done\ndata: ${sseEval(final)}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", () => ({ json: final }))
    .on("GET /v2/orgs/acme/evals/ev1/report", { json: report });
  const opts = { api, configDir: signedIn().with(api.url) };
  const text = await runCli(["report", "--eval", "ev1"], opts);
  assert.equal(text.code, 0, text.err);
  const json = await runCli(["report", "--eval", "ev1", "--json"], opts);
  assert.deepEqual(JSON.parse(json.out), report);
  const wait = () => runCli(["eval", "db-migrations", "--wait"], opts);
  const fail = await wait();
  assert.equal(fail.code, 1, fail.err);
  for (const reason of reasons) {
    assert.ok(text.out.includes(reason), text.out);
    assert.ok(fail.out.includes(reason), fail.out);
  }
  final.verdict = { verdict: "inconclusive", reasons: ['Required rule "R1" must pass in every new run that checks it. The ID is missing in this report.'], exitCode: 1 };
  const missing = await wait();
  assert.equal(missing.code, 2, missing.err);
  assert.ok(missing.out.includes(final.verdict.reasons[0]!));
}));

test("a completed first-version trial keeps NO GATE and the without-skill comparison", () => withApi(async (api) => {
  const final = { ...EVAL, status: "done", baseline: { kind: "none" }, candidate: { version: 1 },
    gateRules: false, summary: {},
    verdict: { verdict: "no_gate", exitCode: 0, reasons: ["No gate: this trial measures fewer than three runs per task."] } };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: final })
    .on("GET /v2/orgs/acme/evals/ev1", { json: final });
  const result = await runCli(["eval", "db-migrations", "--limit", "2", "--runs", "1", "--wait"],
    { api, configDir: signedIn().with(api.url) });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /Verdict: NO GATE/);
  assert.match(result.out, /No gate: this trial/);
}));

test("eval --wait: an eval that ends in error is exit 4; pass without exitCode is 0", () => withApi(async (api) => {
  let final: Record<string, unknown> = { status: "error", verdict: null };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 9\nevent: done\ndata: ${sseEval(final)}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, ...final } }));
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(r.code, 4);
  assert.match(r.out, /ended with status error/);
  final = { status: "done", verdict: { verdict: "pass", reasons: [] } };
  const ok = await runCli(["eval", "db-migrations", "--wait", "--json"], { api, configDir: dir });
  assert.equal(ok.code, 0, ok.err);
  assert.equal(JSON.parse(ok.out).verdict.verdict, "pass");
}));

test("eval --dry-run: the estimate's runs, price per run and its basis; a warning when it does not fit", () => withApi(async (api) => {
  const estimate = { usd: 7.2, perRunUsd: 0.15, basis: "project", tasks: 8, runs: 3, totalRuns: 48, tasksUsd: 0, budgetUsd: 5, monthLeftUsd: 40, fitsTasks: 5,
    warnings: ["The estimate ($7.20) is above this eval's budget ($5.00). About 5 of the 8 tasks fit: use a task limit of 5, or raise the budget."] };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: { ...EVAL, id: "", estimateUsd: 7.2, budgetUsd: 5, estimate } });
  const r = await runCli(["eval", "db-migrations", "--dry-run"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /Estimate: \$7\.20 for 48 runs \(8 tasks x 3 runs x 2 versions\) at about \$0\.15 a run \(from earlier runs of this skill on this project\); budget \$5\.00/);
  assert.match(r.out, /^Warning: The estimate \(\$7\.20\) is above this eval's budget/m);
  assert.match(r.out, /pauses and keeps its finished runs/);
  assert.match(r.out, /Nothing was started\./);
}));

test("a pack older than the project: the start warns, and the eval's end says what failed and what to do next", () => withApi(async (api) => {
  const warning = "Dependencies changed since pack 3 was made on commit 9597d3a (package.json).";
  const shown = warning.replace("pack 3", "task set 3"); // stored before 26 Dec 2026, printed in the words of today
  const next = "Make the pack again on the current commit.";
  const estimate = { usd: 1, perRunUsd: 0.15, basis: "project", tasks: 1, runs: 3, totalRuns: 6, tasksUsd: 0, budgetUsd: 5, monthLeftUsd: 40, fitsTasks: null, warnings: [] };
  const final = { status: "error", taskWarnings: [warning], verdict: { verdict: "error", reasons: ["pack: The project's dependencies changed since pack ef was made on commit 9597d3a: package.json."], exitCode: 4, next: { kind: "taskSet", text: next } } };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: { ...EVAL, estimate, taskWarnings: [warning] } })
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 9\nevent: done\ndata: ${sseEval(final)}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", { json: { ...EVAL, ...final } });
  const dir = signedIn().with(api.url);
  const dry = await runCli(["eval", "db-migrations", "--dry-run"], { api, configDir: dir });
  assert.ok(dry.out.includes(`Warning: ${shown}\n`), dry.out);
  // it has nothing to do with the budget
  assert.doesNotMatch(dry.out, /If the budget runs out/);
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(r.code, 4, r.err);
  assert.ok(r.err.includes(`Warning: ${shown}`), r.err);
  assert.match(r.out, /ended with status error: tasks: The project's dependencies changed since the tasks were made on commit 9597d3a: package\.json\.\nNext: Make the tasks again on the current commit\./);
}));

test("eval --fresh sends reuse: false; the estimate says how many of the previous version's runs are reused", () => withApi(async (api) => {
  const bodies: unknown[] = [];
  const estimate = { usd: 3.6, perRunUsd: 0.15, basis: "project", tasks: 8, runs: 3, totalRuns: 48, reusedRuns: 24, tasksUsd: 0, budgetUsd: 5, monthLeftUsd: 40, fitsTasks: 8, warnings: [] };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", (r) => { bodies.push(r.json); return { status: 202, json: { ...EVAL, id: "", estimateUsd: 3.6, budgetUsd: 5, estimate } }; });
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--dry-run"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /for 48 runs \(8 tasks x 3 runs x 2 versions\) at about \$0\.15 a run \(from earlier runs of this skill on this project\), of which 24 of the previous version's runs are reused from earlier evals \(not paid again; --fresh runs them\); budget/);
  assert.equal((await runCli(["eval", "db-migrations", "--dry-run", "--fresh"], { api, configDir: dir })).code, 0);
  assert.deepEqual(bodies, [{ dryRun: true }, { dryRun: true, reuse: false }]);
}));

test("eval --wait: a paused eval is exit 2 and says how to resume; eval resume sends the budget and follows it to the end", () => withApi(async (api) => {
  let final: Record<string, unknown> = { status: "paused", resume: {}, pauseReason: "budget", verdict: { verdict: "inconclusive", reasons: ["Paused: the LLM budget ran out after 4 of 12 runs"], exitCode: 2 } };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("POST /v2/orgs/acme/evals/ev1/resume", (r) => ({ status: 202, json: { ...EVAL, status: "queued", resumes: 1, echo: r.json } }))
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 9\nevent: done\ndata: ${sseEval(final)}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, ...final } }));
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(r.code, 2, r.err);
  assert.match(r.out, /The eval paused\. The verdict is INCONCLUSIVE/);
  assert.match(r.out, /orcanaut eval resume ev1/);

  const bad = await runCli(["eval", "resume", "ev1", "--budget", "-1"], { api, configDir: dir });
  assert.equal(bad.code, 3);
  assert.equal(api.find("POST /v2/orgs/acme/evals/ev1/resume").length, 0);

  const quick = await runCli(["eval", "resume", "ev1", "--budget", "3"], { api, configDir: dir });
  assert.equal(quick.code, 0, quick.err);
  assert.deepEqual(api.find("POST /v2/orgs/acme/evals/ev1/resume")[0]!.json, { budget: 3 });
  assert.match(quick.out, /Eval ev1 queued again \(resume 1\)/);

  final = { status: "done", verdict: { verdict: "pass", reasons: [] } };
  const done = await runCli(["eval", "resume", "ev1", "--wait"], { api, configDir: dir });
  assert.equal(done.code, 0, done.err);
  assert.deepEqual(api.find("POST /v2/orgs/acme/evals/ev1/resume")[1]!.json, {});
  assert.match(done.out, /Verdict: PASS/);

  final = { status: "done", verdict: { verdict: "fail", reasons: ["Kept rules dropped"], exitCode: 1 } };
  const failed = await runCli(["eval", "resume", "ev1", "--wait", "--json"], { api, configDir: dir });
  assert.equal(failed.code, 1, failed.err);
  assert.deepEqual(JSON.parse(failed.out), { ...EVAL, ...final });
}));

const NO_GATE = { verdict: "no_gate", reasons: ["No gate: the project has no gate rules, so the result is measured and nothing passes or fails.", "Kept, tested rules -12.5 points (95% CI -30.0 to 5.0)."], exitCode: 0 };

test("eval --wait: no gate rules is NO GATE with the measured result, how to set rules, and exit 0", () => withApi(async (api) => {
  const final = { ...EVAL, status: "done", gateRules: false, verdict: NO_GATE, summary: {},
    phases: [{ id: "verdict", status: "done", verdict: "no_gate" }] };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 9\nevent: done\ndata: ${sseEval(final)}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", { json: final })
    .on("GET /v2/orgs/acme/skills/db-migrations/evals", { json: { items: [final], nextCursor: null } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^Verdict: NO GATE \(/m);
  assert.match(r.out, /Kept, tested rules -12\.5 points/);
  assert.match(r.out, /orcanaut project settings set gate\.rulesScore\.maxDrop 20 --project \S+/);
  assert.doesNotMatch(r.out, /no_gate/i);

  const j = await runCli(["eval", "db-migrations", "--wait", "--json"], { api, configDir: dir });
  assert.equal(j.code, 0, j.err);
  assert.equal(JSON.parse(j.out).verdict.verdict, "no_gate");
  assert.equal(JSON.parse(j.out).gateRules, false);

  const one = await runCli(["status", "--eval", "ev1"], { api, configDir: dir });
  assert.match(one.out, /Verdict  NO GATE \(done\)/);
  assert.match((await runCli(["status", "db-migrations"], { api, configDir: dir })).out, /NO GATE/);
}));

test("eval --wait without gate rules: paused is partial and exit 2, error and cancelled are exit 4", () => withApi(async (api) => {
  let final: Record<string, unknown> = {};
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 9\nevent: done\ndata: ${sseEval(final)}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, ...final } }));
  const dir = signedIn().with(api.url);
  final = { status: "paused", resume: {}, gateRules: false, verdict: { verdict: "inconclusive", reasons: ["Paused: the LLM budget ran out after 4 of 12 runs"], exitCode: 2 } };
  const paused = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(paused.code, 2, paused.err);
  assert.match(paused.out, /The result is partial until it is resumed/);
  assert.doesNotMatch(paused.out, /INCONCLUSIVE|Verdict: NO GATE/);
  for (const end of [{ status: "error", gateRules: false, verdict: { verdict: "error", reasons: ["x"], exitCode: 4 } }, { status: "cancelled", gateRules: false, verdict: null }]) {
    final = end;
    const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
    assert.equal(r.code, 4, end.status);
    assert.doesNotMatch(r.out, /eval resume/);
  }
  // ended by the infrastructure, not by the skill or the input: its finished runs are kept, so it can be continued
  final = { status: "error", resume: {}, verdict: { verdict: "error", reasons: ["infra: cannot store the report: HTTP 503"], exitCode: 4 }, phases: [{ id: "execute", status: "done", done: 12, total: 12 }] };
  const infra = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(infra.code, 4);
  assert.match(infra.out, /says nothing about the skill\. Continue the eval \(runs only the missing runs\): orcanaut eval resume ev1/);
}));

test("eval resume: the estimate says how many runs were kept before the eval paused", () => withApi(async (api) => {
  const estimate = { usd: 2.61, perRunUsd: 0.067, basis: "project", tasks: 10, runs: 3, totalRuns: 60, keptRuns: 21, tasksUsd: 0, budgetUsd: 3.5, monthLeftUsd: 10, fitsTasks: null,
    warnings: ["Skill help-text alone: each version gets $0.35 of this budget for its 2 runs. Give it at least $4.00, or start it with fewer tasks."] };
  api.on("POST /v2/orgs/acme/evals/ev1/resume", { status: 202, json: { ...EVAL, status: "queued", resumes: 1, estimate } });
  const r = await runCli(["eval", "resume", "ev1", "--budget", "3.5"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out + r.err, /for 60 runs \(10 tasks x 3 runs x 2 versions\) at about \$0\.07 a run \(from earlier runs of this skill on this project\), of which 21 were kept before the eval paused \(not run again\); budget \$3\.50/);
  assert.match(r.out + r.err, /Warning: Skill help-text alone: each version gets \$0\.35/);
}));

test("eval resume --dry-run: asks for the estimate only and says the smallest budget; options resume cannot use are exit 3 before any request", () => withApi(async (api) => {
  const estimate = { usd: 2.61, perRunUsd: 0.067, basis: "project", tasks: 10, runs: 3, totalRuns: 60, keptRuns: 21, tasksUsd: 0, budgetUsd: 3.5, monthLeftUsd: 10, fitsTasks: null, warnings: [] };
  api.on("POST /v2/orgs/acme/evals/ev1/resume", (r) => ((r.json as { dryRun?: boolean }).dryRun
    ? { json: { ...EVAL, status: "paused", estimate, resume: { minBudgetUsd: 3 } } }
    : { status: 202, json: { ...EVAL, status: "queued", resumes: 1 } }));
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "resume", "ev1", "--budget", "3.5", "--dry-run", "--wait"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(api.requests.map((x) => x.json), [{ budget: 3.5, dryRun: true }]);
  assert.match(r.out, /^Dry run: resume of eval ev1/);
  assert.match(r.out, /of which 21 were kept before the eval paused/);
  assert.match(r.out, /likely finishes with a budget of \$3\.00 or more/);
  assert.match(r.out, /Nothing was started\./);
  const j = await runCli(["eval", "resume", "ev1", "--dry-run", "--json"], { api, configDir: dir });
  assert.equal(JSON.parse(j.out).resume.minBudgetUsd, 3);
  const n = api.requests.length;
  for (const o of [["--version", "v3"], ["--against", "v2"], ["--limit", "2"], ["--runs", "3"], ["--harness", "codex"], ["--model", "m"], ["--fresh"], ["--skill-start", "natural"]]) {
    const x = await runCli(["eval", "resume", "ev1", ...o], { api, configDir: dir });
    assert.equal(x.code, 3, o[0]);
    assert.ok(x.err.includes(`${o[0]} does not go with eval resume`), x.err);
  }
  assert.equal(api.requests.length, n);
}));

test("eval resume: 402 and 403 from the API are exit 3 with its message", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/evals/ev1/resume", apiError(402, "budget_exceeded", "The eval ($5) would take acme over its monthly budget"));
  const r = await runCli(["eval", "resume", "ev1"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /monthly budget/);
}));

const PACK = {
  id: "pk1", number: 1, project: "shop", skill: "db-migrations", source: "generated", status: "ready", current: true, commit: "abcdef1234", sha256: "c".repeat(64),
  taskCount: 2, tasks: [{ id: "t1", title: "Add a column", difficulty: "easy" }, { id: "t2", title: "Rename a table" }], meta: {}, progress: {},
  budgetUsd: 5, usage: { totalUsd: 1.2 }, evalId: null, webUrl: "https://orcanaut.com/acme/skills/db-migrations", createdAt: "2026-12-15T09:00:00Z", finishedAt: "2026-12-15T09:20:00Z",
};

const GENERATE = "POST /v2/orgs/acme/skills/db-migrations/task-sets";
const ESTIMATE = { tasks: 5, boundaryTasks: 2, complexity: "simple", lowUsd: 1.45, highUsd: 10.55, basis: "default", budgetUsd: 10.55, maxBudgetUsd: 30 };

test("tasks generate: not in the help; the estimate comes first and its limit goes along; the steps, a skipped one too, and the rules without a task are shown", () => withApi(async (api) => {
  const made = { ...PACK, id: "pk2", number: 2, meta: { ruleLinks: { rules: 2, covered: ["R1"], without: [{ id: "R2", text: "Name the index", why: "No table has one" }] } } };
  api.on(GENERATE, (r) => (r.json as { dryRun?: boolean }).dryRun ? { status: 202, json: { dryRun: true, estimate: ESTIMATE } }
    : { status: 202, json: { ...PACK, id: "pk2", number: 2, status: "queued", current: false, commit: null, sha256: null, taskCount: null } })
    .on("GET /v2/orgs/acme/task-sets/pk2/events", (_r, res) => {
      const steps = (write: object, checks: string) => JSON.stringify({ phase: "taskSet", step: "writing", message: "Write Task", steps: [
        { id: "exploreRepository", status: "skipped" }, { id: "planTasks", status: "done" }, { id: "writeTask", ...write }, { id: "writeRuleChecks", status: checks }] });
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`id: 1\nevent: progress\ndata: ${steps({ status: "running", done: 1, of: 7 }, "waiting")}\n\n`);
      res.write(`id: 2\nevent: progress\ndata: ${steps({ status: "done" }, "done")}\n\n`);
      res.end(`id: 3\nevent: done\ndata: ${JSON.stringify(made)}\n\n`);
    })
    .on("GET /v2/orgs/acme/task-sets/pk2", { json: made });
  const dir = signedIn().with(api.url);
  assert.doesNotMatch((await runCli(["tasks", "--help"], { api, configDir: dir })).out, /generate/);

  const args = ["tasks", "generate", "db-migrations", "--count", "5", "--complexity", "simple"];
  const dry = await runCli([...args, "--dry-run"], { api, configDir: dir });
  assert.equal(dry.code, 0, dry.err);
  assert.equal(dry.out.trim(), "Estimate: $1.45 to $10.55, at most $10.55 (5 tasks and 2 boundary tasks, simple)");
  assert.deepEqual(api.find(GENERATE).map((r) => r.json), [{ count: 5, complexity: "simple", dryRun: true }]);

  const start = await runCli(args, { api, configDir: dir });
  assert.equal(start.code, 0, start.err);
  assert.match(start.err, /Estimate: \$1\.45 to \$10\.55/);
  assert.match(start.out, /Task set 2 of db-migrations on project shop is queued\./);
  assert.deepEqual(api.find(GENERATE).at(-1)!.json, { count: 5, complexity: "simple", budget: 10.55 });

  const wait = await runCli([...args, "--wait"], { api, configDir: dir });
  assert.equal(wait.code, 0, wait.err);
  assert.match(wait.err, /\[1\/4\] Explore Repository  skipped\n\[2\/4\] Plan Tasks  done\n\[3\/4\] Write Task  1\/7\n\[3\/4\] Write Task  done\n\[4\/4\] Write Rule Checks  done/);
  assert.match(wait.out, /Task set 2 of db-migrations is ready: 2 tasks, \$1\.20 spent\n1 rule without a task:\n  R2  Name the index\n      No table has one/);
}));

test("tasks generate: a bad option asks nothing; too few credits or generation switched off starts nothing, with the API's words", () => withApi(async (api) => {
  const dir = signedIn().with(api.url);
  for (const [option, value, why] of [["--count", "0", /1 to 50/], ["--count", "51", /1 to 50/], ["--complexity", "hard", /simple, medium, complex/], ["--budget", "0", /above 0/], ["--timeout", "soon", /timeout/]] as const) {
    const r = await runCli(["tasks", "generate", "db-migrations", option, value], { api, configDir: dir });
    assert.equal(r.code, 3);
    assert.match(r.err, why);
  }
  assert.equal(api.find(GENERATE).length, 0);
  for (const [status, code, message] of [[402, "estimate_exceeds_credits", "These tasks are estimated at $4.45 to $30.00, but $10.00 of credits are left. At most 4 tasks fit."],
    [409, "tasks_required", "Orcanaut does not make tasks. Write them with `orcanaut tasks instructions db-migrations --kind skill`"]] as const) {
    const before = api.find(GENERATE).length;
    api.on(GENERATE, () => apiError(status, code, message));
    const r = await runCli(["tasks", "generate", "db-migrations"], { api, configDir: dir });
    assert.notEqual(r.code, 0);
    assert.ok(r.err.includes(message), r.err);
    assert.equal(api.find(GENERATE).length, before + 1); // the estimate only
  }
}));

test("tasks generate of a plugin: a set per skill, or one part; --json is the API's answer", () => withApi(async (api) => {
  const part = { ...PACK, id: "pa", number: 2, part: "beta", skill: "kit", status: "queued", taskCount: null };
  api.on("POST /v2/orgs/acme/skills/kit/task-sets", (r) => (r.json as { dryRun?: boolean }).dryRun
    ? { status: 202, json: { dryRun: true, estimate: { ...ESTIMATE, boundaryTasks: 0, parts: ["alpha", "beta"] } } }
    : { status: 202, json: { kind: "plugin", taskSets: [part], unchanged: [] } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["tasks", "generate", "kit", "--part", "beta"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /at most \$10\.55 \(5 tasks per skill, simple, for alpha, beta\)/);
  assert.match(r.out, /Task set 2 of part beta of kit on project shop is queued\./);
  assert.deepEqual(api.find("POST /v2/orgs/acme/skills/kit/task-sets").at(-1)!.json, { part: "beta", budget: 10.55 });
  assert.equal(JSON.parse((await runCli(["tasks", "generate", "kit", "--json"], { api, configDir: dir })).out).taskSets[0].id, "pa");
}));

test("eval --runs: sent to the API; fewer than 3 only with --limit, else exit 3 before any request", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", (r) => ({ status: 202, json: { ...EVAL, echo: r.json } }));
  const dir = signedIn().with(api.url);
  const bad = await runCli(["eval", "db-migrations", "--runs", "1"], { api, configDir: dir });
  assert.equal(bad.code, 3);
  assert.match(bad.err, /--limit/);
  assert.equal(api.find("POST /v2/orgs/acme/skills/db-migrations/evals").length, 0);
  const ok = await runCli(["eval", "db-migrations", "--runs", "1", "--limit", "2"], { api, configDir: dir });
  assert.equal(ok.code, 0, ok.err);
  assert.deepEqual(api.find("POST /v2/orgs/acme/skills/db-migrations/evals")[0]!.json, { limit: 2, runs: 1 });
  assert.equal((await runCli(["eval", "db-migrations", "--runs", "5"], { api, configDir: dir })).code, 0);
}));

test("tasks show and list: the current pack's tasks and commit, the one being made; a skill without a pack", () => withApi(async (api) => {
  let cur: unknown = PACK;
  api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", () => ({ json: { project: "shop", current: cur, inProgress: { ...PACK, id: "pk2", number: 2, status: "generating", current: false, progress: { phase: "taskSet", message: "writing tasks" } } } }))
    .on("GET /v2/orgs/acme/skills/db-migrations/task-sets", { json: { items: [{ ...PACK, id: "pk2", number: 2, status: "generating", current: false, taskCount: null, commit: null, sha256: null }, PACK], nextCursor: null } });
  const dir = signedIn().with(api.url);
  const show = await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir: dir });
  assert.equal(show.code, 0, show.err);
  assert.match(show.out, /Task set 1 of db-migrations on project shop: 2 tasks, generated by Orcanaut on commit abcdef1, .*, verified/);
  assert.match(show.out, /t1\s+Add a column\s+easy/);
  assert.match(show.out, /Task set 2 is generating: writing tasks/);
  const list = await runCli(["tasks", "list", "--skill", "db-migrations"], { api, configDir: dir });
  assert.match(list.out, /1 \(current\)\s+shop\s+generated\s+ready\s+verified\s+2\s+abcdef1/);
  assert.match(list.out, /2\s+shop\s+generated\s+generating/);
  cur = null;
  const none = await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir: dir });
  assert.match(none.out, /has no tasks on project shop yet/);
  assert.equal((await runCli(["tasks", "show"], { api, configDir: dir })).code, 3);
}));

test("tasks show: a calibrated pack prints how it was calibrated and each task's solves without the skill", () => withApi(async (api) => {
  const cal = { ...PACK, tasks: [{ id: "t1", title: "Add a column", difficulty: "hard", baseCommit: "abcdef1", solveRate: 0.6667, solved: { passed: 2, runs: 3 } }, { id: "t2", title: "Drop an index", baseCommit: "abcdef1" }],
    meta: { calibration: { runs: 3, band: { min: 0.2, max: 0.8 }, model: "claude-sonnet-5-5", rounds: 1, costUsd: 1.2, note: "round 1: 6 of 7 replacements",
      dropped: [{ id: "x", fit: "too-easy", passed: 3, runs: 3 }, { id: "y", fit: "too-easy", passed: 3, runs: 3 }, { id: "z", fit: "too-hard", passed: 0, runs: 3 }] } } };
  api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", { json: { project: "shop", current: cal, inProgress: null } });
  const dir = signedIn().with(api.url);
  const show = await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir: dir });
  assert.equal(show.code, 0, show.err);
  assert.match(show.out, /Calibrated: the agent without the skill \(claude-sonnet-5-5\) ran each task up to 3x; dropped tasks that passed without the skill in more than 80% of runs, kept the others; dropped 3 \(2 too easy, 1 too hard\), 1 round of replacements, \$1\.20\./);
  assert.match(show.out, /^Note: round 1: 6 of 7 replacements$/m);
  assert.match(show.out, /WITHOUT SKILL/);
  assert.match(show.out, /t1\s+Add a column\s+hard\s+67% \(2\/3\)/);
  assert.match(show.out, /t2\s+Drop an index\s+-\s+-/);
}));

test("tasks show: a generated pack says its instructions were checked against the skill's rules, and what the check sent back", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", { json: { project: "shop", current: { ...PACK, meta: { checkRulesLeakage: { status: "passed", tasks: 2, rewritten: 3, rejected: 1, judge: true } } }, inProgress: null } });
  const dir = signedIn().with(api.url);
  const show = await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir: dir });
  assert.equal(show.code, 0, show.err);
  assert.match(show.out, /^Rules hidden from the tasks: every instruction checked against the skill's rules \(names, formats, rule phrases, LLM judge\); only the rule checks look at them\. 3 drafts rewritten and 1 task removed for revealing a rule\.$/m);
  // a pack made before the check says nothing about it
  api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", { json: { project: "shop", current: PACK, inProgress: null } });
  assert.doesNotMatch((await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir: dir })).out, /Rules hidden/);
}));

test("tasks show: a pack written with retired instructions gives the command that writes it again; a current one does not", () => withApi(async (api) => {
  const gen = (status: string) => ({ instructions: "2", status, message: `made with generation instructions v2${status === "retired" ? ", retired on 2026-12-23" : ""}` });
  api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", { json: { project: "shop", current: { ...PACK, meta: { generatorCheck: gen("retired") } }, inProgress: null } });
  api.on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "plugin", project: "shop", latestVersion: null } });
  const dir = signedIn().with(api.url);
  const show = await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir: dir });
  assert.equal(show.code, 0, show.err);
  assert.match(show.out, /^Generated on the developer's machine, made with generation instructions v2, retired on 2026-12-23 \(retired\)$/m);
  assert.match(show.out, /^Write it again with the current instructions: give your coding agent the output of orcanaut tasks instructions db-migrations --kind plugin, then orcanaut tasks push \(no credits\)\.$/m);
  api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", { json: { project: "shop", current: { ...PACK, meta: { generatorCheck: gen("current") } }, inProgress: null } });
  assert.doesNotMatch((await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir: dir })).out, /Write it again/);
}));

test("tasks show: one task is singular; a long title is cut in the table and whole in --json", () => withApi(async (api) => {
  const title = "Make resetOptionValues() clear every option value with source 'default' and keep the ones set on the command line";
  const one = { ...PACK, taskCount: 1, tasks: [{ id: "t1", title, difficulty: "easy", baseCommit: "abcdef1" }] };
  api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", { json: { project: "shop", current: one, inProgress: null } });
  const dir = signedIn().with(api.url);
  const show = await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir: dir });
  assert.match(show.out, /: 1 task, generated/);
  assert.ok(show.out.split("\n").find((l) => l.startsWith("t1"))!.length <= 90, show.out);
  assert.match(show.out, /t1\s+Make resetOptionValues\(\) clear every option value with sour…\s+easy/);
  const j = await runCli(["tasks", "show", "--skill", "db-migrations", "--json"], { api, configDir: dir });
  assert.equal(JSON.parse(j.out).current.tasks[0].title, title);
}));

test("status: a finished eval shows no stale progress message", () => withApi(async (api) => {
  const done = { ...EVAL, status: "done", progress: { phase: "report", tasksDone: 2, tasksTotal: 2, spentUsd: 0.23, message: "Storing the report" }, verdict: { verdict: "pass", reasons: [], exitCode: 0 }, summary: { rulesFollowed: { previous: 0.8, new: 0.9, checked: 2, total: 2 }, conclusion: { kind: "not-worse", word: "Not worse", tone: "none", headline: "v2 is not worse" } } };
  api.on("GET /v2/orgs/acme/evals/ev1", { json: done })
    .on("GET /v2/orgs/acme/skills/db-migrations/evals", { json: { items: [done], nextCursor: null } });
  const dir = signedIn().with(api.url);
  const one = await runCli(["status", "--eval", "ev1"], { api, configDir: dir });
  assert.match(one.out, /^Status: done$/m);
  assert.doesNotMatch(one.out, /Storing the report/);
  const list = await runCli(["status", "db-migrations"], { api, configDir: dir });
  assert.doesNotMatch(list.out, /Storing the report/);
  assert.doesNotMatch(list.out, /%|MEASURED|Not worse/);
  assert.match(list.out, /done\s+PASS\s+\d{4}-/);
}));

test("status: table of a skill's evals; --json", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/skills/db-migrations/evals", (r) => {
    assert.equal(r.query.get("limit"), "10");
    return { json: { items: [{ ...EVAL, status: "running", progress: { phase: "execute", tasksDone: 2, tasksTotal: 5, spentUsd: 1 } }], nextCursor: null } };
  });
  const dir = signedIn().with(api.url);
  const r = await runCli(["status", "db-migrations"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /EVAL\s+SKILL\s+VERSIONS/);
  assert.match(r.out, /ev1\s+db-migrations\s+v2 → v3\s+shop\s+running\s+execute, 2 of 5 runs, \$1\.00 spent/);
  const j = await runCli(["status", "db-migrations", "--json"], { api, configDir: dir });
  assert.equal(JSON.parse(j.out)[0].id, "ev1");
}));

test("status: an eval's phases as [i/4] lines with --eval; the running phase in the table; nothing for an eval without phases", () => withApi(async (api) => {
  const phases = PH({ status: "running", done: 31, total: 48, arms: [{ arm: "candidate", done: 16, total: 24 }, { arm: "baseline", done: 15, total: 24 }] }, { status: "running", done: 31, total: 48, passed: 20 });
  let withPhases = true;
  api.on("GET /v2/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, status: "running", phases: withPhases ? phases : null } }))
    .on("GET /v2/orgs/acme/skills/db-migrations/evals", { json: { items: [{ ...EVAL, status: "running", phases }], nextCursor: null } });
  const dir = signedIn().with(api.url);
  const one = await runCli(["status", "--eval", "ev1"], { api, configDir: dir });
  assert.equal(one.code, 0, one.err);
  assert.match(one.out, /^\[1\/4\] Prepare  reused task set 5 · cached \(done, 2m 05s\)$/m);
  assert.match(one.out, /^\[2\/4\] Execute  31\/48 \(v2 15\/24, v3 16\/24\)$/m);
  assert.match(one.out, /^\[4\/4\] Verdict  \(waiting\)$/m);
  const list = await runCli(["status", "db-migrations"], { api, configDir: dir });
  assert.match(list.out, /running\s+2\/4 Execute 31\/48/);
  withPhases = false;
  const old = await runCli(["status", "--eval", "ev1"], { api, configDir: dir });
  assert.doesNotMatch(old.out, /\[1\/4\]/);
}));

test("report: latest finished eval of a version; text and --json", () => withApi(async (api) => {
  const report = {
    schema: "orcanaut.report/v1", id: "r1", versions: { compared: "db-migrations v2 (previous) → v3 (new)", baseline: { label: "v2" }, candidate: { label: "v3" } },
    verdict: { decision: { verdict: "pass", reasons: ["no regression"] } },
    environment: { hash: "env123", sandbox: { cpus: 2, memoryMb: 4096 } },
  };
  api.on("GET /v2/orgs/acme/skills/db-migrations/evals", (r) => {
    assert.equal(r.query.get("version"), "3");
    assert.equal(r.query.get("status"), "done");
    return { json: { items: [{ ...EVAL, status: "done" }], nextCursor: null } };
  })
    .on("GET /v2/orgs/acme/evals/ev1/report", { json: report });
  const dir = signedIn().with(api.url);
  const r = await runCli(["report", "db-migrations", "v3"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^Compared: v2 → v3$/m);
  assert.match(r.out, /Verdict: PASS/);
  // an eval without sandbox (older API): the report's environment.sandbox
  assert.match(r.out, /^Sandbox: 2 vCPU · 4 GB$/m);
  const j = await runCli(["report", "db-migrations", "3", "--json"], { api, configDir: dir });
  assert.deepEqual(JSON.parse(j.out), report);

  api.on("GET /v2/orgs/acme/skills/db-migrations/evals", { json: { items: [], nextCursor: null } });
  const none = await runCli(["report", "db-migrations"], { api, configDir: dir });
  assert.equal(none.code, 3);
  assert.match(none.err, /No finished eval of db-migrations/);
}));

test("unknown command and --help", () => withApi(async (api) => {
  assert.equal((await runCli(["run"], { api })).code, 3);
  const h = await runCli(["--help"], { api });
  assert.equal(h.code, 0);
  for (const c of ["login", "logout", "whoami", "org", "project", "push", "skill", "tasks", "eval", "status", "report"]) assert.match(h.out, new RegExp(`\\b${c}\\b`));
  assert.match(h.out, /cloud\.orcanaut\.com\/<org>\/settings/);
  assert.match(h.out, /Docs: https:\/\/docs\.orcanaut\.com/);
}));

test("the old names say the new ones and run nothing: orcanaut pack …", () => withApi(async (api) => {
  const opts = { api, configDir: signedIn().with(api.url) };
  for (const [args, use] of [
    [["pack"], "<command>"], [["pack", "--help"], "<command>"], [["pack", "nope"], "<command>"], [["pack", "list", "--skill", "x", "--json"], "list"],
    [["pack", "push", ".orcanaut/tasks/skill/x", "--wait"], "push"], [["pack", "show", "--help"], "show"], [["--org", "acme", "pack", "resume", "p1", "--budget", "2"], "resume"],
  ] as const) {
    const r = await runCli([...args], opts);
    assert.equal(r.code, 3, args.join(" "));
    assert.equal(r.err.trim(), `error: Use: orcanaut tasks ${use}`, args.join(" "));
    assert.equal(r.out, "");
  }
  assert.equal(api.requests.length, 0);
  // no help shows them
  assert.doesNotMatch((await runCli(["--help"], opts)).out, /^ +pack\b/m);
}));

test("organization administration is not in the CLI: members, GitHub connection, new projects", () => withApi(async (api) => {
  const dir = signedIn().with(api.url);
  for (const args of [["member", "list"], ["member", "add", "bo"], ["connect", "github"], ["project", "add"], ["project", "repo", "set", "a/b"], ["token", "create"], ["billing"]]) {
    const r = await runCli(args, { api, configDir: dir });
    assert.equal(r.code, 3, args.join(" "));
  }
  assert.equal(api.requests.length, 0);
}));

test("login: stores defaultOrg from the API when no org is set, even with several orgs", () => withApi(async (api) => {
  const orgs = [{ name: "acme", displayName: "Acme", role: "member" }, { name: "ana", displayName: "ana", role: "admin" }];
  api.on("POST /v2/auth/device", { json: { deviceCode: "d", userCode: "U", verificationUri: "https://github.com/login/device", interval: 1, expiresIn: 60 } })
    .on("POST /v2/auth/device/token", { json: { token: "orc_u_new", user: ME.user, defaultOrg: "ana" } })
    .on("GET /v2/me", { json: { user: ME.user, orgs, defaultOrg: "ana" } });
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
  api.on("POST /v2/auth/device", { json: { deviceCode: "d", userCode: "U", verificationUri: "https://github.com/login/device", interval: 1, expiresIn: 60 } })
    .on("POST /v2/auth/device/token", { json: { token: "orc_u_new", user: ME.user, defaultOrg: "ana" } })
    .on("GET /v2/me", { json: { user: ME.user, orgs: [{ name: "ana", displayName: "ana", role: "admin" }] } });
  const dir = tempDir();
  const r = await runCli(["login"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.equal(new Store(dir).settings().org, "ana");
  assert.doesNotMatch(r.out, /org use/);
}));

test("without a chosen org, whoami and commands use defaultOrg", () => withApi(async (api) => {
  const orgs = [{ name: "acme", displayName: "Acme", role: "member" }, { name: "ana", displayName: "ana", role: "admin" }];
  api.on("GET /v2/me", { json: { user: ME.user, orgs, defaultOrg: "ana" } })
    .on("GET /v2/orgs/ana/projects", { json: { items: [], nextCursor: null } });
  const dir = signedIn(null).with(api.url);
  const w = await runCli(["whoami"], { api, configDir: dir });
  assert.equal(w.code, 0, w.err);
  assert.match(w.out, /Organization: ana \(default\)/);
  const j = await runCli(["whoami", "--json"], { api, configDir: dir });
  assert.equal(JSON.parse(j.out).org, "ana");
  assert.equal(JSON.parse(j.out).defaultOrg, "ana");
  const p = await runCli(["project", "list"], { api, configDir: dir });
  assert.equal(p.code, 0, p.err);
  assert.equal(api.find("GET /v2/orgs/ana/projects").length, 1);
}));

test("report text: a report without gate rules says NO GATE", async () => {
  const { reportText } = await import("./format.js");
  const lines = reportText({ verdict: { decision: NO_GATE } });
  assert.equal(lines[0], "Verdict: NO GATE");
  assert.match(lines[1]!, /no gate rules/);
});

test("verdict exit codes: the verdict word decides (inconclusive is 2 even when the gate's exitCode is 1)", async () => {
  const { verdictExit } = await import("./commands/evals.js");
  // the verdicts the worker stores (cloud-eval.ts: the engine gate's exit code, onInconclusive: fail)
  assert.equal(verdictExit({ verdict: "pass", reasons: [], exitCode: 0 }), 0);
  assert.equal(verdictExit({ verdict: "fail", reasons: [], exitCode: 1 }), 1);
  assert.equal(verdictExit({ verdict: "inconclusive", reasons: [], exitCode: 1 }), 2);
  assert.equal(verdictExit({ verdict: "inconclusive", reasons: [], exitCode: 0 }), 2);
  assert.equal(verdictExit({ verdict: "no_gate", reasons: [], exitCode: 0 }), 0);
  assert.equal(verdictExit({ verdict: "error", reasons: [], exitCode: 4 }), 4);
  assert.equal(verdictExit(null), 4);
});

test("terminalSafe strips CSI, OSC and C0/C1 controls but keeps newline and tab", async () => {
  const { terminalSafe } = await import("./format.js");
  assert.equal(terminalSafe("a\x1b[31mb\x1b[0m"), "ab");
  assert.equal(terminalSafe("x\x1b]52;c;aGk=\x07y\x1b]8;;http://e\x1b\\z"), "xyz");
  assert.equal(terminalSafe("line1\r\nline2\rover\x00\x7f\x85"), "line1\nline2over");
  assert.equal(terminalSafe("tab\there\nnext"), "tab\there\nnext");
  assert.equal(terminalSafe("ünïcödé — ok"), "ünïcödé — ok");
});

test("eval --skill-start sends the mode; the dry run says how the runs reach the skill; a wrong value is a config error", () => withApi(async (api) => {
  const bodies: Record<string, unknown>[] = [];
  const estimate = { usd: 3.6, perRunUsd: 0.15, basis: "project", tasks: 8, runs: 3, totalRuns: 48, tasksUsd: 0, budgetUsd: 5, monthLeftUsd: 40, fitsTasks: 8, warnings: [] };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", (r) => {
    const body = r.json as Record<string, unknown>;
    bodies.push(body);
    const skillStart = body.skillStart === "natural" ? { mode: "natural", reason: "Chosen at the start of this eval." } : { mode: "explicit" };
    return { status: 202, json: { ...EVAL, id: "", estimateUsd: 3.6, budgetUsd: 5, estimate, skillStart } };
  });
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--dry-run"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^Skill start: every run of a version with the skill is told to use it\. This eval does not measure whether the agent would find the skill by itself\.$/m);
  const n = await runCli(["eval", "db-migrations", "--dry-run", "--skill-start", "natural"], { api, configDir: dir });
  assert.match(n.out, /^Skill start: the agent chooses the skills itself\. Chosen at the start of this eval\.$/m);
  assert.deepEqual(bodies, [{ dryRun: true }, { dryRun: true, skillStart: "natural" }]);
  const bad = await runCli(["eval", "db-migrations", "--skill-start", "forced"], { api, configDir: dir });
  assert.equal(bad.code, 3);
  assert.match(bad.err, /--skill-start: explicit .* or natural/);
}));

test("eval rejects empty CI arguments before org discovery or a POST", () => withApi(async (api) => {
  api.on("GET /v2/me", { json: ME })
    .on("POST /v2/orgs/acme/skills/db-migrations/evals", { json: EVAL })
    .on("POST /v2/orgs/acme/evals/ev1/resume", { json: EVAL });
  const configDir = signedIn(null).with(api.url);
  for (const cmd of [["eval", "db-migrations"], ["eval", "resume", "ev1"]]) {
    const flags = ["--version", "--against", "--limit", "--runs", "--model", "--harness", "--skill-start", "--budget", "--timeout", "--org"];
    for (const args of [...flags.flatMap((f) => [[...cmd, f, ""], [...cmd, f + "="], [...cmd, f, "  "]]),
      ["--org", "", ...cmd], ["eval", ""], ["eval", "resume", ""], ["eval", "db-migrations", ""]]) {
      const r = await runCli(args, { api, configDir });
      assert.equal(r.code, 3, JSON.stringify(args));
      assert.equal(api.requests.length, 0, JSON.stringify(args));
    }
    const ok = await runCli(cmd, { api, configDir });
    assert.equal(ok.code, 0, ok.err);
    assert.deepEqual(api.requests.at(-1)?.json, {});
    api.requests.length = 0;
  }
}));

test("plugin show and list identify each part, including a failure and pending verification", () => withApi(async (api) => {
  const items = ["alpha", "beta"].map((part, i) => ({ ...PACK, part, number: i + 2 }));
  const parts = [
    { part: "alpha", current: items[0], inProgress: { ...PACK, source: "pushed", status: "queued", number: 4 } },
    { part: "beta", current: items[1] },
    { part: "boundary", current: null, failed: { ...PACK, source: "pushed", status: "failed", error: "bad boundary" } },
  ];
  const json = { project: "shop", current: items[1], parts };
  api.on("GET /v2/orgs/acme/skills/kit/tasks", { json }).on("GET /v2/orgs/acme/skills/kit/task-sets", { json: { items } });
  const opts = { api, configDir: signedIn().with(api.url) };
  const show = ["tasks", "show", "--skill", "kit"];
  assert.match((await runCli(show, opts)).out, /Part alpha.*Task set 2.*unverified.*Part beta.*Task set 3.*Part boundary.*verification failed.*bad boundary/s);
  assert.deepEqual(JSON.parse((await runCli([...show, "--json"], opts)).out), json);
  assert.match((await runCli(["tasks", "list", "--skill", "kit"], opts)).out, /PART.*current.*alpha.*current.*beta/s);
}));

test("project budget rejects amounts below the API minimum before PATCH and accepts null", () => withApi(async (api) => {
  const path = "PATCH /v2/orgs/acme/projects/shop";
  api.on(path, { json: { name: "shop" } });
  const opts = { api, configDir: signedIn().with(api.url) };
  for (const [value, code] of [["1e999", 3], ["-1e999", 3], ["0", 3], ["0.00009", 3], ["0.0001", 0], ["null", 0]] as const) {
    const r = await runCli(["project", "settings", "set", "evalBudget", value, "--project", "shop"], opts);
    assert.equal(r.code, code, r.err);
  }
  assert.deepEqual(api.find(path).map(r => r.json), [{ evalBudget: 0.0001 }, { evalBudget: null }]);
}));

test("project check caps its last sleep and does not poll after timeout", () => withApi(async (api) => {
  let time = 0;
  api.on("POST /v2/orgs/acme/projects/shop/checks", { json: { id: "c", status: "queued" } });
  const r = await runCli(["project", "check", "--project", "shop", "--wait", "--timeout", "0.001"], {
    api, configDir: signedIn().with(api.url), deps: { now: () => time, sleep: async ms => { time += ms; } },
  });
  assert.equal(r.code, 4, r.err);
  assert.equal(time, 60);
  assert.equal(api.find("GET /v2/orgs/acme/projects/shop/checks/c").length, 0);
}));

test("eval resume minimum is inclusive, omission uses the project, conflicts stay visible", () => withApi(async (api) => {
  const path = "POST /v2/orgs/acme/evals/ev1/resume";
  api.on(path, { json: EVAL });
  const opts = { api, configDir: signedIn().with(api.url) };
  const args = ["eval", "resume", "ev1", "--json"];
  for (const budget of ["0", "0.00009", "null"]) {
    assert.equal((await runCli([...args, "--budget", budget], opts)).code, 3);
  }
  assert.equal((await runCli([...args, "--budget", "0.0001"], opts)).code, 0);
  assert.equal((await runCli(args, opts)).code, 0);
  assert.deepEqual(api.find(path).map(r => r.json), [{ budget: 0.0001 }, {}]);
  api.on(path, apiError(409, "conflict", "preview deleted"));
  const conflict = await runCli(args, opts);
  assert.equal(conflict.code, 3);
  assert.match(conflict.err, /preview deleted/);
}));

test("tasks list follows the cursor to a current pack on the next page", () => withApi(async (api) => {
  const path = "GET /v2/orgs/acme/skills/kit/task-sets";
  api.on(path, r => ({ json: r.query.get("cursor") === "older"
    ? { items: [PACK], nextCursor: null }
    : { items: [{ ...PACK, number: 2, current: false }], nextCursor: "older" } }));
  const opts = { api, configDir: signedIn().with(api.url) };
  const args = ["tasks", "list", "--skill", "kit"];
  assert.match((await runCli(args, opts)).out, /1 \(current\)/);
  assert.deepEqual(JSON.parse((await runCli([...args, "--json"], opts)).out).map((p: {number: number}) => p.number), [2, 1]);
  assert.equal(api.find(path).length, 4);
}));

test("status separates completed, valid and passed runs and excludes pauses from Prepare", () => withApi(async (api) => {
  const prepare = { id: "prepare", status: "done", resumed: 1, startedAt: "2026-01-01T00:00:00Z", finishedAt: "2026-01-01T01:00:20Z" };
  const verify = { id: "verify", status: "done", done: 2, total: 2, passed: 1 };
  let phases: object[] = [{ ...prepare, pausedMs: 3600000 }, { ...verify, infraErrors: 1 }];
  api.on("GET /v2/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, status: "paused", phases } }));
  const read = async () => (await runCli(["status", "--eval", "ev1"], { api, configDir: signedIn().with(api.url) })).out;
  const current = await read();
  assert.match(current, /2\/2 completed, 1 infra error, 1 valid, 1 passed/);
  assert.match(current, /Prepare.*resumed, 20s/);
  assert.doesNotMatch(current, /eval resume/);
  phases = [prepare, verify];
  const old = await read();
  assert.match(old, /60m 20s including pauses/);
  assert.match(old, /2\/2 completed, 1 passed/);
  assert.doesNotMatch(old, /verified|valid/);
}));

test("status points at the paused dependency first", () => withApi(async (api) => {
  let blockedByTaskSet: object = { taskSetId: "p1", evalId: "ev2" };
  api.on("GET /v2/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, status: "paused", blockedByTaskSet, pauseReason: "budget" } }));
  const read = async () => (await runCli(["status", "--eval", "ev1"], { api, configDir: signedIn().with(api.url) })).out;
  const owner = await read();
  assert.match(owner, /orcanaut eval resume ev2/);
  assert.ok(owner.includes("https://orcanaut.com/acme/evals/ev2"));
  assert.doesNotMatch(owner, /budget ran out|eval resume ev1/);
  blockedByTaskSet = { taskSetId: "p1" };
  const standalone = await read();
  assert.match(standalone, /orcanaut tasks resume p1/);
  assert.ok(standalone.includes("https://orcanaut.com/acme/skills/db-migrations/tasks"));
}));

test("cancel a paused eval or separate pack and resume a pack with an explicit budget", () => withApi(async (api) => {
  const configDir = signedIn().with(api.url);
  for (const [command, path] of [["eval", "evals"], ["tasks", "task-sets"]] as const) {
    api.on(`POST /v2/orgs/acme/${path}/one/cancel`, { json: { id: "one", status: "cancelled" } });
    const result = await runCli([command, "cancel", "one"], { api, configDir });
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /cancelled.*spent/i);
    assert.doesNotMatch(result.out, /Partial report/);
  }
  api.on("POST /v2/orgs/acme/evals/one/cancel", { json: { id: "one", status: "cancelled", partialReport: true } });
  assert.match((await runCli(["eval", "cancel", "one"], { api, configDir })).out, /Partial report: orcanaut report --eval one/);
  api.on("POST /v2/orgs/acme/task-sets/one/resume", { json: { id: "one", status: "queued" } });
  const result = await runCli(["tasks", "resume", "one", "--budget", "3"], { api, configDir });
  assert.equal(result.code, 0, result.err);
  assert.deepEqual(api.requests.at(-1)?.json, { budget: 3 });
}));

test("tasks resume of tasks Orcanaut writes: the rest is estimated first when asked; a paused set says why", () => withApi(async (api) => {
  const configDir = signedIn().with(api.url), path = "POST /v2/orgs/acme/task-sets/pk2/resume";
  api.on(path, (r) => (r.json as { dryRun?: boolean }).dryRun ? { json: { dryRun: true, estimate: { tasks: 12, finished: 10, lowUsd: 1.2, highUsd: 6, basis: "default", budgetUsd: 6, maxBudgetUsd: 30 } } } : { status: 202, json: { ...PACK, id: "pk2", status: "queued" } });
  const dry = await runCli(["tasks", "resume", "pk2", "--dry-run"], { api, configDir });
  assert.equal(dry.out.trim(), "Estimate of the rest: $1.20 to $6.00, at most $6.00 (10 of 22 tasks finished)", dry.err);
  assert.deepEqual(api.find(path).map((r) => r.json), [{ dryRun: true }]);
  assert.doesNotMatch((await runCli(["tasks", "resume", "--help"], { api, configDir })).out, /dry-run/);
  for (const [more, why] of [[{ pauseReason: "budget" }, /Task set 2 paused: the limit is used up\. Continue: orcanaut tasks resume pk2 \[--budget <usd>\]/],
    [{ pauseReason: "failed", error: "Stopped after 10 of 22: the model did not answer." }, /Task set 2 paused: Stopped after 10 of 22: the model did not answer\. Continue:/]] as const) {
    api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", { json: { project: "shop", current: null, inProgress: { ...PACK, id: "pk2", number: 2, status: "paused", current: false, ...more }, failed: null } });
    assert.match((await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir })).out, why);
  }
}));

test("a direct resume conflict names the exact tasks command", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/evals/ev1/resume", apiError(409, "tasks_paused", "Paused pack.", { taskSetId: "p1" }));
  const r = await runCli(["eval", "resume", "ev1"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.match(r.err, /orcanaut tasks resume p1/);
}));

test("cancel never treats --dry-run as permission to stop an eval", () => withApi(async (api) => {
  const r = await runCli(["eval", "cancel", "ev1", "--dry-run"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 3);
  assert.equal(api.requests.length, 0);
}));

test("a queued retry does not repeat paused progress or its old conclusion", () => withApi(async (api) => {
  const e = { ...EVAL, resumes: 1, progress: { message: "Old pause" }, phases: [{ id: "prepare", status: "paused" }], summary: { conclusion: { word: "Old result" } } };
  api.on("GET /v2/orgs/acme/evals/ev1", { json: e });
  api.on("GET /v2/orgs/acme/evals", { json: { items: [e] } });
  for (const args of [["status"], ["status", "--eval", "ev1"]]) {
    const r = await runCli(args, { api, configDir: signedIn().with(api.url) });
    assert.equal(r.code, 0, r.err);
    assert.doesNotMatch(r.out, /Old pause|Old result|paused/);
  }
}));

test("tasks show directs a paused pack to its owner or its standalone actions", () => withApi(async (api) => {
  const p = { id: "p1", number: 2, status: "paused", evalId: null as string | null };
  api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", () => ({ json: { project: "shop", inProgress: p } }));
  const read = async () => (await runCli(["tasks", "show", "--skill", "db-migrations"], { api, configDir: signedIn().with(api.url) })).out;
  const standalone = await read();
  assert.match(standalone, /tasks resume p1/);
  assert.match(standalone, /tasks cancel p1/);
  p.evalId = "ev2";
  const owned = await read();
  assert.match(owned, /status --eval ev2/);
  assert.doesNotMatch(owned, /tasks cancel/);
}));

test("push lint fails before auth or fetch even on the second plugin skill, preview and --name", () => withApi(async api => {
  const dir = tempDir();
  writeFileSync(join(dir, "plugin.json"), '{"name":"demo","skills":["./tools"]}');
  for (const path of ["skills/a", "tools/b"]) mkdirSync(join(dir, path), { recursive: true });
  writeFileSync(join(dir, "skills/a/SKILL.md"), "---\nname: a\ndescription: Convert lists to tables\n---\n");
  writeFileSync(join(dir, "tools/b/SKILL.md"), "---\nname: DO_NOT_PRINT\ndescription: []\n---\n");
  for (const flags of [[], ["--preview"]]) {
    const args = ["push", dir, "--kind", "plugin", "--name", "alias", ...flags];
    const text = await runCli(args, { api });
    assert.equal(text.code, 3);
    assert.match(text.err, /tools\/b\/SKILL.md:2 .*invalid_name/);
    assert.match(text.err, /tools\/b\/SKILL.md:3 .*invalid_description/);
    const json = await runCli([...args, "--json"], { api, configDir: signedIn().with(api.url) });
    assert.equal(json.code, 3);
    const r = JSON.parse(json.out);
    assert.equal(r.ok, false);
    assert.equal(r.lint.checked, 2);
    assert.equal(r.lint.issues.length, 2);
    assert.doesNotMatch(text.err + json.out + json.err, /DO_NOT_PRINT/);
  }
  assert.equal(api.requests.length, 0);
}));

test("validate runs the lint of a push for who is signed in, and sends nothing of the folder", () => withApi(async api => {
  api.on("GET /v2/me", { json: { user: { githubLogin: "ana" }, orgs: [] } });
  const opts = { api, configDir: signedIn(null).with(api.url) }; // no organization is needed
  const md = (name: string, rest = "") => `---\nname: ${name}\ndescription: Convert lists to tables\n${rest}---\n`;
  const plugin = (b: string) => {
    const dir = tempDir();
    writeFileSync(join(dir, "plugin.json"), '{"skills":["./tools"]}'); // a name is for the push
    for (const path of ["skills/a", "tools/b"]) mkdirSync(join(dir, path), { recursive: true });
    writeFileSync(join(dir, "skills/a/SKILL.md"), md("a", "metadata: {version: 1}\n"));
    writeFileSync(join(dir, "tools/b/SKILL.md"), b);
    return dir;
  };

  const ok = await runCli(["validate", skillDir(), "--kind", "skill"], opts);
  assert.deepEqual([ok.code, ok.out, ok.err], [0, "Valid: 1 skill checked", ""]);

  const good = plugin(md("b")), bad = plugin(md("Wrong"));
  const warned = await runCli(["validate", good, "--kind", "plugin"], opts);
  assert.equal(warned.code, 0);
  assert.match(warned.out, /^warning: skills\/a\/SKILL.md:4 \[metadata_not_text\] .*\nValid: 2 skills checked$/);
  const refused = await runCli(["validate", bad, "--kind", "plugin"], opts);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /^Skill validation failed\.\nerror: tools\/b\/SKILL.md:2 \[invalid_name\] .*\nwarning: skills\/a\/SKILL.md:4/);

  // the same diagnostics as a push
  const json = await runCli(["validate", bad, "--kind", "plugin", "--json"], opts);
  const pushed = await runCli(["push", bad, "--kind", "plugin", "--json"], opts);
  assert.deepEqual([json.code, pushed.code], [1, 3]);
  assert.deepEqual(JSON.parse(json.out), JSON.parse(pushed.out));
  assert.deepEqual(JSON.parse((await runCli(["validate", skillDir(), "--kind", "skill", "--json"], opts)).out), { ok: true, errors: [], lint: { checked: 1, issues: [] } });
  assert.equal((await runCli(["validate", tempDir(), "--kind", "skill"], opts)).code, 1); // no SKILL.md
  const gone = await runCli(["validate", "nowhere", "--kind", "skill", "--json"], opts);
  assert.deepEqual([gone.code, JSON.parse(gone.out).ok], [3, false]);

  assert.ok(api.requests.length);
  assert.ok(api.requests.every((r) => r.method === "GET" && r.path === "/v2/me" && !r.body.length));
}));

test("validate is refused without a valid sign-in, as every command", () => withApi(async api => {
  const args = ["validate", skillDir(), "--kind", "skill"];
  const none = await runCli(args, { api });
  assert.deepEqual([none.code, none.err], [3, "error: Not signed in: run `orcanaut login` (in CI set ORCANAUT_TOKEN)"]);
  assert.equal(api.requests.length, 0);
  api.on("GET /v2/me", apiError(401, "unauthenticated", "Sign in first"));
  const expired = await runCli(args, { api, configDir: signedIn().with(api.url) });
  assert.deepEqual([expired.code, expired.out], [3, ""]);
  assert.match(expired.err, /Your sign-in expired or was revoked: run `orcanaut login`/);
  const env = { ORCANAUT_TOKEN: "orc_ci_token" };
  assert.match((await runCli(args, { api, env })).err, /The token in ORCANAUT_TOKEN is not valid/);
  // /v2/me is for users: a valid API token gets 403
  api.on("GET /v2/me", apiError(403, "forbidden", "API tokens cannot do this"));
  assert.equal((await runCli(args, { api, env })).code, 0);
  assert.equal((await runCli(["validate", skillDir()], { api, env })).code, 3); // --kind is required
}));

test("push merges local and API findings once on unchanged, preview and validation errors", () => withApi(async api => {
  const dir = skillDir();
  writeFileSync(join(dir, "SKILL.md"), "---\nname: db-migrations\ndescription: test\n---\n");
  const opts = { api, configDir: signedIn().with(api.url) };
  const path = "/v2/orgs/acme/skills/db-migrations";
  const issue = { path: "SKILL.md", line: 3, severity: "warning", code: "generic_description", message: "Server wording" };
  const lint = { checked: 1, issues: [issue, { ...issue, code: "server_warning" }] };
  const version = { ...VERSION(1, null), lint: null };
  api.on("POST " + path + "/versions/precheck", { json: { status: "unchanged", version, lint } })
    .on("GET " + path, { json: { project: "shop" } })
    .on("POST " + path + "/previews", { json: { status: "created", preview: { label: "preview-ab", deletesAfter: "2027-01-01", lint } } });
  for (const flags of [[], ["--preview"]]) {
    const args = ["push", dir, "--kind", "skill", ...flags];
    const text = await runCli(args, opts);
    assert.equal(text.code, 0, text.err);
    assert.equal(text.err.match(/generic_description/g)?.length, 1);
    assert.match(text.err, /server_warning/);
    const data = JSON.parse((await runCli([...args, "--json"], opts)).out);
    assert.equal(data.lint.issues.length, 2);
    if (!flags.length) assert.equal(data.version.lint, null);
  }
  api.on("POST " + path + "/previews", apiError(422, "validation_failed", "Invalid skill", {
    lint: { checked: 1, issues: [issue, { ...issue, code: "server_error", severity: "error" }] },
  }));
  const r = await runCli(["push", dir, "--kind", "skill", "--preview", "--json"], opts);
  assert.equal(r.code, 3);
  assert.equal(JSON.parse(r.out).lint.issues.length, 2);
}));

const reverify = { sourceEvalId: "source", previousTaskSetNumber: 1, taskSetId: "p2", taskSetNumber: 2, changedTasks: ["add"], tasks: 2, runs: 12, maxCostUsd: 0.54 };
const reliability = { status: "unreliable", headline: "Check tests first.", count: 1 };

test("eval re-verify was removed: every old form is refused in words and sends nothing; no help or option is left", () => withApi(async api => {
  const opts = { api, configDir: signedIn().with(api.url) };
  for (const rest of [[], ["source"], ["source", "--tasks", "p2"], ["source", "--pack", "p2"], ["--help"], ["source", "--tasks", "p2", "--json"],
    ["source", "--tasks", "p2", "--confirm", "a".repeat(64), "--max-cost", "0.54", "--wait"], ["source", "--dry-run"]]) {
    const r = await runCli(["eval", "re-verify", ...rest], opts);
    assert.equal(r.code, 3, rest.join(" "));
    assert.match(r.err, /eval re-verify was removed\. Nothing was started or charged\. Start a new eval .*spends new credits/);
    assert.equal(r.out, "");
  }
  for (const old of ["--tasks", "--confirm", "--max-cost", "--pack"]) assert.equal((await runCli(["eval", "shell", old, "1"], opts)).code, 3, old);
  assert.equal(api.requests.length, 0);
  const help = (await runCli(["eval", "--help"], opts)).out;
  assert.match(help, /eval \[options\] <skill> \[id\]/);
  assert.doesNotMatch(help, /verify|--tasks|--confirm|--max-cost|--pack\b|^Commands:/im);
}));

test("status of an earlier re-verification still shows its original, spend, gate and warning; the original points back", () => withApi(async api => {
  const opts = { api, configDir: signedIn().with(api.url) };
  const final = { ...EVAL, reverify, status: "done", verdict: { verdict: "fail", reasons: [] }, summary: { reliability, conclusion: { headline: "New result" } } };
  api.on("GET /v2/orgs/acme/evals/ev1/usage", { json: { totalUsd: 0.21 } })
    .on("GET /v2/orgs/acme/evals/source", { json: { ...final, reverify: undefined, reverifiedBy: ["ev1"], id: "source" } })
    .on("GET /v2/orgs/acme/evals/ev1", { json: final });
  const status = await runCli(["status", "--eval", "ev1"], opts);
  assert.match(status.out, /spent \$0.21/);
  assert.match(status.out, /Original:[\s\S]*Reverified:[\s\S]*WARNING/);
  assert.match((await runCli(["status", "--eval", "source"], opts)).out, /Reverified by: orcanaut status --eval ev1/);
  assert.deepEqual(JSON.parse((await runCli(["status", "--eval", "ev1", "--json"], opts)).out), final);
}));

test("an earlier re-verification that stopped at its maximum says why and offers no way to go on", () => withApi(async api => {
  const why = "Re-verify stopped at its maximum cost of $0.54: 10 of 12 archived runs were checked.";
  api.on("GET /v2/orgs/acme/evals/ev1/usage", { json: { totalUsd: 0.54 } })
    .on("GET /v2/orgs/acme/evals/source", { json: { ...EVAL, id: "source", status: "done" } })
    .on("GET /v2/orgs/acme/evals/ev1", { json: { ...EVAL, reverify, status: "paused", pauseReason: "budget", verdict: { verdict: "inconclusive", reasons: [why] }, summary: null } });
  const r = await runCli(["status", "--eval", "ev1"], { api, configDir: signedIn().with(api.url) });
  assert.ok(r.out.includes(why), r.out);
  assert.match(r.out, /orcanaut report --eval source/);
  assert.doesNotMatch(r.out, /re-verify source|eval resume|eval cancel|Continue/);
}));

test("report shows advisory findings before the comparison including plugin step, tasks and limits", () => withApi(async api => {
  const signal = { stepId: "whole", metric: "rulesFollowed", previous: { passed: 3, total: 6 }, new: { passed: 0, total: 6 },
    reason: "No new passes.", tasks: ["add"], limitation: "May be difficult.", recommendation: "Review tests." };
  const report = { reliability: { ...reliability, signals: [null, signal] }, plugin: { skills: [{ skill: "math", name: "math" }] } };
  api.on("GET /v2/orgs/acme/evals/ev1/report", { json: report }).on("GET /v2/orgs/acme/evals/ev1", { json: EVAL });
  const opts = { api, configDir: signedIn().with(api.url) };
  const args = ["report", "--eval", "ev1"];
  for (const a of [args, [...args, "--skill", "math"]]) {
    const r = await runCli(a, opts);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /WARNING[\s\S]*whole · .*3\/6 → 0\/6[\s\S]*Tasks: add[\s\S]*May be difficult[\s\S]*Review tests/);
    assert.deepEqual(JSON.parse((await runCli([...a, "--json"], opts)).out).reliability, report.reliability);
  }
}));
