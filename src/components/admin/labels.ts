import type { SubmissionStatus, SubmissionType } from "@/lib/forms/definitions";
import type { CloseReason, MatchStage } from "@/lib/admin/constants";

export const STATUS_LABEL: Record<SubmissionStatus, string> = {
  awaiting_payment: "Awaiting payment",
  new: "New",
  tried_calling: "Tried calling",
  contacted: "Contacted",
  in_progress: "In progress",
  placed: "Placed",
  closed: "Closed",
  archived: "Archived",
};

/** Brand colours, always paired with the text label (never colour alone). */
export const STATUS_STYLE: Record<SubmissionStatus, string> = {
  awaiting_payment: "bg-coral-soft text-ink border-coral/40",
  new: "bg-zest text-ink border-zest-deep",
  tried_calling: "bg-butter-soft text-ink border-butter",
  contacted: "bg-grape-soft text-grape-mid border-grape/30",
  in_progress: "bg-grape text-white border-grape",
  placed: "bg-zest-soft text-ink border-zest-deep",
  closed: "bg-cream text-ink-3 border-line",
  archived: "bg-line text-ink-3 border-line",
};

export const CLOSE_REASON_LABEL: Record<CloseReason, string> = {
  not_suitable: "Not suitable",
  no_response: "No response",
  duplicate: "Duplicate",
  spam: "Spam",
  other: "Other",
};

export const TYPE_SHORT: Record<SubmissionType, string> = {
  job_seeker: "Job seeker",
  employer_brief: "Employer",
  booking: "Booking",
  contact: "Contact",
  candidate_registration: "Candidate reg.",
  employer_registration: "Employer reg.",
};

/** Sidebar order and wording. */
export const NAV_TYPES: { type: SubmissionType; label: string }[] = [
  { type: "job_seeker", label: "Job seekers" },
  { type: "employer_brief", label: "Employers" },
  { type: "booking", label: "Bookings" },
  { type: "contact", label: "Contact" },
  { type: "candidate_registration", label: "Candidate registrations" },
  { type: "employer_registration", label: "Employer registrations" },
];

export const MATCH_STAGE_LABEL: Record<MatchStage, string> = {
  suggested: "Suggested",
  sent: "Sent to employer",
  interview: "Interview",
  hired: "Hired",
  not_taken: "Not taken",
};

export const MATCH_STAGE_STYLE: Record<MatchStage, string> = {
  suggested: "bg-cream text-ink-2 border-line",
  sent: "bg-grape-soft text-grape-mid border-grape/30",
  interview: "bg-butter-soft text-ink border-butter",
  hired: "bg-zest text-ink border-zest-deep",
  not_taken: "bg-line text-ink-3 border-line",
};
