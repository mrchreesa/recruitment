import type { CandidateCheck } from "./constants";
import type { SubmissionStatus } from "@/lib/forms/definitions";

export const CHECK_LABEL: Record<CandidateCheck, string> = {
  cv: "CV received",
  paid: "£30 registration fee paid",
  right_to_work: "Right to work in the UK verified",
};

export type CandidateReadiness = {
  cv: boolean;
  paid: boolean;
  rightToWork: boolean;
  completed: number;
  ready: boolean;
  missing: CandidateCheck[];
};

/** Evaluates whether a candidate has all three required checks before being put forward. */
export function candidateReadiness(row: {
  status: SubmissionStatus;
  paidAt: Date | null;
  cvReceivedAt: Date | null;
  rightToWorkAt: Date | null;
}): CandidateReadiness {
  const cv = Boolean(row.cvReceivedAt);
  const paid = Boolean(row.paidAt) && row.status !== "awaiting_payment";
  const rightToWork = Boolean(row.rightToWorkAt);
  const missing: CandidateCheck[] = [];
  if (!cv) missing.push("cv");
  if (!paid) missing.push("paid");
  if (!rightToWork) missing.push("right_to_work");
  return {
    cv,
    paid,
    rightToWork,
    completed: 3 - missing.length,
    ready: missing.length === 0,
    missing,
  };
}

export function missingChecksMessage(missing: CandidateCheck[]): string {
  const labels = missing.map((k) => CHECK_LABEL[k]);
  return `All compliance checks must be ticked before putting this candidate forward (missing: ${labels.join(", ")}).`;
}
