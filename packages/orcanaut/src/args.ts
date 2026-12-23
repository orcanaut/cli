// Parsing of option values the user types: minutes, versions, positive counts. A bad value is exit 3
// before any request.
import { EXIT, ExitError } from "./errors.js";
import { PREVIEW_LABEL } from "./pull-request.js";

/** The longest `--timeout`, a week: a timer holds at most 24.8 days, and a longer one would fire at once. */
const MAX_MINUTES = 7 * 24 * 60;

/** `--timeout <minutes>`: a positive number up to a week, `fallback` when not given. */
export function minutes(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new ExitError(EXIT.config, `--timeout: a positive number of minutes, not ${raw}`);
  if (n > MAX_MINUTES) throw new ExitError(EXIT.config, `--timeout: at most ${MAX_MINUTES} minutes (a week), not ${raw}`);
  return n;
}

/** A whole number from `min` to `max`, else exit 3 with `what` in the message. */
export function count(raw: string, flag: string, what: string, min = 1, max = Number.MAX_SAFE_INTEGER): number {
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new ExitError(EXIT.config, `${flag}: ${what}, not ${raw}`);
  return n;
}

/** `3`, `v3` → 3. */
export function parseVersion(raw: string, flag: string): number {
  const m = /^v?(\d+)$/i.exec(raw.trim());
  const n = m ? Number(m[1]) : NaN;
  if (!Number.isSafeInteger(n) || n < 1) throw new ExitError(EXIT.config, `${flag}: a version such as v3, not ${raw}`);
  return n;
}

/** A version under test: `v3`/`3` → 3, or a preview's label as it is (preview-pr42-a1b2c3d). */
export function parseCandidate(raw: string, flag: string): number | string {
  const v = raw.trim().toLowerCase();
  if (v.startsWith("preview-")) {
    if (!PREVIEW_LABEL.test(v)) throw new ExitError(EXIT.config, `${flag}: a version such as v3, or a preview's label such as preview-pr42-a1b2c3d, not ${raw}`);
    return v;
  }
  return parseVersion(raw, flag);
}

/** `--against`: a version, `previous` or `none`. */
export function parseAgainst(raw: string): number | "previous" | "none" {
  const v = raw.trim().toLowerCase();
  return v === "previous" || v === "none" ? v : parseVersion(raw, "--against");
}

/** A version as an API path segment: v3, 3 or latest (also when not given). */
export function versionParam(raw: string | undefined, flag: string): string {
  if (!raw || raw.trim().toLowerCase() === "latest") return "latest";
  return String(parseVersion(raw, flag));
}
