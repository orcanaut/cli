// Exit codes and how failures reach the user.
//
// 0 pass (or no gate rules), 1 fail (the eval's gate, or what a validate command checked), 2 inconclusive, 3 something to fix on your side (sign-in,
// organization, project, skill, budget, an old client), 4 infrastructure (the API cannot be reached,
// a server error, an eval that ended in error, a timeout while waiting).

export const EXIT = { ok: 0, fail: 1, inconclusive: 2, config: 3, infra: 4 } as const;

/** A failure with its exit code and the message the user sees. */
export class ExitError extends Error {
  constructor(readonly code: number, message: string) {
    super(message);
  }
}

/** An error response of the API: `{ error: { code, message, details } }`. */
export class ApiError extends ExitError {
  constructor(
    readonly status: number,
    readonly apiCode: string,
    message: string,
    readonly details: Record<string, unknown> | undefined,
  ) {
    super(exitCodeForApi(status, apiCode), message);
  }
}

/** Codes that mean the service had a problem, not the request. */
const INFRA_CODES = new Set(["internal", "rate_limited", "unavailable"]);

function exitCodeForApi(status: number, code: string): number {
  if (status >= 500 || status === 429 || INFRA_CODES.has(code)) return EXIT.infra;
  return EXIT.config;
}

/** The exit code of an error no command caught: never 1, which means a regression. */
export const exitCodeOf = (e: unknown) => (e instanceof ExitError ? e.code : EXIT.infra);
