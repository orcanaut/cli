// tasks show, and following a generation run to its end.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Store } from "./config.js";
import { FakeApi, runCli, tempDir } from "./test/fake-api.js";

function signedIn(url: string) {
  const dir = tempDir();
  const s = new Store(dir);
  s.saveCredentials({ token: "orc_u_secret", apiUrl: url });
  s.saveSettings({ org: "acme" });
  return dir;
}

test("tasks show <task>: one task's title and description, with acceptance criteria when it has them, found in a plugin's parts too; an older API's text whole", async () => {
  const api = await new FakeApi().start();
  try {
    const p = (id: string, task: string, part?: string) => ({ id, number: 1, project: "math", skill: "shell-math", source: "pushed", status: "ready", commit: null, sha256: null, taskCount: 1, createdAt: "2026-12-18T10:00:00Z", ...(part ? { part } : {}), tasks: [{ id: task, title: task }] });
    api.on("GET /v2/orgs/acme/skills/shell-math/tasks", { json: { project: "math", current: null, inProgress: null, failed: null,
      parts: [{ part: "one", current: p("p1", "add-fix", "one") }, { part: "two", current: p("p2", "mul", "two") }] } })
      .on("GET /v2/orgs/acme/task-sets/p2/tasks/mul", { json: { pack: { id: "p2" }, webUrl: "https://example.test/t",
        task: { id: "mul", title: "Multiply", difficulty: "easy", instruction: "# Multiply\n\nMake it.", description: "Make it.", acceptanceCriteria: ["2 by 3 is 6.", "0 stays 0."] } } })
      .on("GET /v2/orgs/acme/task-sets/p1/tasks/add-fix", { json: { task: { id: "add-fix", title: "add-fix", instruction: "Make add add." } } });
    const show = (...a: string[]) => runCli(["tasks", "show", ...a, "--skill", "shell-math"], { api, configDir: signedIn(api.url) });
    const r = await show("mul");
    assert.equal(r.code, 0, r.err);
    assert.equal(r.out.trim(), "Multiply\nmul, easy, skill two of shell-math\n\nDescription\n\nMake it.\n\nAcceptance criteria\n\n- 2 by 3 is 6.\n- 0 stays 0.\n\nhttps://example.test/t");
    const older = await show("add-fix");
    assert.match(older.out, /Description\n\nMake add add\.$/m);
    assert.doesNotMatch(older.out, /Acceptance criteria/);
    // a generated task as it is now: no criteria
    api.on("GET /v2/orgs/acme/task-sets/p1/tasks/add-fix", { json: { task: { id: "add-fix", title: "Fix add", instruction: "# Fix add\n\nIt is wrong.\n\nIt adds.", description: "It is wrong.\n\nIt adds.", acceptanceCriteria: [] } } });
    const now = await show("add-fix");
    assert.match(now.out, /^Fix add\n[\s\S]*Description\n\nIt is wrong\.\n\nIt adds\.$/m);
    assert.doesNotMatch(now.out, /Acceptance criteria/);
    assert.equal((JSON.parse((await show("mul", "--json")).out) as { task: { title: string } }).task.title, "Multiply");
    const none = await show("nope");
    assert.equal(none.code, 3);
    assert.match(none.err, /has no task nope; it has add-fix, mul/);
  } finally { await api.stop(); }
});

test("pack wait uses terminal SSE if the final read stalls, and shares the deadline between parts", async () => {
  const api = await new FakeApi().start();
  const ready = { id: "pk1", number: 1, project: "math", skill: "shell-math", source: "generated", status: "ready", commit: "a".repeat(40), sha256: "c".repeat(64), taskCount: 2, createdAt: "2026-12-18T10:00:00Z" };
  const args = ["tasks", "generate", "shell-math", "--wait", "--timeout", "0.001"];
  try {
  for (const plugin of [false, true]) {
    let time = 0, reads = 0, streams = 0;
    const queued = { ...ready, status: "queued" };
    const r = await runCli(args, { api, configDir: signedIn(api.url), deps: {
      now: () => time,
      fetch: async (url, init) => {
        if (init?.method === "POST" && String(init.body).includes("dryRun")) return Response.json({ dryRun: true, estimate: { tasks: 2, complexity: "medium", lowUsd: 1, highUsd: 2, basis: "", budgetUsd: 2, maxBudgetUsd: 30 } });
        if (init?.method === "POST") return Response.json(plugin ? { kind: "plugin", taskSets: [queued, { ...queued, id: "pk2" }] } : queued);
        if (String(url).endsWith("/events")) {
          streams++;
          return new Response("event: done\ndata: " + JSON.stringify(ready) + "\n\n", { headers: { "content-type": "text/event-stream" } });
        }
        reads++;
        if (plugin) { time += 61; return Response.json(ready); }
        return new Promise<Response>((_, reject) => {
          const timer = setTimeout(() => reject(Error("late")), 500);
          init!.signal!.addEventListener("abort", () => { time = 60; clearTimeout(timer); reject(Error("aborted")); });
        });
      },
    } });
    assert.equal(r.code, plugin ? 4 : 0, r.err);
    assert.equal(streams, 1);
    assert.equal(reads, 1);
    assert.ok(time >= 60);
  }
  } finally { await api.stop(); }
});
