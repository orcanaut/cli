import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Store } from "./config.js";
import { bundledSettingsSchema, SETTINGS_SCHEMA_URL, validateSettings } from "./settings-schema.js";
import { FakeApi, runCli, tempDir } from "./test/fake-api.js";

const fixtures = JSON.parse(readFileSync(new URL("../src/test/project-settings.fixtures.json", import.meta.url), "utf8")) as { valid: unknown[]; invalid: unknown[]; zodOnly: unknown[] };
const schema = bundledSettingsSchema();

test("the bundled schema is v3 and the same file the docs site publishes", () => {
  assert.equal(schema.$id, SETTINGS_SCHEMA_URL);
  assert.equal(SETTINGS_SCHEMA_URL, "https://docs.orcanaut.com/schemas/project-settings-v3.json");
  assert.equal(schema["x-orcanaut-settings-version"], 3);
  const site = JSON.parse(readFileSync(new URL("../../../site/public/schemas/project-settings-v3.json", import.meta.url), "utf8"));
  assert.deepEqual(site, schema);
  // the name the schema had for a day (18 Dec 2026) redirects to v1
  const redirects = readFileSync(new URL("../../../site/public/_redirects", import.meta.url), "utf8");
  assert.match(redirects, /^\/schemas\/project-settings-v2\.json \/schemas\/project-settings-v1\.json 301$/m);
});

test("the validator accepts and refuses the API's fixtures as the published JSON Schema does", () => {
  for (const f of fixtures.valid) assert.deepEqual(validateSettings(f, schema), [], `refused ${JSON.stringify(f)}`);
  for (const f of [...fixtures.invalid, ...fixtures.zodOnly]) {
    if (Array.isArray(f)) continue; // the command refuses a non-object before the schema
    assert.notDeepEqual(validateSettings(f, schema), [], `accepted ${JSON.stringify(f)}`);
  }
});

test("unknown keys name the path and the closest valid key, as the API does", () => {
  assert.deepEqual(validateSettings({ tests: { instal: "npm test" } }, schema),
    [{ path: "tests.instal", message: "unknown key; did you mean tests.install?", suggestion: "tests.install" }]);
  assert.equal(validateSettings({ taskSets: { budgetUSD: 3 } }, schema)[0]!.suggestion, "taskSets.budget");
  // renamed keys with a unit in the name: the new key, as the API says
  assert.deepEqual(validateSettings({ gate: { costPerRun: { maxIncreasePct: 20 } } }, schema)[0],
    { path: "gate.costPerRun.maxIncreasePct", message: "unknown key: renamed; use gate.costPerRun.maxIncrease (percent, e.g. 20)", suggestion: "gate.costPerRun.maxIncrease" });
  assert.equal(validateSettings({ taskSets: { "ef-migrations": { targt: 3 } } }, schema)[0]!.suggestion, "taskSets.ef-migrations.target");
  assert.equal(validateSettings({ review: { enabld: false } }, schema)[0]!.suggestion, "review.enabled");
  assert.deepEqual(validateSettings({ runs: 0 }, schema), [{ path: "runs", message: "at least 1" }]);
});

async function withApi(f: (api: FakeApi) => Promise<void>) {
  const api = await new FakeApi().start();
  try { await f(api); } finally { await api.stop(); }
}

