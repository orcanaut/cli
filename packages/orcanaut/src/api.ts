// The HTTP client of the Orcanaut API: bearer token, `Orcanaut-Client: cli/<version>`, the
// `{ error: { code, message, details } }` shape turned into ApiError, retries of safe requests and
// the server-sent events of an eval with `Last-Event-ID` resume.
import { setTimeout as delay } from "node:timers/promises";
import { ApiError, EXIT, ExitError } from "./errors.js";

export type Fetch = typeof fetch;

interface ApiOptions {
  baseUrl: string;
  token?: string;
  version: string;
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
  /** How long to wait for an answer (tests); by default TIMEOUT_MS. */
  timeoutMs?: number;
  /** Hint added to 401 errors (where the token came from). */
  unauthenticatedHint?: string;
  /** The hint replaces the API's 401 message ("Sign in first: …"), which is wrong for a CI token. */
  unauthenticatedHintOnly?: boolean;
}

interface RequestOptions {
  signal?: AbortSignal;
  body?: unknown;
  /** Raw body (tarball); `body` is sent as JSON. */
  raw?: Uint8Array;
  headers?: Record<string, string>;
  query?: Record<string, string | number | undefined>;
  /** Sends no Authorization header (device flow). */
  anonymous?: boolean;
  /**
   * Retry on a network error or 502/503/504. GETs retry by default; a POST only when it carries an
   * Idempotency-Key (the server replays the stored response).
   */
  retry?: boolean;
}

const RETRY_STATUS = new Set([502, 503, 504]);
const ATTEMPTS = 3;
/** How long a request may take, its answer included: a read, and a write (an upload over a slow line; the API ends a request after 5 minutes). */
const TIMEOUT_MS = { read: 60_000, write: 310_000 };

export const defaultSleep = async (ms: number, signal?: AbortSignal) => {
  try {
    await delay(ms, undefined, { signal });
  } catch (error) {
    signal?.throwIfAborted();
    throw error;
  }
};

/** Encodes one path segment (names and ids from the user). */
export const seg = (s: string | number) => encodeURIComponent(String(s));

/** Why a request failed: fetch says only "fetch failed" and keeps the reason (unknown host, refused, certificate) in `cause`. */
function reason(e: unknown): string {
  if ((e as Error).name === "TimeoutError") return "no answer in time";
  const { message, cause } = e as Error & { cause?: Error & { code?: string; errors?: Error[] } };
  const why = cause?.message || cause?.errors?.[0]?.message || cause?.code; // several addresses tried: an AggregateError without a message
  return why || message;
}

export class Api {
  readonly baseUrl: string;
  private readonly fetchFn: Fetch;
  private readonly sleep: typeof defaultSleep;

  constructor(readonly o: ApiOptions) {
    this.baseUrl = o.baseUrl.replace(/\/+$/, "");
    this.fetchFn = o.fetch ?? fetch;
    this.sleep = o.sleep ?? defaultSleep;
  }

  get hasToken() {
    return Boolean(this.o.token);
  }

