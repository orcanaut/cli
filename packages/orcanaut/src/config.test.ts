import { test } from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { join } from "node:path";
import { apiUrl, configDir, findToken, Store } from "./config.js";
import { tempDir } from "./test/fake-api.js";

test("config folder: override, XDG, home, Windows", () => {
  assert.equal(configDir({ ORCANAUT_CONFIG_DIR: "/x" }), "/x");
  assert.equal(configDir({ XDG_CONFIG_HOME: "/xdg", HOME: "/h" }, "linux"), join("/xdg", "orcanaut"));
  assert.equal(configDir({ HOME: "/h" }, "darwin"), join("/h", ".config", "orcanaut"));
  assert.equal(configDir({ APPDATA: "C:\\AppData" }, "win32"), join("C:\\AppData", "orcanaut"));
  assert.equal(apiUrl({}), "https://api.orcanaut.com");
  assert.equal(apiUrl({ ORCANAUT_API_URL: "http://localhost:8787/" }), "http://localhost:8787");
});

test("credentials are written with mode 0600", { skip: process.platform === "win32" }, () => {
  const s = new Store(join(tempDir(), "orcanaut"));
  s.saveCredentials({ token: "orc_u_secret", apiUrl: "https://api.orcanaut.com" });
  assert.equal(statSync(join(s.dir, "credentials.json")).mode & 0o777, 0o600);
  assert.equal(s.credentials()?.token, "orc_u_secret");
  assert.equal(s.deleteCredentials(), true);
  assert.equal(s.credentials(), undefined);
});

test("ORCANAUT_TOKEN wins; a stored token is only used for its API", () => {
  const s = new Store(tempDir());
  s.saveCredentials({ token: "orc_u_stored", apiUrl: "https://api.orcanaut.com" });
  assert.deepEqual(findToken({ ORCANAUT_TOKEN: "orc_ci" }, s, "https://api.orcanaut.com"), { value: "orc_ci", source: "env", kind: "api" });
  assert.deepEqual(findToken({}, s, "https://api.orcanaut.com"), { value: "orc_u_stored", source: "login", kind: "user" });
  assert.equal(findToken({}, s, "http://localhost:8787"), undefined);
});
