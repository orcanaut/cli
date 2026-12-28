import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { Api, followEvents, SseParser, type SseEvent } from "./api.js";
import { ApiError, ExitError } from "./errors.js";
import { apiError, FakeApi } from "./test/fake-api.js";

const api = (f: FakeApi, token = "orc_u_test") => new Api({ baseUrl: f.url, token, version: "1.2.3", sleep: async () => {} });

test("sends the token, Orcanaut-Client and User-Agent with the version; parses JSON", async () => {
  const f = await new FakeApi().on("GET /v2/me", { json: { user: { githubLogin: "ana" }, orgs: [] } }).start();
  try {
    const me = await api(f).request<{ user: { githubLogin: string } }>("GET", "/v2/me");
    assert.equal(me.user.githubLogin, "ana");
    const r = f.requests[0]!;
    assert.equal(r.headers.authorization, "Bearer orc_u_test");
    assert.equal(r.headers["orcanaut-client"], "cli/1.2.3");
    assert.equal(r.headers["user-agent"], "orcanaut-cli/1.2.3");
  } finally {
    await f.stop();
  }
});

test("error shape → ApiError with code, message, details and exit code", async () => {
  const f = await new FakeApi()
    .on("GET /a", apiError(409, "project_required", "Every skill is in a project"))
    .on("GET /b", apiError(500, "internal", "boom"))
    .on("GET /c", apiError(426, "client_too_old", "orcanaut 1.2.3 is too old; update to 2.0.0 or newer", { minimum: "2.0.0" }))
    .on("GET /d", { status: 418, json: "teapot" })
    .start();
  try {
    await assert.rejects(api(f).request("GET", "/a"), (e: unknown) =>
      e instanceof ApiError && e.apiCode === "project_required" && e.code === 3 && e.message === "Every skill is in a project");
    await assert.rejects(api(f).request("GET", "/b"), (e: unknown) => e instanceof ApiError && e.code === 4);
    await assert.rejects(api(f).request("GET", "/c"), (e: unknown) =>
      e instanceof ApiError && e.code === 3 && /too old.*2\.0\.0 or newer.*npm install -g @orcanaut\/cli@latest/.test(e.message));
    await assert.rejects(api(f).request("GET", "/d"), (e: unknown) => e instanceof ApiError && e.apiCode === "http_418");
  } finally {
    await f.stop();
  }
});

test("GET retries 503; POST without Idempotency-Key does not", async () => {
  let n = 0;
  const f = await new FakeApi()
    .on("GET /flaky", () => (++n < 3 ? { status: 503 } : { json: { ok: true } }))
    .on("POST /once", { status: 503 })
    .start();
  try {
    assert.deepEqual(await api(f).request("GET", "/flaky"), { ok: true });
    assert.equal(n, 3);
    await assert.rejects(api(f).request("POST", "/once"), (e: unknown) => e instanceof ApiError && e.code === 4);
    assert.equal(f.find("POST /once").length, 1);
  } finally {
    await f.stop();
  }
});

test("unreachable API is exit 4; no token is exit 3", async () => {
  const a = new Api({ baseUrl: "http://127.0.0.1:1", token: "orc_u_x", version: "1.0.0", sleep: async () => {} });
  await assert.rejects(a.request("GET", "/v2/me"), (e: unknown) => e instanceof ExitError && e.code === 4 && /Cannot reach/.test(e.message));
  const none = new Api({ baseUrl: "http://127.0.0.1:1", version: "1.0.0" });
  await assert.rejects(none.request("GET", "/v2/me"), (e: unknown) => e instanceof ExitError && e.code === 3 && /orcanaut login/.test(e.message));
});

test("SSE parser: fields, multi-line data, comments, split chunks", () => {
  const p = new SseParser();
  const got: SseEvent[] = [];
  got.push(...p.push(": heartbeat\n\nid: 1\nevent: status\nda"));
  got.push(...p.push("ta: {\"a\":1}\n\nid: 2\r\nevent: progress\r\ndata: x\r\ndata: y\r\n\r\n"));
  assert.deepEqual(got, [
    { id: "1", event: "status", data: "{\"a\":1}" },
    { id: "2", event: "progress", data: "x\ny" },
  ]);
});

test("followEvents resumes with Last-Event-ID after a dropped stream", async () => {
  let calls = 0;
  const f = await new FakeApi().on("GET /events", (r, res) => {
    calls++;
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (calls === 1) {
      res.write("id: 5\nevent: progress\ndata: {}\n\n");
      setTimeout(() => res.destroy(), 50); // drop mid-stream
      return;
    }
    assert.equal(r.headers["last-event-id"], "5");
    res.end("id: 6\nevent: done\ndata: {}\n\n");
  }).start();
  try {
    const seen: string[] = [];
    const reconnects: (string | undefined)[] = [];
    await followEvents(api(f), "/events", {
      onEvent: (e) => {
        seen.push(`${e.id}:${e.event}`);
        return e.event === "done";
      },
      onReconnect: (_n, last) => reconnects.push(last),
    });
    assert.deepEqual(seen, ["5:progress", "6:done"]);
    assert.deepEqual(reconnects, ["5"]);
  } finally {
    await f.stop();
  }
});

test("followEvents stops on a 4xx", async () => {
  const f = await new FakeApi().on("GET /events", apiError(404, "not_found", "Eval x not found")).start();
  try {
    await assert.rejects(followEvents(api(f), "/events", { onEvent: () => true }), (e: unknown) => e instanceof ApiError && e.code === 3);
    assert.equal(f.requests.length, 1);
  } finally {
    await f.stop();
  }
});

