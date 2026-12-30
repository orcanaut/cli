// Optional task evidence. Local files are data only. Project commands come from the normal validation workflow.
import { hostile } from "./format.js";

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
  return [
    t.id + " · " + t.status + (t.reason ? " · " + t.reason : ""),
    ...(Array.isArray(t.names) && t.names.length ? ["not proven independent of the names " + t.names.join(", ")] : []),
    // a review nobody made says nothing about the task
    review?.status && review.status !== "not_run" ? "review " + review.status + " (" + review.source + ")" : "",
    ...(["evidence", "uncertainty", "fix"] as const).map(k => review?.[k] ? k + ": " + hostile(review[k], 500) : ""),
  ].filter(Boolean).map(line => hostile(line, 1000)).join(" · ");
}