  url(path: string, query?: RequestOptions["query"]): string {
    const u = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) u.searchParams.set(k, String(v));
    return u.toString();
  }

  headers(extra?: Record<string, string>, anonymous = false): Record<string, string> {
    return {
      "orcanaut-client": `cli/${this.o.version}`,
      "user-agent": `orcanaut-cli/${this.o.version}`,
      accept: "application/json",
      ...(this.o.token && !anonymous ? { authorization: `Bearer ${this.o.token}` } : {}),
      ...extra,
    };
  }

  /** Sends a request and returns the parsed JSON (undefined for 204); throws ApiError or ExitError. */
  async request<T>(method: string, path: string, r: RequestOptions = {}): Promise<T> {
    return (await this.send<T>(method, path, r)).data;
  }

  async send<T>(method: string, path: string, r: RequestOptions = {}): Promise<{ status: number; data: T; headers: Headers }> {
    if (!r.anonymous && !this.o.token) throw new ExitError(EXIT.config, "Not signed in: run `orcanaut login` (in CI set ORCANAUT_TOKEN)");
    const retry = r.retry ?? method === "GET";
    const headers = this.headers(r.headers, r.anonymous);
    let body: BodyInit | undefined;
    if (r.raw) body = new Uint8Array(r.raw) as unknown as BodyInit;
    else if (r.body !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(r.body);
    }
    const url = this.url(path, r.query);
    for (let attempt = 1; ; attempt++) {
      r.signal?.throwIfAborted();
      let res: Response;
      let text = "";
      try {
        const timeout = AbortSignal.timeout(this.o.timeoutMs ?? (method === "GET" ? TIMEOUT_MS.read : TIMEOUT_MS.write));
        res = await this.fetchFn(url, { method, headers, body, signal: r.signal ? AbortSignal.any([r.signal, timeout]) : timeout });
        // the answer too: a connection that dies halfway through it counts as no answer
        if (res.ok) text = await res.text();
      } catch (e) {
        r.signal?.throwIfAborted();
        if (retry && attempt < ATTEMPTS) {
          await this.sleep(500 * 2 ** attempt, r.signal);
          continue;
        }
        throw new ExitError(EXIT.infra, `Cannot reach the Orcanaut API at ${this.baseUrl}: ${reason(e)}`);
      }
      if (retry && attempt < ATTEMPTS && RETRY_STATUS.has(res.status)) {
        await res.body?.cancel();
        await this.sleep(500 * 2 ** attempt, r.signal);
        continue;
      }
      if (!res.ok) throw await this.toError(res);
      const data = (text ? parseJson(text, res.status) : undefined) as T;
      return { status: res.status, data, headers: res.headers };
    }
  }

  async toError(res: Response): Promise<ApiError> {
    const text = await res.text().catch(() => "");
    let code = `http_${res.status}`;
    let message = `The API answered ${res.status} ${res.statusText}`.trim();
    let details: Record<string, unknown> | undefined;
    try {
      const j = JSON.parse(text) as { error?: { code?: unknown; message?: unknown; details?: unknown } };
      if (j.error && typeof j.error.code === "string") {
        code = j.error.code;
        if (typeof j.error.message === "string") message = j.error.message;
        if (j.error.details && typeof j.error.details === "object") details = j.error.details as Record<string, unknown>;
      }
    } catch {
      // not JSON (a proxy's page): keep the status line
    }
    if (res.status === 426 || code === "client_too_old") {
      const min = typeof details?.minimum === "string" ? details.minimum : undefined;
      message = `This orcanaut (${this.o.version}) is too old for the API${min ? `; it needs ${min} or newer` : ""}. Update it: npm install -g @orcanaut/cli@latest`;
    } else if (res.status === 401 && this.o.unauthenticatedHint) {
      message = this.o.unauthenticatedHintOnly ? this.o.unauthenticatedHint : `${message}. ${this.o.unauthenticatedHint}`;
    }
    if (code === "tasks_paused" && typeof details?.taskSetId === "string") {
      const first = typeof details.evalId === "string" ? `eval resume ${details.evalId}` : `tasks resume ${details.taskSetId}`;
      message += ` First run orcanaut ${first}.`;
    }
    return new ApiError(res.status, code, message, details);
  }

  /** All items of a paginated list (`{ items, nextCursor }`). */
  async all<T>(path: string, query: RequestOptions["query"] = {}): Promise<T[]> {
    const out: T[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 100; i++) {
      const page = await this.request<{ items: T[]; nextCursor?: string | null }>("GET", path, { query: { ...query, limit: 200, cursor } });
      out.push(...page.items);
      if (!page.nextCursor) return out;
      cursor = page.nextCursor;
    }
    throw new ExitError(EXIT.infra, `Cannot return a complete list for ${path}: more than 100 pages`);
  }
}

function parseJson(text: string, status: number): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ExitError(EXIT.infra, `The API answered ${status} with a body that is not JSON`);
  }
}

export interface SseEvent {
  id?: string;
  event: string;
  data: string;
}