/** An API that answers as `handler` does, for the time of `f`. */
async function serve(handler: RequestListener, f: (url: string) => Promise<void>) {
  const server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try { await f(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); } finally { server.closeAllConnections(); server.close(); }
}

test("an API that does not answer, or stops halfway, ends the request: a GET is tried again, a POST is not", { timeout: 10_000 }, async () => {
  const asked: string[] = [];
  await serve((req, res) => {
    asked.push(`${req.method} ${req.url}`);
    if (req.url === "/half") { res.writeHead(200, { "content-type": "application/json" }); res.write("{"); }
  }, async (url) => {
    const a = new Api({ baseUrl: url, token: "orc_u_x", version: "1.0.0", sleep: async () => {}, timeoutMs: 100 });
    const late = (e: unknown) => e instanceof ExitError && e.code === 4 && /Cannot reach .*: no answer in time/.test(e.message);
    await assert.rejects(a.request("GET", "/silent"), late);
    await assert.rejects(a.request("GET", "/half"), late);
    await assert.rejects(a.request("POST", "/silent"), late);
  });
  assert.deepEqual(asked, ["GET /silent", "GET /silent", "GET /silent", "GET /half", "GET /half", "GET /half", "POST /silent"]);
});

test("followEvents opens a stream again that shows no sign of life; heartbeats keep it", { timeout: 10_000 }, async () => {
  let n = 0;
  await serve((_req, res) => {
    n++;
    res.writeHead(200, { "content-type": "text/event-stream" });
    if (n === 1) { res.write("id: 1\nevent: status\ndata: a\n\n"); return; } // then nothing
    let beats = 0;
    const t = setInterval(() => { if (++beats < 6) res.write(": heartbeat\n\n"); else { clearInterval(t); res.write("id: 2\nevent: done\ndata: b\n\n"); } }, 100);
  }, async (url) => {
    const got: string[] = [];
    await followEvents(new Api({ baseUrl: url, token: "orc_u_x", version: "1.0.0", sleep: async () => {} }), "/events", { idleMs: 300, onEvent: (e) => { got.push(e.data); return e.event === "done"; } });
    assert.deepEqual(got, ["a", "b"]);
    assert.equal(n, 2);
  });
});

test("the wait deadline interrupts reconnect and GET retry backoff", async () => {
  for (const stream of [true, false]) {
    const ac = new AbortController();
    const expired = new ExitError(4, "expired");
    const client = new Api({ baseUrl: "https://example.test", token: "fake", version: "1", fetch: async () => {
      setTimeout(() => ac.abort(expired), 10);
      throw Error("offline");
    } });
    const options = { signal: ac.signal, onEvent: () => false };
    const start = Date.now();
    await assert.rejects(stream ? followEvents(client, "/events", options) : client.request("GET", "/", options), expired);
    assert.ok(Date.now() - start < 900);
  }
});

test("pagination returns a complete hundredth page or explicitly refuses a partial list", async () => {
  for (const total of [100, 101]) {
    let calls = 0;
    const client = new Api({ baseUrl: "https://example.test", token: "fake", version: "1",
      fetch: async () => Response.json({ items: [++calls], nextCursor: calls < total ? String(calls) : null }) });
    if (total === 100) assert.equal((await client.all("/task-sets")).length, 100);
    else await assert.rejects(client.all("/task-sets"), /more than 100 pages/);
    assert.equal(calls, 100);
  }
});

test("followEvents keeps UTF-8, CRLF and multiline data across chunks, discards incomplete events on reconnect", async () => {
  const headers: (string | null)[] = [], delays: number[] = [], events: SseEvent[] = [];
  const streams = [
    ": ping\r\nid: 7\r\nevent: progress\r\ndata: č🐋\r\ndata: next\r\n\r\nid: 8\ndata: incomplete",
    ": heartbeat\n\n",
    "id: 9\ndata: complete\n\nevent: done\ndata: end\n\ndata: ignored\n\n",
  ];
  const client = new Api({ baseUrl: "https://example.test", version: "1",
    sleep: async (ms) => { delays.push(ms); },
    fetch: async (_url, init) => {
      headers.push(new Headers(init?.headers).get("last-event-id"));
      const text = streams.shift()!;
      return new Response(new ReadableStream({
        start(controller) {
          for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte));
          controller.close();
        },
      }));
    },
  });
  await followEvents(client, "/events", { onEvent: async (e) => { events.push(e); return e.event === "done"; } });
  assert.deepEqual(headers, [null, "7", "7"]);
  assert.deepEqual(delays, [1000, 2000]);
  assert.deepEqual(events, [
    { id: "7", event: "progress", data: "č🐋\nnext" },
    { id: "9", event: "message", data: "complete" },
    { id: undefined, event: "done", data: "end" },
  ]);
});

test("followEvents aborts an active read with the caller's reason without reconnecting", async () => {
  const ac = new AbortController();
  const reason = new ExitError(4, "deadline");
  let calls = 0;
  const client = new Api({ baseUrl: "https://example.test", version: "1", fetch: async (_url, init) => {
    calls++;
    return new Response(new ReadableStream({
      start(controller) {
        init!.signal!.addEventListener("abort", () => controller.error(new Error("read interrupted")));
        controller.enqueue(new TextEncoder().encode("data: first\n\n"));
      },
    }));
  } });
  await assert.rejects(followEvents(client, "/events", {
    signal: ac.signal, onEvent: () => ac.abort(reason), onReconnect: () => assert.fail("unexpected retry"),
  }), (e) => e === reason);
  assert.equal(calls, 1);
});