test("project settings validate: a file against the API's schema, offline against the bundled one; problems are exit 3", () => withApi(async (api) => {
  api.on("GET /v2/schemas/project-settings", { json: schema });
  const dir = tempDir();
  const file = join(tempDir(), "settings.json");
  writeFileSync(file, JSON.stringify({ $schema: SETTINGS_SCHEMA_URL, tests: { instal: "npm test" }, runs: 0 }));
  const bad = await runCli(["project", "settings", "validate", file], { api, configDir: dir });
  assert.equal(bad.code, 3, bad.err);
  assert.match(bad.out, /2 problems \(schema from the API\):\n {2}tests\.instal: unknown key; did you mean tests\.install\?\n {2}runs: at least 1/);
  assert.equal(api.find("GET /v2/schemas/project-settings")[0]!.headers.authorization, undefined);

  writeFileSync(file, JSON.stringify({ tests: { install: "npm test" } }));
  const ok = await runCli(["project", "settings", "validate", file, "--offline"], { api, configDir: dir });
  assert.equal(ok.code, 0, ok.err);
  assert.match(ok.out, /valid \(project settings https:\/\/docs\.orcanaut\.com\/schemas\/project-settings-v3\.json, schema from bundled with orcanaut/);
  assert.equal(api.find("GET /v2/schemas/project-settings").length, 1);

  const j = await runCli(["project", "settings", "validate", file, "--json"], { api, configDir: dir });
  assert.deepEqual(JSON.parse(j.out), { valid: true, source: file, schema: { id: SETTINGS_SCHEMA_URL, from: "the API" }, issues: [] });

  for (const [data, code] of [[{ packs: { target: 3 } }, 0], [{ packs: {}, taskSets: {} }, 3]] as const) {
    writeFileSync(file, JSON.stringify(data));
    const legacy = await runCli(["project", "settings", "validate", file, "--offline"], { api, configDir: dir });
    assert.equal(legacy.code, code, legacy.out + legacy.err);
  }
  writeFileSync(file, "{ runs: ");
  assert.equal((await runCli(["project", "settings", "validate", file], { api, configDir: dir })).code, 3);
}));

test("project settings validate: without a file, the project's current settings; the API unreachable falls back to the bundled schema", () => withApi(async (api) => {
  api.on("GET /v2/orgs/acme/projects/shop/settings", { json: { tests: { install: "t" }, legacy: 1, version: 5, createdAt: "2026-12-18T00:00:00Z", createdBy: "ana" }, headers: { etag: '"5"' } })
    .on("GET /v2/schemas/project-settings", { status: 503, json: { error: { code: "unavailable", message: "down" } } });
  const dir = tempDir();
  const s = new Store(dir);
  s.saveCredentials({ token: "orc_u_secret", apiUrl: api.url });
  s.saveSettings({ org: "acme" });
  const r = await runCli(["project", "settings", "validate", "--project", "shop"], { api, configDir: dir });
  assert.equal(r.code, 3);
  assert.match(r.err, /using the one bundled/);
  assert.match(r.out, /the settings of shop \(version 5\): 1 problem .*\n {2}legacy: unknown key; valid keys here: \$schema, agent/);
}));

test("skill overrides also check calibration and difficulty", () => {
  for (const part of [{ calibration: { min: 80, max: 20 } }, { calibration: { max: 0.9 } }, { difficulty: { easy: 40, medium: 30, hard: 20 } }]) {
    assert.ok(validateSettings({ taskSets: { shop: part } }, schema).length);
  }
  assert.deepEqual(validateSettings({ taskSets: { shop: { calibration: { min: 0, max: 80 } } } }, schema), []);
});

test("offline gate settings use points and percent, and required rules are a skill's setting", () => withApi(async (api) => {
  const configDir = tempDir();
  const file = join(configDir, "gate.json");
  const check = (gate: object) => {
    writeFileSync(file, JSON.stringify({ gate }));
    return runCli(["project", "settings", "validate", file, "--offline"], { api, configDir });
  };
  const ok = await check({ rulesFollowed: { maxDrop: 10 },
    timePerRun: { maxIncrease: 30 } });
  assert.equal(ok.code, 0, ok.out);
  const bad = await check({ rulesFollowed: { maxDrop: 101 }, costPerRun: { maxIncrease: -1 },
    timePerRun: { maxIncreasePct: 30 }, requiredRules: [{ skill: "db-migrations", ruleId: "R1" }] });
  assert.equal(bad.code, 3, bad.out);
  for (const key of ["rulesFollowed.maxDrop", "costPerRun.maxIncrease", "timePerRun.maxIncreasePct", "requiredRules"]) {
    assert.ok(bad.out.includes(`gate.${key}`), bad.out);
  }
  assert.equal(api.find("GET /v2/schemas/project-settings").length, 0);
}));