/** Splits a text/event-stream into events (the subset the API sends: id, event, data, comments). */
export class SseParser {
  private buf = "";
  private cur: { id?: string; event?: string; data: string[] } = { data: [] };

  push(chunk: string): SseEvent[] {
    this.buf += chunk;
    const out: SseEvent[] = [];
    let nl: number;
    while ((nl = this.buf.search(/\r?\n/)) >= 0) {
      const line = this.buf.slice(0, nl);
      this.buf = this.buf.slice(nl + (this.buf[nl] === "\r" ? 2 : 1));
      if (line === "") {
        if (this.cur.data.length || this.cur.event) out.push({ id: this.cur.id, event: this.cur.event ?? "message", data: this.cur.data.join("\n") });
        this.cur = { data: [] };
        continue;
      }
      if (line.startsWith(":")) continue;
      const i = line.indexOf(":");
      const field = i < 0 ? line : line.slice(0, i);
      const value = i < 0 ? "" : line.slice(i + 1).replace(/^ /, "");
      if (field === "data") this.cur.data.push(value);
      else if (field === "event") this.cur.event = value;
      else if (field === "id") this.cur.id = value;
    }
    return out;
  }
}

interface StreamOptions {
  /** Called for each event; return true to stop. */
  onEvent: (e: SseEvent) => boolean | void | Promise<boolean | void>;
  /** Called before a reconnect. */
  onReconnect?: (attempt: number, lastEventId: string | undefined) => void;
  signal?: AbortSignal;
  maxFailures?: number;
  /** A stream with nothing for this long is dead and opened again; the API sends a heartbeat every 15 s. */
  idleMs?: number;
}

/** One connection owns its idle timer and decoder. A partial event cannot carry over to another response. */
async function* readEvents(api: Api, path: string, lastId: string | undefined, { signal, idleMs }: StreamOptions) {
  const fetchFn = api.o.fetch ?? fetch;
  const idle = new AbortController();
  const quiet = () => setTimeout(() => idle.abort(new Error("no sign of life from the API")), idleMs ?? 60_000);
  let timer = quiet();
  try {
    const res = await fetchFn(api.url(path), {
      headers: api.headers({ accept: "text/event-stream", ...(lastId ? { "last-event-id": lastId } : {}) }),
      signal: signal ? AbortSignal.any([signal, idle.signal]) : idle.signal,
    });
    if (!res.ok) throw await api.toError(res);
    if (!res.body) return;
    const parser = new SseParser();
    const decoder = new TextDecoder();
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      clearTimeout(timer);
      timer = quiet();
      yield* parser.push(decoder.decode(chunk, { stream: true }));
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Follows an SSE endpoint until onEvent returns true. A dropped connection is opened again with
 * `Last-Event-ID`, so no event is lost or repeated; after `maxFailures` failures in a row it gives up.
 */
export async function followEvents(api: Api, path: string, o: StreamOptions): Promise<void> {
  const sleep: typeof defaultSleep = api.o.sleep ?? defaultSleep;
  const maxFailures = o.maxFailures ?? 8;
  let lastId: string | undefined;
  let failures = 0;
  for (;;) {
    if (o.signal?.aborted) throw o.signal.reason;
    let error: unknown;
    try {
      for await (const ev of readEvents(api, path, lastId, o)) {
        failures = 0;
        if (ev.id) lastId = ev.id;
        if (await o.onEvent(ev)) return;
      }
    } catch (e) {
      if (o.signal?.aborted) throw o.signal.reason;
      if (e instanceof ExitError && e.code === EXIT.config) throw e;
      error = e;
    }
    failures++;
    if (failures > maxFailures) {
      const why = error instanceof Error ? `: ${error.message}` : "";
      throw new ExitError(EXIT.infra, `Lost the progress stream ${failures} times in a row${why}`);
    }
    o.onReconnect?.(failures, lastId);
    await sleep(Math.min(1000 * 2 ** (failures - 1), 30_000), o.signal);
  }
}
