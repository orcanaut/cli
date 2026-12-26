// Optional task evidence. Local files are data only. Project commands come from the normal validation workflow.
import { hostile } from "./format.js";
import { unescapeXml, type ReportCase } from "./test-report.js";

type Alternative = { id: string; status: "not_run" | "passed" | "failed" | "infra_error" | "invalid_patch" | "duplicate" };
export type Validation = {
  id: string;
  status: "basic" | "not_run" | "passed" | "failed" | "infra_error" | "uncertain";
  behavior: "not_run" | "executed" | "text_only" | "infra_error" | "unknown";
  negative: "not_run" | "passed" | "failed" | "infra_error";
  alternatives: Alternative[];
  review: { source: "none" | "local" | "cloud"; status: "not_run" | "passed" | "uncertain" | "contradiction" | "infra_error"; evidence?: string; uncertainty?: string; fix?: string };
  reason?: string;
  /** the task's own tests that refused a second correct solution: switched off, in no result */
  off?: string[];
  /** true: none of the task's own tests is left that sees broken behavior, so all are off */
  offAll?: true;
  /** names the reference chose and the hidden tests use, which every second solution shares: not proven independent of them */
  names?: string[];
};

export function describeValidation(t: Validation): string {
  const review = t.review;
  const alternatives = Array.isArray(t.alternatives) ? t.alternatives.map(a => a && a.id + " " + a.status).join(", ") : "";
  return [
    t.id + " · " + t.status + (t.reason ? " · " + t.reason : ""),
    "behavior " + t.behavior, "negative " + t.negative, "alternatives " + (alternatives || "not supplied"),
    ...(t.offAll ? ["the task's own tests are off, its rules count"] : Array.isArray(t.off) && t.off.length ? ["tests off (they refuse a second correct solution): " + t.off.map(unescapeXml).join(", ")] : []),
    ...(Array.isArray(t.names) && t.names.length ? ["not proven independent of the names " + t.names.join(", ")] : []),
    "review " + (review?.status ?? "not_run") + " (" + (review?.source ?? "none") + ")",
    ...(["evidence", "uncertainty", "fix"] as const).map(k => review?.[k] ? k + ": " + hostile(review[k], 500) : ""),
  ].filter(Boolean).map(line => hostile(line, 1000)).join(" · ");
}

export function evidence(id: string, files: Map<string, Buffer | string>, errors: string[],
  touchesTests: (file: string, body: string, what: string) => void): Validation {
  const paths = [...files.keys()].filter(p => p.startsWith(id + "/")).map(p => p.slice(id.length + 1));
  const read = (file: string) => files.get(id + "/" + file)?.toString() ?? "";
  const alternatives = paths.filter(p => p.startsWith("alternatives/"));
  const negative = "behavior-broken.patch";
  const result: Validation = { id, status: "basic", behavior: "not_run", negative: "not_run", alternatives: [], review: { source: "none", status: "not_run" } };
  if (!alternatives.length && !paths.includes(negative) && !paths.includes("review.json")) return result;
  result.status = "not_run";
  const error = (msg: string) => errors.push(id + "/" + msg);
  if (!alternatives.length || alternatives.length > 3) error("alternatives/: supply 1 to 3 alternative solutions");
  if (!paths.includes(negative)) error(negative + ": missing");
  const ids = new Set<string>();
  for (const p of alternatives) {
    const name = /^alternatives\/([A-Za-z][A-Za-z0-9]{0,39})\.patch$/.exec(p)?.[1];
    if (!name || ids.has(name.toLowerCase())) error(p + ": use unique alphanumeric ids starting with a letter (1 to 40 characters)");
    else {
      ids.add(name.toLowerCase());
      result.alternatives.push({ id: name, status: "not_run" });
    }
  }
  const seen = new Map<string, string>();
  for (const path of ["solution.patch", ...alternatives, negative]) {
    const body = read(path);
    if (!body) {
      if (paths.includes(path)) error(path + ": empty patch");
      continue;
    }
    const changes = body.split(/\r?\n/).filter(line => /^[+-]/.test(line) && !/^(?:---|\+\+\+) /.test(line)).join("\n").replace(/\s+/g, "");
    if (!/^diff --git a\/\S/m.test(body) || !changes) error(path + ": expected a nonempty git diff");
    else if (seen.has(body.trim())) error(path + ": duplicate of " + seen.get(body.trim()));
    else seen.set(body.trim(), path);
    if (path === negative || alternatives.includes(path)) touchesTests(path, body, "a validation patch");
  }
  if (paths.includes("review.json")) {
    try {
      const r = JSON.parse(read("review.json"));
      const fields = ["evidence", "uncertainty", "fix"];
      if (!["passed", "uncertain", "contradiction"].includes(r.status) ||
        Object.keys(r).some(k => k !== "status" && !fields.includes(k)) ||
        fields.some(k => typeof r[k] !== "string" || !r[k].trim() || r[k].length > 500)) throw Error();
      result.review = { ...r, source: "local" };
    } catch {
      error("review.json: expected status passed, uncertain or contradiction and evidence, uncertainty and fix (1 to 500 characters each)");
    }
  }
  return result;
}

/** Match the multiset, including parameterized duplicates. Disappearing tests cannot count as success. */
export function sameCases(a: ReportCase[], b: ReportCase[]): boolean {
  const names = (cases: ReportCase[]) => JSON.stringify(cases.filter(c => c.ran).map(c => c.name).sort());
  return names(a) === names(b);
}
