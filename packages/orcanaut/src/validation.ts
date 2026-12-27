// Optional task evidence. Local files are data only. Project commands come from the normal validation workflow.
import { hostile } from "./format.js";
import { casesByRule, type ReportCase } from "./test-report.js";

type Alternative = { id: string; status: "not_run" | "passed" | "failed" | "infra_error" | "invalid_patch" | "duplicate" };
export type Validation = {
  id: string;
  status: "basic" | "not_run" | "passed" | "failed" | "infra_error" | "uncertain";
  alternatives: Alternative[];
  review: { source: "none" | "local" | "cloud"; status: "not_run" | "passed" | "uncertain" | "contradiction" | "infra_error"; evidence?: string; uncertainty?: string; fix?: string };
  reason?: string;
  /** names the reference chose and the rule checks use, which every second solution shares: not proven independent of them */
  names?: string[];
};

export function describeValidation(t: Validation): string {
  const review = t.review;
  const alternatives = Array.isArray(t.alternatives) ? t.alternatives.map(a => a && a.id + " " + a.status).join(", ") : "";
  return [
    t.id + " · " + t.status + (t.reason ? " · " + t.reason : ""),
    "alternatives " + (alternatives || "not supplied"),
    ...(Array.isArray(t.names) && t.names.length ? ["not proven independent of the names " + t.names.join(", ")] : []),
    "review " + (review?.status ?? "not_run") + " (" + (review?.source ?? "none") + ")",
    ...(["evidence", "uncertainty", "fix"] as const).map(k => review?.[k] ? k + ": " + hostile(review[k], 500) : ""),
  ].filter(Boolean).map(line => hostile(line, 1000)).join(" · ");
}

export function evidence(id: string, files: Map<string, Buffer | string>, errors: string[],
  touchesTests: (file: string, body: string, what: string) => void, hasRules: boolean): Validation {
  const paths = [...files.keys()].filter(p => p.startsWith(id + "/")).map(p => p.slice(id.length + 1));
  const read = (file: string) => files.get(id + "/" + file)?.toString() ?? "";
  const alternatives = paths.filter(p => p.startsWith("alternatives/"));
  const result: Validation = { id, status: "basic", alternatives: [], review: { source: "none", status: "not_run" } };
  if (!alternatives.length && !hasRules) return result;
  result.status = "not_run";
  const error = (msg: string) => errors.push(id + "/" + msg);
  if (!alternatives.length || alternatives.length > 3) error("alternatives/: supply one to three patches, each another correct solution built differently from the reference (alternatives/<id>.patch)");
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
  for (const path of ["solution.patch", ...alternatives]) {
    const body = read(path);
    if (!body) {
      if (paths.includes(path)) error(path + ": empty patch");
      continue;
    }
    const changes = body.split(/\r?\n/).filter(line => /^[+-]/.test(line) && !/^(?:---|\+\+\+) /.test(line)).join("\n").replace(/\s+/g, "");
    if (!/^diff --git a\/\S/m.test(body) || !changes) error(path + ": expected a nonempty git diff");
    else if (seen.has(body.trim())) error(path + ": duplicate of " + seen.get(body.trim()));
    else seen.set(body.trim(), path);
    if (alternatives.includes(path)) touchesTests(path, body, "an alternative");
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

/** Whether the same rule checks ran, parameterized duplicates included. A check that disappears cannot count as kept; cases of no rule are not read. */
export function sameCases(a: ReportCase[], b: ReportCase[], rules: readonly { id: string; tests?: readonly string[] }[]): boolean {
  const names = (cases: ReportCase[]) => JSON.stringify([...casesByRule(cases.filter(c => c.ran), rules).rules.values()].flat().map(c => c.name).sort());
  return names(a) === names(b);
}
