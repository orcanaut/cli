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
  commit: "abcdef1234", status: "queued", progress: {}, estimateUsd: 4.5, budgetUsd: 20, stopped: null, summary: null,
  webUrl: "https://orcanaut.com/acme/evals/ev1", createdAt: "2026-12-16T10:00:00Z",
};

/** `eval.result` of a finished eval (EvalResult): 99% → 60%, proven worse, and no limits unless given. */
const RESULT = (over: object = {}) => ({ score: { previous: 99, new: 60 }, changePoints: -39.2, proven: "worse", rules: { tested: 5, total: 7 },
  limits: { rulesScore: null, costPerRun: null, timePerRun: null }, gate: null, serious: 0, ...over });
/** All three limits, two of them kept. */
const LIMITS = { rulesScore: { maxDropPoints: 10, points: -39.2, mark: "fail" }, costPerRun: { limit: 50, change: 12, mark: "pass" }, timePerRun: { limit: 20, change: 20, mark: "pass" } };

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

test("project check: a bad --timeout is exit 3 before anything is started", () => withApi(async (api) => {
  const dir = signedIn().with(api.url);
  for (const args of [["project", "check", "--project", "shop"]]) {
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
  const doc = { runs: 3, tests: { command: "pnpm test" },
    environment: { resources: { memory: 8 } }, gate: { rulesScore: { maxDropPoints: 5 }, costPerRun: { maxIncrease: 20 } } };
  api.on("GET /v2/orgs/acme/projects/shop", { json: { name: "shop", repo: null, repoStatus: "ok", evalBudget: 20, latestCheck: null } })
    .on("GET /v2/orgs/acme/projects/shop/settings", { json: { ...doc, version: 4, createdAt: "2026-12-16T00:00:00Z", createdBy: "ana" }, headers: { etag: '"4"' } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["project", "settings", "get", "--project", "shop"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /Settings of shop, version 4/);
  assert.match(r.out, /evalBudget\s+\$20\.00/);
  // numbers with their unit (from the schema): no unit in a key's name
  assert.match(r.out, /environment\.resources\.memory\s+8 GB/);
  assert.match(r.out, /gate\.rulesScore\.maxDropPoints\s+5 points/);
  assert.match(r.out, /gate\.costPerRun\.maxIncrease\s+20%/);
  assert.match(r.out, /runs\s+3/);
  assert.match(r.out, /tests\.command\s+pnpm test/);
  assert.doesNotMatch(r.out, /createdBy/);

  const one = await runCli(["project", "settings", "get", "gate.costPerRun", "--project", "shop"], { api, configDir: dir });
  assert.equal(one.out, '{"maxIncrease":20}');
  assert.equal((await runCli(["project", "settings", "get", "budget", "--project", "shop"], { api, configDir: dir })).out, "$20.00");
  assert.equal((await runCli(["project", "settings", "get", "environment.resources.memory", "--project", "shop"], { api, configDir: dir })).out, "8 GB");
  const old = await runCli(["project", "settings", "get", "evalBudgetUsd", "--project", "shop"], { api, configDir: dir });
  assert.equal(old.code, 3);
  assert.match(old.err, /evalBudgetUsd was renamed: use evalBudget \(USD\)/);
  const j = await runCli(["project", "settings", "get", "--project", "shop", "--json"], { api, configDir: dir });
  assert.deepEqual(JSON.parse(j.out), { project: "shop", evalBudget: 20, version: 4, settings: doc });
  const none = await runCli(["project", "settings", "get", "gate.nope", "--project", "shop"], { api, configDir: dir });
  assert.equal(none.code, 3);
  assert.match(none.err, /gate\.nope is not set/);
}));

test("project settings: the CLI only shows them; set, unset and validate are not commands and send nothing", () => withApi(async (api) => {
  const dir = signedIn().with(api.url);
  new Store(dir).saveSettings({ org: "acme", projects: { acme: "shop" } });
  for (const args of [["set", "runs", "5"], ["set", "evalBudget", "25"], ["unset", "runs"], ["validate", "settings.json"]]) {
    const r = await runCli(["project", "settings", ...args], { api, configDir: dir });
    assert.notEqual(r.code, 0, args.join(" "));
    assert.match(r.err, /unknown command/);
  }
  assert.equal(api.requests.length, 0);
  const help = await runCli(["project", "settings", "--help"], { api, configDir: dir });
  assert.match(help.out, /read only; an admin changes them on the web/);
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

test("push: a new version whose rules may have changed prints the command that adds tasks; unchanged rule files carry the list over", () => withApi(async (api) => {
  let rules: Record<string, unknown> = { status: "missing", base: 2 };
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", () => ({ status: 201, json: { status: "created", version: { ...VERSION(3, 2), rules } } }))
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^Rules: v3 has no rule list\.$/m);
  for (const status of ["stored", "inherited"]) {
    rules = { status, base: 2 };
    const extracted = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
    assert.match(extracted.out, status === "stored" ? /Rules: found by Extract Rules before, in a preview with the same files/ : /Rules: the rule files are v2's, so its rule list carries over/);
    assert.doesNotMatch(extracted.out, /Add tasks|tasks generate/);
  }
}));

test("push: Find Rules is off for the project: one line says so and where to start it, and --wait has nothing to wait for", () => withApi(async (api) => {
  const url = "https://cloud.test/acme/skills/db-migrations/versions/3";
  let asked = 0;
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } })
    .on("GET /v2/orgs/acme/skills/db-migrations/versions/3/extract-rules", () => { asked++; return { json: { extractRules: null, url } }; })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", () => ({ status: 201, json: { status: "created", extractRules: { status: "off", url }, version: { ...VERSION(3, 2), rules: { status: "missing", base: 2 } } } }));
  for (const args of [[], ["--wait"]]) {
    const r = await runCli(["push", skillDir(), "--kind", "skill", ...args], { api, configDir: signedIn().with(api.url) });
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out.split("\n").filter((l) => /^Extract Rules after a push is off for project shop\. To find the rules, click Extract Rules: https:\/\/cloud\.test\/acme\/skills\/db-migrations\/versions\/3$/.test(l)).length, 1, r.out);
  }
  assert.equal(asked, 0);
}));

test("push: rules that cannot be read are not said to be on their way, and files no rule was looked for in are counted", () => withApi(async (api) => {
  const url = "https://cloud.test/acme/skills/db-migrations/versions/3", error = "Too large to read: the skill's rule files have 209 kB; Extract Rules reads up to 200 kB.";
  let extractRules: object = {};
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", () => ({ status: 201, json: { status: "created", extractRules, version: { ...VERSION(3, 2), rules: { status: "missing", base: 2 } } } }))
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const go = () => runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
  const file = (path: string, unseen?: true) => ({ path, reason: "not_named", ...(unseen ? { unseen } : {}) });
  extractRules = { status: "skipped", error, url, filesNotRead: [] };
  const large = await go();
  assert.equal(large.code, 0, large.err);
  assert.ok(large.err.includes(`warning: v3 has no rule list: ${error}`), large.err);
  assert.ok(large.out.includes(`Extract Rules: ${url}`)); assert.doesNotMatch(large.out, /running in the background|NOT READ/);
  extractRules = { status: "queued", error: null, url, filesNotRead: [file("rules/a.md", true), file("rules/b.md", true), file("LICENSE.md")] };
  assert.ok((await go()).out.includes(`Extract Rules: running in the background: ${url}\nNOT READ: 2 files. Neither SKILL.md nor a file it leads to names them. See which: ${url}`));
  extractRules = { status: "queued", error: null, url, filesNotRead: [file("rules/a.md", true)] };
  assert.match((await go()).out, /NOT READ: 1 file\. Neither SKILL\.md nor a file it leads to names it\./);
  extractRules = { status: "queued", url }; // an older API
  assert.doesNotMatch((await go()).out, /NOT READ/);
}));

test("push: Extract Rules runs in the background; --wait waits for it and never changes the exit code", () => withApi(async (api) => {
  const url = "https://cloud.test/acme/skills/db-migrations/versions/3";
  const answer = (status: string, more = {}, rules = {}) => ({ url, extractRules: { status, reason: null, error: null, costUsd: 0, steps: [{ name: "find_rules", status }], ...more }, rules: { source: "none", total: 0, new: 0, changed: 0, removed: 0, unread: [], ...rules }, noRules: rules && "source" in rules ? null : { reason: more && "reason" in more ? more.reason : "waiting", message: more && "error" in more ? more.error : "Extract Rules is running." } });
  let answers: unknown[] = [];
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", () => ({ status: 201, json: { status: "created", extractRules: { status: "queued", url }, version: { ...VERSION(3, 2), rules: { status: "missing", base: 2 } } } }))
    .on("GET /v2/orgs/acme/skills/db-migrations/versions/3/extract-rules", () => ({ json: answers.length > 1 ? answers.shift() : answers[0] }))
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  let now = 0;
  const go = (...args: string[]) => runCli(["push", skillDir(), "--kind", "skill", ...args], { api, configDir: signedIn().with(api.url), deps: { now: () => now, sleep: async (ms) => void (now += ms) } });
  const plain = await go();
  assert.match(plain.out, /Extract Rules: running in the background: https:\/\/cloud\.test\/acme\/skills\/db-migrations\/versions\/3/);
  assert.doesNotMatch(plain.out, /Add tasks|no rule list/);
  const filesNotRead = ["a.sh", "b.sh", "c.sh", "d.sh", "e.sh", "f.sh"].map((path) => ({ path, reason: "not_document" }));
  const over = answer("done", { costUsd: 0.0079 }, { source: "extractRules", total: 17, new: 1, changed: 1, incomplete: true, filesNotRead });
  answers = [answer("queued"), answer("running"), over];
  const waited = await go("--wait");
  assert.equal(waited.code, 0, waited.err);
  assert.match(waited.out, /Extract Rules: 17 rules, 1 new, 1 changed \(\$0\.01\)/);
  assert.doesNotMatch(waited.out, /without a task|Add tasks/);
  assert.match(waited.out, /INCOMPLETE: the list may lack a rule\. See why: orcanaut skill rules db-migrations --version 3/);
  assert.match(waited.out, /NOT READ: e\.sh\. Only \.md and \.txt files are read\.\nNOT READ: 1 more files: orcanaut skill rules/);
  answers = [{ ...answer("done", {}, { source: "extractRules", new: 0 }), noRules: { reason: "none_found", message: "No rules found." } }];
  assert.match((await go("--wait")).out, /Extract Rules: NO RULES FOUND/);
  answers = [over];
  const json = await go("--wait", "--json");
  assert.deepEqual(JSON.parse(json.out).extractRules, { status: "done", url, reason: null, costUsd: 0.0079, steps: over.extractRules.steps, rules: over.rules, noRules: null });
  answers = [answer("skipped", { reason: "credits", error: "Not enough credits left for Extract Rules." })];
  const none = await go("--wait");
  assert.equal(none.code, 0);
  assert.match(none.err, /warning: v3 has no rule list: Not enough credits left for Extract Rules\./);
  answers = [answer("running")];
  const long = await go("--wait");
  assert.equal(long.code, 0);
  assert.match(long.out, /Extract Rules: still running/);
  assert.ok(now <= 11.5 * 60_000);
  assert.equal((await go("--wait", "--preview")).code, 3);
}));

test("push: only the lint speaks about the files; what an older API found beside it is not printed", () => withApi(async (api) => {
  const found = { secrets: [{ path: "scripts/run.sh", line: 2, kind: "github_token" }], fileCheck: { status: "checked", findings: [{ level: "serious", title: "Runs code it first decodes", path: "a.mjs", line: 4 }] } };
  let status = "upload";
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", () => ({ json: status === "upload" ? { status } : { status, version: VERSION(2, 1), ...found } }))
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(2, 1), ...found } })
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", project: "shop", latestVersion: VERSION(2, 1),
      registryStatus: { enabled: true, publishedVersion: 1, latestVersion: 2, status: "held_back", reason: "Agents get v1: v2 has a serious security finding." } } });
  for (status of ["upload", "unchanged"]) {
    const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: signedIn().with(api.url) });
    assert.equal(r.code, 0, r.err);
    assert.doesNotMatch(r.err, /secret|security|run\.sh|a\.mjs/);
    // what agents get is the registry's word, not the push's
    assert.match(r.out, /Skill Registry: Agents get v1: v2 has a serious security finding\./);
  }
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
  assert.ok(r.out.includes(`Shared files (1): shared/style.md\nChanged in v2 since v1:\n${changes}\nNext: its tasks`), r.out);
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
  assert.match(r.out, /Next: its tasks \(orcanaut tasks generate acme-tools\)/);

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
  const held = { enabled: true, publishedVersion: 2, latestVersion: 3, status: "held_back", reason: "Agents get v2: v3 has a serious security finding." };
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions", { status: 201, json: { status: "created", version: VERSION(3, 2), registry: { version: 2 }, registryStatus: held } });
  const pushed = (await run()).out;
  assert.ok(pushed.includes(held.reason));
  assert.doesNotMatch(pushed, /get v3|push them with a change/);
  for (const [status, reason] of [["withheld", "Agents get no version of this skill: v3 has a serious security finding."], ["disabled", "The Skill Registry is off."]]) {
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

test("skill rules: the rules with marks and places, what the list may lack and the files not read; without a list it says why", () => withApi(async (api) => {
  const list = { skill: "db-migrations", version: 3, status: "stored", base: 2, storedAt: null, removed: [], retired: [],
    rules: [{ id: "R1", text: "Back up first.", change: "same", quotes: [{ file: "SKILL.md", line: 8, quote: "Back up first." }], scopeBefore: [] },
      { id: "R4", text: "Never drop a column.", change: "changed", from: "R2", quotes: [{ file: "SKILL.md", line: 9, quote: "x" }, { file: "ref.md", line: 2, quote: "x" }] },
      { id: "R5", text: "Name the table.", change: "new", quotes: [], unsure: { why: "words the skill does not say there", words: "the table", proposed: "Name it." } }],
    gaps: [{ kind: "not_answered", file: "SKILL.md", line: 12, quote: "Some words" }, { kind: "not_confirmed", ids: ["R1", "R4"] }, { kind: "cost" }],
    files: [{ path: "SKILL.md", rules: 2, notRead: null }, { path: "run.sh", rules: 0, notRead: "not_document" }] };
  let json: unknown = list;
  api.on("GET /v2/orgs/acme/skills/db-migrations/versions/3/rules", () => ({ json }))
    .on("GET /v2/orgs/acme/skills/db-migrations/versions/3/extract-rules", { json: { extractRules: null, url: "https://cloud.test/x", rules: {}, noRules: { reason: "off", message: "Extract Rules is off." } } });
  const go = (...args: string[]) => runCli(["skill", "rules", "db-migrations", "--version", "v3", ...args], { api, configDir: signedIn().with(api.url) });
  const r = await go();
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /db-migrations v3, 3 rules, INCOMPLETE, compared with v2/);
  assert.match(r.out, /R1\s+SCOPE CHANGED\s+SKILL\.md:8\s+Back up first\./);
  assert.match(r.out, /R4\s+CHANGED\s+SKILL\.md:9, ref\.md:2\s+Never drop a column\./);
  assert.match(r.out, /R5\s+NEW, UNSURE\s+NO SOURCE\s+Name the table\./);
  assert.match(r.out, /UNSURE, compare them with the skill:\n {2}R5: words the skill does not say there: "the table"\n {4}Proposed: Name it\./);
  assert.match(r.out, /Not compared with the skill: R1, R4/);
  assert.match(r.out, /Extract Rules reached its cost limit for this skill before it was done\./);
  assert.match(r.out, /SKILL\.md:12: Not answered "Some words"/);
  assert.match(r.out, /NOT READ:\n {2}run\.sh\. Only \.md and \.txt files are read\./);
  assert.deepEqual(JSON.parse((await go("--json")).out), list);
  // over twenty rules with topics stand by topic, each where its first rule stands; the JSON is the API's list
  const long = (n: number, more: (i: number) => object) => ({ ...list, gaps: [], files: [], rules: Array.from({ length: n }, (_, i) => ({ id: `R${i + 1}`, text: `Words ${i + 1}.`, change: "same", quotes: [{ file: "SKILL.md", line: i + 1, quote: "x" }], ...more(i) })) });
  json = long(21, (i) => (i === 20 ? {} : { topic: i % 2 ? "Names" : "Existing rows" }));
  const divided = (await go()).out.split("\n");
  assert.deepEqual(divided.slice(0, 4), ["RULE  MARK  PLACE        TEXT", "", "Existing rows (10)", "R1          SKILL.md:1   Words 1."]);
  assert.deepEqual(divided.filter((l) => /\(\d+\)$/.test(l)), ["Existing rows (10)", "Names (10)", "Other (1)"]);
  assert.equal(divided.at(-1), "R21         SKILL.md:21  Words 21.");
  assert.deepEqual(JSON.parse((await go("--json")).out), json);
  for (const short of [long(20, () => ({ topic: "Names" })), long(21, () => ({}))]) { json = short; assert.doesNotMatch((await go()).out, /\(\d+\)/); }
  // the skills of a plugin have their own topics: a title names the skill, and a short list stands under its skill
  json = long(23, (i) => (i < 21 ? { skill: "alpha", topic: "Names" } : { skill: "beta" }));
  assert.deepEqual((await go()).out.split("\n").filter((l) => /\(\d+\)$/.test(l)), ["alpha: Names (21)", "beta (2)"]);
  json = { ...list, rules: [], gaps: [], files: [] };
  assert.match((await go()).err, /v3, NO RULES FOUND/);
  json = { ...list, rules: null, gaps: null, files: null, removed: null };
  assert.match((await go()).out, /db-migrations v3 has no rules: Extract Rules is off\./);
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
    return { status: 201, json: { status: "created", preview: PREVIEW("preview-pr42-bbbbbbb", 42, HEAD), contents: null } };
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
    return { status: 200, json: { status: "unchanged", preview: PREVIEW("preview-bbbbbbbbbbbb", null, null), contents: null } };
  });
  const dir = signedIn().with(api.url);
  const r = await runCli(["push", skillDir(), "--kind", "skill", "--preview"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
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
  const result = { label: "preview-pr42-bbbbbbb", evalId: "ev9", result: RESULT() as object | null, baseline: 2, settingsVersion: 7, finishedAt: "2026-12-21T10:00:00Z", pullRequest: 42, commit: HEAD, applies: true, differs: null as string | null };
  api.on("POST /v2/orgs/acme/skills/db-migrations/versions/precheck", { json: { status: "upload" } })
    .on("POST /v2/orgs/acme/skills/db-migrations/versions", () => ({ status: 201, json: { status: "created", version: VERSION(3, 2), previewResult: result } }))
    .on("GET /v2/orgs/acme/skills/db-migrations", { json: { name: "db-migrations", kind: "skill", project: "shop", latestVersion: VERSION(3, 2) } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: dir });
  assert.match(r.out, /Evaluated as preview preview-pr42-bbbbbbb \(pull request #42\): Rules score 99% → 60%, −39\.2 points, proven worse against v2 \(eval ev9, 2026-12-21, settings v7\)\. The same content, so the result holds for v3\./);
  result.result = null;
  assert.match((await runCli(["push", skillDir(), "--kind", "skill"], { api, configDir: dir })).out, /: no Rules score against v2 \(eval ev9/);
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

test("skill settings and eval --gate were removed: refused, and nothing is sent", () => withApi(async (api) => {
  const opts = { api, configDir: signedIn().with(api.url) };
  for (const args of [["skill", "settings", "get", "db-migrations"], ["skill", "settings", "set", "db-migrations", "gate.requiredRules", "R1"], ["eval", "db-migrations", "--gate", "rulesScore=10"], ["tasks", "push", ".", "--calibrate"]]) {
    assert.equal((await runCli(args, opts)).code, 3, args.join(" "));
  }
  assert.equal(api.requests.length, 0);
}));

test("eval --budget: the start carries it; a wrong one starts nothing", () => withApi(async (api) => {
  const bodies: unknown[] = [];
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", (r) => { bodies.push(r.json); return { status: 202, json: EVAL }; });
  const opts = { api, configDir: signedIn().with(api.url) };
  assert.equal((await runCli(["eval", "--budget", "7", "db-migrations"], opts)).code, 0);
  assert.equal((await runCli(["eval", "db-migrations", "--budget", "0"], opts)).code, 3);
  assert.deepEqual(bodies, [{ budget: 7 }]);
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

test("eval: one started right after a push says that it waits for Extract Rules", () => withApi(async (api) => {
  const waiting = { ...EVAL, waitsForExtractRules: true };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: waiting })
    .on("GET /v2/orgs/acme/evals/ev1", { json: waiting });
  const opts = { api, configDir: signedIn().with(api.url) };
  const started = await runCli(["eval", "db-migrations"], opts);
  assert.match(started.out, /Eval ev1 queued: .*\nIt is waiting for Extract Rules, at most 10 minutes\.\n/);
  const status = await runCli(["status", "--eval", "ev1"], opts);
  assert.match(status.out, /Status: queued \(waiting for Extract Rules, at most 10 minutes\)/);
  const done = { status: "done", waitsForExtractRules: false };
  api.on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`id: 1\nevent: status\ndata: ${sseEval({ waitsForExtractRules: true })}\n\n`);
    res.write(`id: 2\nevent: status\ndata: ${sseEval({ status: "running", waitsForExtractRules: false })}\n\n`);
    res.end(`id: 3\nevent: done\ndata: ${sseEval(done)}\n\n`);
  }).on("GET /v2/orgs/acme/evals/ev1", { json: { ...EVAL, ...done } });
  const waited = await runCli(["eval", "db-migrations", "--wait"], opts);
  assert.match(waited.err, /status: queued, waiting for Extract Rules, at most 10 minutes\n(.*\n)*.*status: running/);
}));

test("eval --wait: streams progress, resumes with Last-Event-ID, exits with 0 although the score dropped and a limit was passed", () => withApi(async (api) => {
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
      json: { ...EVAL, status: "done", stopped: null,
        result: RESULT({ limits: LIMITS, gate: "fail", serious: 1 }), summary: { tasks: 4, runs: 12, security: { newSerious: 1, open: 1 } } },
    });
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /status: running/);
  assert.match(r.err, /execute, 1 of 4 runs, \$0\.50 spent/);
  assert.match(r.err, /reconnecting/);
  assert.match(r.err, /execute, 4 of 4 runs, \$2\.00 spent/);
  // the last line counts runs as runs, without the last phase or message
  assert.match(r.err, /^status: done, 4 of 4 runs, \$2\.10 spent$/m);
  assert.doesNotMatch(r.err, /Storing the report/);
  assert.ok(r.out.startsWith(`Security: 1 new serious finding: https://orcanaut.com/acme/evals/ev1/security
Rules score: 99% → 60%, −39.2 points, proven worse (db-migrations v2 → v3 on shop)
Gate: FAIL
  Rules score: −39.2 points, limit −10 points, FAIL
  Cost per run: +12%, limit +50%, PASS
  Time per run: +20%, limit +20%, PASS
`), r.out);
  assert.doesNotMatch(r.out, /Verdict|kept rules dropped/);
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
      const final = PH({ status: "done", done: 48, total: 48, costUsd: 2.4 }, { ...verify, status: "done", costUsd: 0.07, finishedAt: "2026-12-16T10:32:35Z" }, { status: "done", detail: "pass" });
      res.end(`id: 5\nevent: done\ndata: ${sseEval({ status: "done", phases: final })}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", { json: { ...EVAL, status: "done", result: RESULT() } });
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /^\[1\/4\] Prepare  reused tasks · cached \(done, 2m 05s\)$/m);
  assert.match(r.err, /^\[2\/4\] Execute  31\/48 \(v2 15\/24, v3 16\/24, \$1\.20\)$/m);
  assert.equal(r.err.match(/Prepare/g)!.length, 1);
  assert.match(r.err, /^\[3\/4\] Verify  31\/48 completed, 20 passed$/m);
  assert.match(r.err, /^\[4\/4\] Results  \(done\)$/m);
  assert.ok(r.err.includes(`[3/4] Verify  48/48 completed, 0 infra errors, 48 valid (done, $0.07, 2m 35s)\n[4/4] Results  (done)`), r.err);
  assert.equal(r.err.match(/Execute  31\/48/g)!.length, 1);
  // its cost was read before its last runs were counted: the end says what it was
  assert.deepEqual(r.err.match(/Execute  48\/48 .*$/gm), ["Execute  48/48 (done, $2.00)", "Execute  48/48 (done, $2.40)"]);
  // no old-style progress line when there are phases
  assert.doesNotMatch(r.err, /^execute$/m);
}));

test("eval --wait: a terminal status event prints the last phase line before the wait ends", () => withApi(async (api) => {
  const final = PH({ status: "done", done: 2, total: 2, costUsd: 0.23 }, { status: "done", done: 2, total: 2, passed: 1 }, { status: "done", detail: "inconclusive" });
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 1\nevent: status\ndata: ${sseEval({ status: "done", phases: final })}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", { json: { ...EVAL, status: "done", result: RESULT() } });
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: signedIn().with(api.url) });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /^\[4\/4\] Results  \(done\)$/m);
}));

test("report and status print the same score as eval --wait, from `result`, never from the older count beside it", () => withApi(async (api) => {
  // the shape of a real eval whose older count said 43% and whose older conclusion could not tell
  const report = {
    versions: { baseline: { label: "v2", role: "previous" }, candidate: { label: "v3" } },
    thresholds: { values: { gate: { rulesScore: { maxDropPoints: 10 } } } }, skillUse: {},
    conclusion: { kind: "worse-rules", rules: { previous: 0.99, new: 0.43, change: -57 } }, rulesScore: { previous: 99, new: 43 },
    result: { new: { kept: 0.596, percent: { kept: 60, broken: 40 }, tested: 5 }, previous: { kept: 0.988, percent: { kept: 99, broken: 1 }, tested: 5 }, rules: 7, compared: 5, change: { points: -39.1667, proven: "worse", p: 0.0078 }, results: [], notTested: [] },
    limits: { rulesScore: { maxDropPoints: 10, points: -39.1667, mark: "fail" } },
  };
  const final = { ...EVAL, status: "done", progress: { tasksDone: 48, tasksTotal: 48, spentUsd: 1.32 }, result: RESULT({ limits: { ...RESULT().limits, rulesScore: LIMITS.rulesScore }, gate: "fail" }) };
  api.on("GET /v2/orgs/acme/evals/ev1", { json: final }).on("GET /v2/orgs/acme/evals/ev1/report", { json: report })
    .on("GET /v2/orgs/acme/skills/db-migrations/evals", { json: { items: [final, { ...final, id: "ev2", stopped: { reasons: ["x"] }, result: null }], nextCursor: null } });
  const opts = { api, configDir: signedIn().with(api.url) };
  const text = await runCli(["report", "--eval", "ev1"], opts);
  assert.match(text.out, /^Rules score: 99% → 60%, −39\.2 points, proven worse$/m);
  assert.match(text.out, /^Gate: FAIL\n {2}Rules score: .* limit −10 points, FAIL$/m);
  assert.doesNotMatch(text.out, /43%|57|Verdict|ruled out|Cannot tell/);
  const one = await runCli(["status", "--eval", "ev1"], opts);
  assert.match(one.out, /^Status: done \(48 of 48 runs, \$1\.32 spent\)$/m);
  assert.match(one.out, /^Rules score: 99% → 60%, −39\.2 points, proven worse \(/m);
  const list = (await runCli(["status", "db-migrations"], opts)).out;
  assert.match(list, /STATUS\s+PROGRESS\s+RULES SCORE\s+GATE\s+CREATED/);
  assert.match(list, /ev1 .*done\s+48 of 48 runs, \$1\.32 spent\s+60% \(−39\.2 points, proven worse\)\s+FAIL\s+2026-/);
  assert.match(list, /ev2 .*could not measure\s+48 of 48 runs, \$1\.32 spent\s+-\s+-\s+2026-/);
}));

test("a first version's trial has its score without a change, no Gate, and exit 0", () => withApi(async (api) => {
  const final = { ...EVAL, status: "done", baseline: { kind: "none" }, candidate: { version: 1 }, summary: {}, result: RESULT({ score: { previous: null, new: 83 }, changePoints: null, proven: null }) };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: final })
    .on("GET /v2/orgs/acme/evals/ev1", { json: final });
  const result = await runCli(["eval", "db-migrations", "--limit", "2", "--runs", "1", "--wait"], { api, configDir: signedIn().with(api.url) });
  assert.equal(result.code, 0, result.err);
  assert.match(result.out, /^Rules score: 83% \(db-migrations without skill → v1 on shop\)$/m);
  assert.doesNotMatch(result.out, /Gate|points/);
}));

test("eval --wait: an eval that ends in error or could not measure is exit 4; a finished one is 0", () => withApi(async (api) => {
  let final: Record<string, unknown> = { status: "error", stopped: null };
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
  final = { status: "done", result: null, stopped: { reasons: ["No run was valid."] } };
  const none = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(none.code, 4, none.err);
  assert.match(none.out, /The eval could not measure: No run was valid\./);
  final = { status: "done", result: RESULT() };
  const ok = await runCli(["eval", "db-migrations", "--wait", "--json"], { api, configDir: dir });
  assert.equal(ok.code, 0, ok.err);
  assert.deepEqual(JSON.parse(ok.out).result, RESULT());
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
  const shown = warning.replace("pack 3 was", "the tasks were"); // stored before 26 Dec 2026, printed in the words of today
  const next = "Make the pack again on the current commit.";
  const estimate = { usd: 1, perRunUsd: 0.15, basis: "project", tasks: 1, runs: 3, totalRuns: 6, tasksUsd: 0, budgetUsd: 5, monthLeftUsd: 40, fitsTasks: null, warnings: [] };
  const final = { status: "error", taskWarnings: [warning], stopped: { reasons: ["pack: The project's dependencies changed since pack ef was made on commit 9597d3a: package.json."], next: { kind: "taskSet", text: next } } };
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

test("eval --skip-without-skill sends withoutSkill: false and the dry run says what it saves; against no skill it is refused before anything is sent", () => withApi(async (api) => {
  const bodies: unknown[] = [];
  const estimate = { usd: 2.4, perRunUsd: 0.05, basis: "project", tasks: 8, runs: 3, totalRuns: 48, tasksUsd: 0, budgetUsd: 5, monthLeftUsd: 40, fitsTasks: 8, warnings: [], withoutSkill: { runs: 24, reusedRuns: 0, usd: 0.6, readUsd: 0.1, off: true } };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", (r) => { bodies.push(r.json); return { status: 202, json: { ...EVAL, id: "", estimateUsd: 2.4, budgetUsd: 5, estimate } }; });
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--dry-run", "--skip-without-skill"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /the runs without the skill left out \(about \$0\.70 less\)/);
  const none = await runCli(["eval", "db-migrations", "--against", "none", "--skip-without-skill"], { api, configDir: dir });
  assert.equal(none.code, 3);
  assert.match(none.err, /--skip-without-skill does not go with --against none: the runs without the skill are what the version is compared with/);
  assert.deepEqual(bodies, [{ dryRun: true, withoutSkill: false }]);
}));

test("eval --wait: a paused eval is exit 4 and says how to resume; eval resume sends the budget and follows it to the end", () => withApi(async (api) => {
  let final: Record<string, unknown> = { status: "paused", resume: {}, pauseReason: "budget", stopped: { reasons: ["Paused: the LLM budget ran out after 4 of 12 runs"] } };
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("POST /v2/orgs/acme/evals/ev1/resume", (r) => ({ status: 202, json: { ...EVAL, status: "queued", resumes: 1, echo: r.json } }))
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 9\nevent: done\ndata: ${sseEval(final)}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, ...final } }));
  const dir = signedIn().with(api.url);
  const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(r.code, 4, r.err);
  assert.match(r.out, /The eval paused\. It has no Rules score until it is resumed\./);
  assert.match(r.out, /orcanaut eval resume ev1/);

  const bad = await runCli(["eval", "resume", "ev1", "--budget", "-1"], { api, configDir: dir });
  assert.equal(bad.code, 3);
  assert.equal(api.find("POST /v2/orgs/acme/evals/ev1/resume").length, 0);

  const quick = await runCli(["eval", "resume", "ev1", "--budget", "3"], { api, configDir: dir });
  assert.equal(quick.code, 0, quick.err);
  assert.deepEqual(api.find("POST /v2/orgs/acme/evals/ev1/resume")[0]!.json, { budget: 3 });
  assert.match(quick.out, /Eval ev1 queued again \(resume 1\)/);

  // paused in the last step: the score is complete, the eval is not
  final = { ...final, result: RESULT() };
  const late = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(late.code, 4, late.err);
  assert.match(late.out, /paused in the last step\. The Rules score is complete\.\nRules score: 99% → 60%/);

  final = { status: "done", result: RESULT() };
  const done = await runCli(["eval", "resume", "ev1", "--wait"], { api, configDir: dir });
  assert.equal(done.code, 0, done.err);
  assert.deepEqual(api.find("POST /v2/orgs/acme/evals/ev1/resume")[1]!.json, {});
  assert.match(done.out, /^Rules score: 99% → 60%/m);

  const json = await runCli(["eval", "resume", "ev1", "--wait", "--json"], { api, configDir: dir });
  assert.equal(json.code, 0, json.err);
  assert.deepEqual(JSON.parse(json.out), { ...EVAL, ...final });
}));

test("eval --wait: paused, error and cancelled are exit 4, each with its own words", () => withApi(async (api) => {
  let final: Record<string, unknown> = {};
  api.on("POST /v2/orgs/acme/skills/db-migrations/evals", { status: 202, json: EVAL })
    .on("GET /v2/orgs/acme/evals/ev1/events", (_r, res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(`id: 9\nevent: done\ndata: ${sseEval(final)}\n\n`);
    })
    .on("GET /v2/orgs/acme/evals/ev1", () => ({ json: { ...EVAL, ...final } }));
  const dir = signedIn().with(api.url);
  final = { status: "paused", resume: {}, stopped: { reasons: ["Paused: the LLM budget ran out after 4 of 12 runs"] } };
  const paused = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
  assert.equal(paused.code, 4, paused.err);
  assert.match(paused.out, /ran out after 4 of 12 runs\nContinue it: orcanaut eval resume ev1/);
  assert.doesNotMatch(paused.out, /INCONCLUSIVE|Verdict|Gate/);
  for (const end of [{ status: "error", stopped: { reasons: ["x"] } }, { status: "cancelled", stopped: null }]) {
    final = end;
    const r = await runCli(["eval", "db-migrations", "--wait"], { api, configDir: dir });
    assert.equal(r.code, 4, end.status);
    assert.doesNotMatch(r.out, /eval resume/);
  }
  // ended by the infrastructure, not by the skill or the input: its finished runs are kept, so it can be continued
  final = { status: "error", resume: {}, stopped: { reasons: ["infra: cannot store the report: HTTP 503"] }, phases: [{ id: "execute", status: "done", done: 12, total: 12 }] };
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
  for (const o of [["--version", "v3"], ["--against", "v2"], ["--limit", "2"], ["--tasks", "t1"], ["--runs", "3"], ["--harness", "codex"], ["--model", "m"], ["--fresh"], ["--skill-start", "natural"]]) {
    const x = await runCli(["eval", "resume", "ev1", ...o], { api, configDir: dir });
    assert.equal(x.code, 3, o[0]);
    assert.ok(x.err.includes(`${o[0]} does not go with eval resume`), x.err);
  }
  assert.equal(api.requests.length, n);
}));

test("eval resume --skip-without-skill sends withoutSkill: false, also on a dry run", () => withApi(async (api) => {
  api.on("POST /v2/orgs/acme/evals/ev1/resume", { status: 202, json: { ...EVAL, status: "queued", resumes: 1 } });
  const dir = signedIn().with(api.url);
  for (const more of [[], ["--dry-run"]]) assert.equal((await runCli(["eval", "resume", "ev1", "--budget", "3.5", "--skip-without-skill", ...more], { api, configDir: dir })).code, 0);
  assert.deepEqual(api.requests.map((x) => x.json), [{ budget: 3.5, withoutSkill: false }, { budget: 3.5, withoutSkill: false, dryRun: true }]);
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
const ESTIMATE = { tasks: 5, complexity: "simple", lowUsd: 1.45, highUsd: 10.55, basis: "default", budgetUsd: 10.55, maxBudgetUsd: 30 };

test("tasks generate: in the help, the commands for tasks written by hand are not; the estimate comes first and its limit goes along; the steps, a skipped one too, are shown", () => withApi(async (api) => {
  const made = { ...PACK, id: "pk2", number: 2 };
  api.on(GENERATE, (r) => (r.json as { dryRun?: boolean }).dryRun ? { status: 202, json: { dryRun: true, estimate: ESTIMATE } }
    : { status: 202, json: { ...PACK, id: "pk2", number: 2, status: "queued", current: false, commit: null, sha256: null, taskCount: null } })
    .on("GET /v2/orgs/acme/task-sets/pk2/events", (_r, res) => {
      const steps = (write: object, checks: string) => JSON.stringify({ phase: "taskSet", step: "writing", message: "Write Task", steps: [
        { id: "exploreRepository", status: "skipped" }, { id: "planTasks", status: "done" }, { id: "writeTask", ...write }, { id: "confirmTasks", status: checks }] });
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`id: 1\nevent: progress\ndata: ${steps({ status: "running", done: 1, of: 7 }, "waiting")}\n\n`);
      res.write(`id: 2\nevent: progress\ndata: ${steps({ status: "done" }, "done")}\n\n`);
      res.end(`id: 3\nevent: done\ndata: ${JSON.stringify(made)}\n\n`);
    })
    .on("GET /v2/orgs/acme/task-sets/pk2", { json: made });
  const dir = signedIn().with(api.url);
  const help = (await runCli(["tasks", "--help"], { api, configDir: dir })).out;
  assert.match(help, /generate/);
  assert.doesNotMatch(help, /^  (instructions|pull|spec|validate|push)\b/m);

  const args = ["tasks", "generate", "db-migrations", "--count", "5", "--complexity", "simple"];
  const dry = await runCli([...args, "--dry-run"], { api, configDir: dir });
  assert.equal(dry.code, 0, dry.err);
  assert.equal(dry.out.trim(), "Estimate: $1.45 to $10.55, at most $10.55 (5 tasks, simple)");
  assert.deepEqual(api.find(GENERATE).map((r) => r.json), [{ count: 5, complexity: "simple", dryRun: true }]);

  const start = await runCli(args, { api, configDir: dir });
  assert.equal(start.code, 0, start.err);
  assert.match(start.err, /Estimate: \$1\.45 to \$10\.55/);
  assert.match(start.out, /Generation run pk2 for db-migrations on project shop is queued\. Evals use its tasks once it is done\.[^]*Follow it: orcanaut tasks runs db-migrations/);
  assert.deepEqual(api.find(GENERATE).at(-1)!.json, { count: 5, complexity: "simple", budget: 10.55 });

  const wait = await runCli([...args, "--wait"], { api, configDir: dir });
  assert.equal(wait.code, 0, wait.err);
  assert.match(wait.err, /\[1\/4\] Explore Repository  skipped\n\[2\/4\] Plan Tasks  done\n\[3\/4\] Write Task  1\/7\n\[3\/4\] Write Task  done\n\[4\/4\] Confirm Tasks  done/);
  assert.match(wait.out, /Generation run pk2 is done: db-migrations has 2 tasks, \$1\.20 spent$/m);
  assert.doesNotMatch(wait.out, /rule/);
}));

test("tasks written elsewhere cannot be added: push, pull, validate and spec are not commands", () => withApi(async (api) => {
  for (const sub of ["push", "pull", "validate", "spec", "instructions"]) {
    const r = await runCli(["tasks", sub, "x"], { api, configDir: signedIn().with(api.url) });
    assert.equal(r.code, 3, sub);
    assert.match(r.err, new RegExp(`unknown command '${sub}'`));
  }
  assert.equal(api.requests.length, 0);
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
    [409, "tasks_required", "Orcanaut does not make tasks. Tasks cannot be added now"]] as const) {
    const before = api.find(GENERATE).length;
    api.on(GENERATE, () => apiError(status, code, message));
    const r = await runCli(["tasks", "generate", "db-migrations"], { api, configDir: dir });
    assert.notEqual(r.code, 0);
    assert.ok(r.err.includes(message), r.err);
    assert.equal(api.find(GENERATE).length, before + 1); // the estimate only
  }
}));

test("tasks generate of a plugin: a run per skill, or one part; --json is the API's answer", () => withApi(async (api) => {
  const part = { ...PACK, id: "pa", number: 2, part: "beta", skill: "kit", status: "queued", taskCount: null };
  api.on("POST /v2/orgs/acme/skills/kit/task-sets", (r) => (r.json as { dryRun?: boolean }).dryRun
    ? { status: 202, json: { dryRun: true, estimate: { ...ESTIMATE, parts: ["alpha", "beta"] } } }
    : { status: 202, json: { kind: "plugin", taskSets: [part], unchanged: [] } });
  const dir = signedIn().with(api.url);
  const r = await runCli(["tasks", "generate", "kit", "--part", "beta"], { api, configDir: dir });
  assert.equal(r.code, 0, r.err);
  assert.match(r.err, /at most \$10\.55 \(5 tasks per skill, simple, for alpha, beta\)/);
  assert.match(r.out, /Generation run pa for skill beta of kit on project shop is queued\./);
  assert.deepEqual(api.find("POST /v2/orgs/acme/skills/kit/task-sets").at(-1)!.json, { part: "beta", budget: 10.55 });
  assert.equal(JSON.parse((await runCli(["tasks", "generate", "kit", "--json"], { api, configDir: dir })).out).taskSets[0].id, "pa");
}));

test("eval --tasks: exactly these tasks, once each, also fewer runs; not with --limit, no empty name, before any request", () => withApi(async (api) => {
  const at = "POST /v2/orgs/acme/skills/db-migrations/evals";
  api.on(at, { status: 202, json: EVAL });
  const dir = signedIn().with(api.url);
  for (const [args, why] of [[["--tasks", "t1", "--limit", "2"], /--tasks does not go with --limit/], [["--tasks", "t1,,t2"], /none of them empty/]] as const) {
    const bad = await runCli(["eval", "db-migrations", ...args], { api, configDir: dir });
    assert.equal(bad.code, 3);
    assert.match(bad.err, why);
  }
  assert.equal(api.requests.length, 0);
  const ok = await runCli(["eval", "db-migrations", "--tasks", "t1, t2,t1", "--runs", "1", "--dry-run"], { api, configDir: dir });
  assert.equal(ok.code, 0, ok.err);
  assert.deepEqual(api.find(at)[0]!.json, { tasks: ["t1", "t2"], runs: 1, dryRun: true });
}));

test("tasks archive and restore: several at once, how many tasks new evals run; an empty name asks nothing; tasks list --archived lists them", () => withApi(async (api) => {
  const old = { id: "old-one", title: "Rename a column", part: null, archivedAt: "2026-12-30T10:00:00Z", archivedBy: "me", taskSet: { id: "pk1", number: 1 } };
  const at = "/v2/orgs/acme/skills/db-migrations/tasks";
  api.on(`POST ${at}/archive`, (r) => ({ json: { tasks: (r.json as { tasks: string[] }).tasks.map((id) => ({ id, part: null })), taskSets: [{ ...PACK, id: "pk2", number: 2, taskCount: 1 }], archived: [old] } }))
    .on(`POST ${at}/restore`, { json: { tasks: [{ id: "old-one", part: "alpha" }], taskSets: [{ ...PACK, id: "pk3", number: 3, part: "alpha" }], archived: [] } })
    .on(`GET ${at}`, { json: { project: "shop", current: PACK, inProgress: null, archived: [old] } });
  const opts = { api, configDir: signedIn().with(api.url) };
  const r = await runCli(["tasks", "archive", "old-one", "t9", "old-one", "--skill", "db-migrations"], opts);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(api.find(`POST ${at}/archive`)[0]!.json, { tasks: ["old-one", "t9"] });
  assert.match(r.out, /Archived 2 tasks: old-one, t9\nNew evals run 1 task\. Earlier evals keep their tasks\./);
  const back = await runCli(["tasks", "restore", "old-one", "--skill", "db-migrations", "--part", "alpha"], opts);
  assert.deepEqual(api.find(`POST ${at}/restore`)[0]!.json, { tasks: ["old-one"], part: "alpha" });
  assert.match(back.out, /Restored 1 task: old-one\nNew evals run 2 tasks of alpha\./);
  assert.match((await runCli(["tasks", "list", "db-migrations", "--archived"], opts)).out, /1 archived task of db-migrations, not in new evals:[^]*Rename a column\s+2026-12-30 10:00\s+old-one/);
  assert.deepEqual(JSON.parse((await runCli(["tasks", "list", "db-migrations", "--archived", "--json"], opts)).out), [{ id: "old-one", title: "Rename a column", part: null, archivedAt: "2026-12-30T10:00:00Z" }]);
  assert.doesNotMatch((await runCli(["tasks", "list", "db-migrations"], opts)).out, /archived|Rename a column/i);
  const n = api.requests.length;
  for (const args of [["", "--skill", "x"], ["a", "--skill", ""], ["a", "--skill", "x", "--part", " "], ["a"]]) assert.equal((await runCli(["tasks", "archive", ...args], opts)).code, 3, JSON.stringify(args));
  assert.equal(api.requests.length, n);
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

test("tasks list: the tasks by title with their ID, nothing of a set; a run not done yet; a skill without tasks", () => withApi(async (api) => {
  const title = "Make resetOptionValues() clear every option value with source 'default' and keep the ones set on the command line";
  let cur: unknown = { ...PACK, tasks: [...PACK.tasks, { id: "t3", title }] }, inProgress: unknown = null;
  api.on("GET /v2/orgs/acme/skills/db-migrations/tasks", () => ({ json: { project: "shop", current: cur, inProgress, archived: [] } }));
  const opts = { api, configDir: signedIn().with(api.url) }, args = ["tasks", "list", "db-migrations"];
  const list = await runCli(args, opts);
  assert.equal(list.code, 0, list.err);
  assert.match(list.out, /^3 tasks of db-migrations on project shop:\nTITLE\s+ID\nAdd a column\s+t1\nRename a table\s+t2\nMake resetOptionValues\(\) clear every option value with sour…\s+t3\n*$/);
  assert.deepEqual(JSON.parse((await runCli([...args, "--json"], opts)).out), [{ id: "t1", title: "Add a column", part: null }, { id: "t2", title: "Rename a table", part: null }, { id: "t3", title, part: null }]);
  assert.match((await runCli([...args, "--archived"], opts)).out, /db-migrations has no archived tasks\./);
  cur = null; inProgress = { ...PACK, id: "pk2", status: "generating" };
  const none = await runCli(args, opts);
  assert.match(none.out, /db-migrations has no tasks yet\. Generate them, with credits: orcanaut tasks generate db-migrations\nA generation run is not done yet: orcanaut tasks runs db-migrations/);
  const n = api.requests.length;
  // the skill is written as in tasks generate, with no second way; `show` is for one task
  for (const bad of [["tasks", "list"], ["tasks", "list", "--skill", "db-migrations"], ["tasks", "show", "--skill", "db-migrations"]]) assert.equal((await runCli(bad, opts)).code, 3, bad.join(" "));
  assert.equal(api.requests.length, n);
}));

test("tasks list of a plugin: the skill beside each task, skills without tasks, pushed tasks whose check failed", () => withApi(async (api) => {
  const part = (name: string, id: string) => ({ part: name, inProgress: null, current: { ...PACK, part: name, tasks: [{ id, title: `Title ${id}` }] } });
  api.on("GET /v2/orgs/acme/skills/kit/tasks", { json: { project: "shop", current: null, inProgress: null, parts: [part("alpha", "a1"), part("beta", "b1"), { part: "gamma", current: null, inProgress: null, failed: { ...PACK, source: "pushed", status: "error" } }] } });
  const opts = { api, configDir: signedIn().with(api.url) };
  const r = await runCli(["tasks", "list", "kit"], opts);
  assert.match(r.out, /2 tasks of kit on project shop:\nTITLE\s+SKILL\s+ID\nTitle a1\s+alpha\s+a1\nTitle b1\s+beta\s+b1\nSkills without tasks: gamma\nNewer tasks of gamma pushed from the CLI failed their check; evals do not use them\./);
  assert.deepEqual(JSON.parse((await runCli(["tasks", "list", "kit", "--json"], opts)).out).map((t: { part: string }) => t.part), ["alpha", "beta"]);
}));

const RUN = { id: "pk2", part: null, state: "done", asked: 20, added: 20, steps: [], pauseReason: null, resumeUntil: null, resumable: false, error: null, costUsd: 1.2, limitUsd: 5, evalId: null, createdBy: "me", createdAt: "2026-12-30T09:00:00Z", startedAt: null, finishedAt: null };
const RUNS = "GET /v2/orgs/acme/skills/db-migrations/generation-runs";
test("tasks runs: state, tasks added, cost, start and ID on every page; the steps of one that works; --json is the API's runs", () => withApi(async (api) => {
  const works = { ...RUN, id: "pk3", state: "running", asked: 5, added: 0, costUsd: null, steps: [{ id: "exploreRepository", status: "skipped" }, { id: "planTasks", status: "done" }, { id: "writeTask", status: "running", done: 1, of: 5 }, { id: "confirmTasks", status: "waiting" }] };
  const old = { ...RUN, id: "pk1", state: "failed", added: 0, error: "An old failure" };
  api.on(RUNS, (r) => ({ json: r.query.get("cursor") === "older" ? { items: [{ ...RUN, added: 18 }, old], nextCursor: null } : { items: [works], nextCursor: "older" } }));
  const opts = { api, configDir: signedIn().with(api.url) };
  const r = await runCli(["tasks", "runs", "db-migrations"], opts);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^STATE\s+TASKS ADDED\s+COST\s+STARTED\s+ID\nrunning\s+0 of 5\s+-\s+2026-12-30 09:00\s+pk3\ndone\s+18 of 20\s+\$1\.20\s+2026-12-30 09:00\s+pk2\nfailed\s+0 of 20\s+\$1\.20\s+2026-12-30 09:00\s+pk1\n/);
  assert.match(r.out, /\[3\/4\] Write Task  1\/5/);
  assert.doesNotMatch(r.out, /old failure/);
  assert.deepEqual(JSON.parse((await runCli(["tasks", "runs", "db-migrations", "--json"], opts)).out).map((x: { id: string }) => x.id), ["pk3", "pk2", "pk1"]);
  api.on(RUNS, { json: { items: [old], nextCursor: null } });
  assert.match((await runCli(["tasks", "runs", "db-migrations"], opts)).out, /Generation run pk1 failed: An old failure/);
  api.on(RUNS, { json: { items: [{ ...RUN, part: "alpha" }], nextCursor: null } });
  assert.match((await runCli(["tasks", "runs", "db-migrations"], opts)).out, /SKILL\s+COST[^]*done\s+20\s+alpha/);
  api.on(RUNS, { json: { items: [], nextCursor: null } });
  assert.match((await runCli(["tasks", "runs", "db-migrations"], opts)).out, /has no generation runs yet/);
}));

test("no command says task set: the help of the CLI, of tasks and of its commands", () => withApi(async (api) => {
  const opts = { api, configDir: signedIn().with(api.url) };
  for (const args of [["--help"], ["tasks", "--help"], ["eval", "--help"], ...["list", "runs", "show", "archive", "restore", "generate", "cancel", "resume"].map((c) => ["tasks", c, "--help"])]) {
    assert.doesNotMatch((await runCli(args, opts)).out, /task sets?\b|\bset of tasks|numbered set/i, args.join(" "));
  }
}));

test("status: a finished eval shows no stale progress message", () => withApi(async (api) => {
  const done = { ...EVAL, status: "done", progress: { phase: "report", tasksDone: 2, tasksTotal: 2, spentUsd: 0.23, message: "Storing the report" }, result: RESULT({ changePoints: 0.2, proven: null }) };
  api.on("GET /v2/orgs/acme/evals/ev1", { json: done })
    .on("GET /v2/orgs/acme/skills/db-migrations/evals", { json: { items: [done], nextCursor: null } });
  const dir = signedIn().with(api.url);
  const one = await runCli(["status", "--eval", "ev1"], { api, configDir: dir });
  assert.match(one.out, /^Status: done \(2 of 2 runs, \$0\.23 spent\)$/m);
  assert.doesNotMatch(one.out, /Storing the report/);
  const list = await runCli(["status", "db-migrations"], { api, configDir: dir });
  assert.doesNotMatch(list.out, /Storing the report/);
  assert.match(list.out, /60% \(\+0\.2 points, not proven\)\s+-\s+\d{4}-/);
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
  assert.match(one.out, /^\[1\/4\] Prepare  reused tasks · cached \(done, 2m 05s\)$/m);
  assert.match(one.out, /^\[2\/4\] Execute  31\/48 \(v2 15\/24, v3 16\/24\)$/m);
  assert.match(one.out, /^\[4\/4\] Results  \(waiting\)$/m);
  const list = await runCli(["status", "db-migrations"], { api, configDir: dir });
  assert.match(list.out, /running\s+2\/4 Execute 31\/48/);
  withPhases = false;
  const old = await runCli(["status", "--eval", "ev1"], { api, configDir: dir });
  assert.doesNotMatch(old.out, /\[1\/4\]/);
}));

test("report: latest finished eval of a version; text and --json", () => withApi(async (api) => {
  const report = {
    schema: "orcanaut.report/v1", id: "r1", versions: { compared: "db-migrations v2 (previous) → v3 (new)", baseline: { label: "v2" }, candidate: { label: "v3" } },
    ruleTests: { version: 6, rows: [] }, result: null,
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
  assert.match(r.out, /^Rules score: No rule tested$/m);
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
    [["pack", "generate", "x", "--wait"], "generate"], [["pack", "show", "--help"], "show"], [["--org", "acme", "pack", "resume", "p1", "--budget", "2"], "resume"],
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
    const flags = ["--version", "--against", "--limit", "--tasks", "--runs", "--model", "--harness", "--skill-start", "--budget", "--timeout", "--org"];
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

test("tasks resume of tasks Orcanaut writes: the rest is estimated first when asked; a paused run says why", () => withApi(async (api) => {
  const configDir = signedIn().with(api.url), path = "POST /v2/orgs/acme/task-sets/pk2/resume";
  api.on(path, (r) => (r.json as { dryRun?: boolean }).dryRun ? { json: { dryRun: true, estimate: { tasks: 12, finished: 10, lowUsd: 1.2, highUsd: 6, basis: "default", budgetUsd: 6, maxBudgetUsd: 30 } } } : { status: 202, json: { ...PACK, id: "pk2", status: "queued" } });
  const dry = await runCli(["tasks", "resume", "pk2", "--dry-run"], { api, configDir });
  assert.equal(dry.out.trim(), "Estimate of the rest: $1.20 to $6.00, at most $6.00 (10 of 22 tasks finished)", dry.err);
  assert.deepEqual(api.find(path).map((r) => r.json), [{ dryRun: true }]);
  assert.match((await runCli(["tasks", "resume", "--help"], { api, configDir })).out, /dry-run/);
  for (const [more, why] of [[{ pauseReason: "budget" }, /Generation run pk2 paused: its limit is used up\. Continue: orcanaut tasks resume pk2 \[--budget <usd>\]/],
    [{ pauseReason: "failed", error: "Stopped after 10 of 22: the model did not answer." }, /Generation run pk2 paused: Stopped after 10 of 22: the model did not answer\. Continue:/]] as const) {
    api.on(RUNS, { json: { items: [{ ...RUN, state: "paused", ...more }], nextCursor: null } });
    assert.match((await runCli(["tasks", "runs", "db-migrations"], { api, configDir })).out, why);
  }
}));

test("until when a paused eval or paused tasks can be resumed is said; when it is over no command is offered, and the API's refusal is printed", () => withApi(async (api) => {
  const configDir = signedIn().with(api.url), day = (n: number) => new Date(Date.now() + n * 24 * 3600_000).toISOString();
  const show = async (resumeUntil: string) => {
    api.on(RUNS, { json: { items: [{ ...RUN, state: "paused", pauseReason: "budget", resumeUntil }], nextCursor: null } });
    return (await runCli(["tasks", "runs", "db-migrations"], { api, configDir })).out;
  };
  const ahead = day(3), over = day(-3);
  assert.ok((await show(ahead)).includes(`Continue (until ${ahead.slice(0, 10)}): orcanaut tasks resume pk2`));
  const late = await show(over);
  assert.ok(late.includes(`It could be resumed until ${over.slice(0, 10)}. Stop permanently: orcanaut tasks cancel pk2`));
  assert.doesNotMatch(late, /tasks resume/);
  const why = "The eval stopped on 2026-12-01 and could be resumed for 29 days; start a new eval";
  api.on("POST /v2/orgs/acme/evals/ev1/resume", apiError(409, "conflict", why));
  const r = await runCli(["eval", "resume", "ev1"], { api, configDir });
  assert.equal(r.code, 3);
  assert.ok(r.err.includes(why));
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

test("tasks runs directs a paused run to its eval or its standalone actions", () => withApi(async (api) => {
  const p = { ...RUN, id: "p1", state: "paused", evalId: null as string | null };
  api.on(RUNS, () => ({ json: { items: [p], nextCursor: null } }));
  const read = async () => (await runCli(["tasks", "runs", "db-migrations"], { api, configDir: signedIn().with(api.url) })).out;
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
  for (const old of ["--confirm", "--max-cost", "--pack"]) assert.equal((await runCli(["eval", "shell", old, "1"], opts)).code, 3, old);
  assert.equal(api.requests.length, 0);
  const help = (await runCli(["eval", "--help"], opts)).out;
  assert.match(help, /eval \[options\] <skill> \[id\]/);
  assert.doesNotMatch(help, /verify|--confirm|--max-cost|--pack\b|^Commands:/im);
}));

test("status of an earlier re-verification still shows its original, spend, gate and warning; the original points back", () => withApi(async api => {
  const opts = { api, configDir: signedIn().with(api.url) };
  const final = { ...EVAL, reverify, status: "done", stopped: null, summary: { reliability, conclusion: { headline: "New result" } } };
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
    .on("GET /v2/orgs/acme/evals/ev1", { json: { ...EVAL, reverify, status: "paused", pauseReason: "budget", stopped: { reasons: [why] }, summary: null } });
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
