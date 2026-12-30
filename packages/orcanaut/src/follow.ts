// Waiting for something that runs in the cloud (an eval, a task pack): follow its server-sent events
// (`status`, `progress`, `done`) until it ends, print changes to stderr, then read it once more so the
// result is complete. `--timeout` stops the waiting, never the work in the cloud.
import { followEvents } from "./api.js";
import type { Ctx } from "./context.js";
import { EXIT, ExitError } from "./errors.js";
import { phaseLine, progressText, stepLine, type VersionNames } from "./format.js";
import type { Progress } from "./types.js";

interface Followed {
  id: string;
  status: string;
  progress?: Progress;
}

interface FollowOptions<T> {
  /** `…/:id/events`; the object itself is read from the same path without `/events`. */
  path: string;
  terminal: readonly string[];
  timeoutMs: number;
  /** What to tell the user when waiting stops, e.g. how to look later. */
  onTimeout: string;
  /** The line printed for a `status` event. */
  statusLine: (s: T) => string;
  /** The versions' names for the phase lines (v3 and v4, preview, or without skill). */
  names?: VersionNames;
}

export async function follow<T extends Followed>(ctx: Ctx, start: T, o: FollowOptions<T>): Promise<T> {
  if (o.terminal.includes(start.status)) return start;
  const ac = new AbortController();
  const expired = new ExitError(EXIT.infra,
    `Stopped waiting after ${Math.max(0, Math.round(o.timeoutMs / 60_000))} minutes; ${o.onTimeout}`);
  if (o.timeoutMs <= 0) throw expired;
  const timer = setTimeout(() => ac.abort(expired), o.timeoutMs);
  let final: T | undefined;
  let last = "";
  const say = (line: string) => {
    if (line && line !== last) ctx.info(line);
    last = line;
  };
  // an eval's phases: a line for each phase whose line changed (`[2/4] Execute  31/48`); a phase printed as
  // finished is not printed again (a late cost update, or the whole list again after a dropped stream), only once at the
  // end when it reads another way: what the phase cost is known a little after it ended
  const shown = new Map<string, string>();
  const ended = new Set<string>();
  const phases = (p: Progress, atEnd = false): boolean => {
    if (!Array.isArray(p.phases) || !p.phases.length) return false;
    p.phases.forEach((ph, i) => {
      if (ph.status === "waiting" || (ended.has(ph.id) && !atEnd)) return;
      const line = phaseLine(ph, i, p.phases!.length, o.names);
      if (shown.get(ph.id) !== line) ctx.info(line);
      shown.set(ph.id, line);
      if (ph.status === "done" || ph.status === "skipped" || ph.status === "failed") ended.add(ph.id);
    });
    return true;
  };
  // the steps of tasks being generated, the same way
  const steps = (p: Progress): boolean => {
    if (!Array.isArray(p.steps) || !p.steps.length) return false;
    p.steps.forEach((s, i) => {
      if (s.status === "waiting" || ended.has(s.id)) return;
      const line = stepLine(s, i, p.steps!.length);
      if (shown.get(s.id) !== line) ctx.info(line);
      shown.set(s.id, line);
    });
    return true;
  };
  try {
    await followEvents(ctx.api(), `${o.path}/events`, {
      signal: ac.signal,
      onReconnect: (n) => ctx.info(`(progress stream dropped; reconnecting, attempt ${n})`),
      onEvent: (ev) => {
        let data: unknown;
        try {
          data = JSON.parse(ev.data);
        } catch {
          return false;
        }
        if (ev.event === "done") {
          final = data as T;
          const ph = (data as { phases?: Progress["phases"] | null }).phases;
          if (ph) phases({ phases: ph }, true);
          return true;
        }
        if (ev.event === "status") {
          const s = data as T;
          say(o.statusLine(s));
          if (o.terminal.includes(s.status)) {
            // the eval as it ended: its last phase lines (the verdict) before waiting stops
            const ph = (s as { phases?: Progress["phases"] | null }).phases;
            if (ph) phases({ phases: ph }, true);
            final = s;
            return true;
          }
        } else if (ev.event === "progress") {
          if (!phases(data as Progress) && !steps(data as Progress)) say(progressText(data as Progress));
        }
        return false;
      },
    });
    // Prefer a complete read, falling back to the terminal event at the deadline.
    return await ctx.api().request<T>("GET", o.path, { signal: ac.signal }).catch(() => final ?? start);
  } finally {
    clearTimeout(timer);
  }
}
