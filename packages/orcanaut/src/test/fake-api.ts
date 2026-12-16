// A fake Orcanaut API on localhost for tests: routes by "METHOD /path", records every request.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "../cli.js";
import type { Deps } from "../context.js";

export interface Recorded {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: IncomingMessage["headers"];
  body: Buffer;
  json?: unknown;
}

export type Reply = { status?: number; json?: unknown; headers?: Record<string, string> };
export type Handler = (r: Recorded, res: ServerResponse) => Reply | void | Promise<Reply | void>;

export const apiError = (status: number, code: string, message: string, details?: Record<string, unknown>): Reply =>
  ({ status, json: { error: { code, message, ...(details ? { details } : {}) } } });

export class FakeApi {
  readonly requests: Recorded[] = [];
  /** Errors thrown by handlers (failed assertions); stop() rethrows the first. */
  readonly failures: unknown[] = [];
  private routes = new Map<string, Handler>();
  private server = createServer((req, res) => void this.handle(req, res));
  url = "";

  on(route: string, h: Handler | Reply): this {
    this.routes.set(route, typeof h === "function" ? h : () => h);
    return this;
  }

  async start(): Promise<this> {
    await new Promise<void>((r) => this.server.listen(0, "127.0.0.1", r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }

  async stop() {
    this.server.closeAllConnections();
    await new Promise<void>((r) => this.server.close(() => r()));
    if (this.failures.length) throw this.failures[0];
  }

  find(route: string): Recorded[] {
    const [m, p] = route.split(" ");
    return this.requests.filter((r) => r.method === m && r.path === p);
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const u = new URL(req.url!, "http://x");
    const body = Buffer.concat(chunks);
    const rec: Recorded = { method: req.method!, path: u.pathname, query: u.searchParams, headers: req.headers, body };
    if ((req.headers["content-type"] ?? "").includes("json") && body.length) rec.json = JSON.parse(body.toString());
    this.requests.push(rec);
    const h = this.routes.get(`${req.method} ${u.pathname}`);
    if (!h) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { code: "not_found", message: `no fake route ${req.method} ${u.pathname}` } }));
      return;
    }
    let r: Reply | void;
    try {
      r = await h(rec, res);
    } catch (e) {
      // A failed assertion in a handler: answer 599 so the client does not hang; the test sees it.
      this.failures.push(e);
      if (!res.headersSent) res.writeHead(599, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { code: "fake_assertion", message: String(e) } }));
      return;
    }
    if (res.headersSent || res.writableEnded) return;
    const reply = r ?? { status: 204 };
    res.writeHead(reply.status ?? 200, { ...(reply.json !== undefined ? { "content-type": "application/json" } : {}), ...reply.headers });
    res.end(reply.json !== undefined ? JSON.stringify(reply.json) : undefined);
  }
}

export interface RunResult { code: number; out: string; err: string }

/** Runs the CLI in-process against the fake API with its own config folder. */
export async function runCli(args: string[], o: { api: FakeApi; env?: NodeJS.ProcessEnv; configDir?: string; deps?: Partial<Deps> }): Promise<RunResult> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(args, {
    env: { ORCANAUT_API_URL: o.api.url, ORCANAUT_CONFIG_DIR: o.configDir ?? tempDir(), ...o.env },
    cwd: tempDir(),
    version: "1.2.3",
    io: { out: (s) => out.push(s), err: (s) => err.push(s) },
    sleep: async () => {},
    openUrl: async () => false,
    interactive: false,
    gitRepo: () => null,
    ...o.deps,
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

export const tempDir = () => mkdtempSync(join(tmpdir(), "orcanaut-test-"));
