import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PROJECT_SETTINGS_SCHEMA as schema } from "./settings-schema-bundled.js";
import { unitAt, withUnit } from "./settings-schema.js";

test("the bundled schema is v3 and the same file the docs site publishes", () => {
  assert.equal(schema.$id, "https://docs.orcanaut.com/schemas/project-settings-v3.json");
  assert.equal(schema["x-orcanaut-settings-version"], 3);
  const site = JSON.parse(readFileSync(new URL("../../../site/public/schemas/project-settings-v3.json", import.meta.url), "utf8"));
  assert.deepEqual(site, schema);
  // the name the schema had for a day (18 Dec 2026) redirects to v1
  const redirects = readFileSync(new URL("../../../site/public/_redirects", import.meta.url), "utf8");
  assert.match(redirects, /^\/schemas\/project-settings-v2\.json \/schemas\/project-settings-v1\.json 301$/m);
});

test("a value is printed with its unit from the schema, also under a skill's name", () => {
  const shown = (key: string, v: unknown) => withUnit(v, unitAt(key.split(".")));
  assert.equal(shown("environment.resources.memory", 4), "4 GB");
  assert.equal(shown("gate.rulesScore.maxDrop", 20), "20%");
  assert.equal(shown("taskSets.budget", 5), "$5");
  assert.equal(shown("taskSets.shop.calibration.min", 10), "10%");
  assert.equal(shown("runs", 3), "3");
  assert.equal(shown("tests.install", "npm ci"), "npm ci");
});
