/**
 * The vocabulary every part of form capture shares: which kinds of submission
 * exist, how their references look, which statuses they move through, and the
 * question text each field was asked with (snapshotted onto every saved row so
 * old submissions still read correctly after the form copy changes).
 */

export const SUBMISSION_TYPES = [
  "job_seeker",
  "employer_brief",
  "booking",
  "contact",
  "candidate_registration",
  "employer_registration",
] as const;
export type SubmissionType = (typeof SUBMISSION_TYPES)[number];

export function isSubmissionType(value: unknown): value is SubmissionType {
  return typeof value === "string" && (SUBMISSION_TYPES as readonly string[]).includes(value);
}

/** Human reference prefix, e.g. JS-0142. */
export const REF_PREFIX: Record<SubmissionType, string> = {
  job_seeker: "JS",
  employer_brief: "EB",
  booking: "BK",
  contact: "CT",
  candidate_registration: "CR",
  employer_registration: "ER",
};

export const TYPE_LABEL: Record<SubmissionType, string> = {
  job_seeker: "Job seeker",
  employer_brief: "Employer brief",
  booking: "Booking",
  contact: "Contact message",
  candidate_registration: "Candidate registration",
  employer_registration: "Employer registration",
};

export const STATUSES = [
  "awaiting_payment",
  "new",
  "tried_calling",
  "contacted",
  "in_progress",
  "placed",
  "closed",
  "archived",
] as const;
export type SubmissionStatus = (typeof STATUSES)[number];

/** Registrations wait for payment; everything else lands as New. */
export function initialStatus(type: SubmissionType): SubmissionStatus {
  return type === "candidate_registration" || type === "employer_registration" ? "awaiting_payment" : "new";
}

/** Question text per field, in form order. Keep in step with the form components. */
export const FIELD_LABELS: Record<SubmissionType, Record<string, string>> = {
  job_seeker: {
    name: "Full name",
    phone: "Phone number",
    email: "Email address",
    location: "Your area",
    workType: "Type of work",
    availability: "When can you start?",
    experience: "Previous experience or qualifications?",
    rotation: "Weekly pattern that suits you",
    noCv: "I don't have a CV yet — please help me build one",
    message: "Tell us anything useful",
  },
  employer_brief: {
    company: "Company name",
    contact: "Contact person",
    phone: "Phone number",
    email: "Email address",
    location: "Business location",
    staffType: "Type of staff required",
    staffCount: "Number of staff",
    urgency: "Urgency / start date",
    message: "Tell us anything useful",
  },
  booking: {
    day: "Day",
    slot: "Time",
    meetingType: "How should we meet?",
    name: "Full name",
    company: "Company",
    email: "Email address",
    phone: "Phone number",
    topic: "What's it about?",
    message: "Anything we should know first?",
  },
  contact: {
    reason: "I'm contacting you because…",
    name: "Your name",
    email: "Email address",
    phone: "Phone number",
    company: "Company",
    message: "How can we help?",
  },
  candidate_registration: {
    name: "Full name",
    phone: "Phone number",
    email: "Email address",
    location: "Your area",
    workType: "Type of work",
    availability: "When can you start?",
    experience: "Previous experience or qualifications?",
    rotation: "Weekly pattern that suits you",
    noCv: "I don't have a CV yet — please help me build one",
    message: "Tell us anything useful",
    rightToWork: "Right to work in the UK",
  },
  employer_registration: {
    company: "Your company name",
    name: "Your contact name",
    phone: "Your contact telephone number",
    email: "Your email",
  },
};

/** Plain-text consent statement each form asks for (employer registration has none). */
export const CONSENT_TEXT: Partial<Record<SubmissionType, string>> = {
  job_seeker:
    "I'm happy for The JobFather to contact me about work and to hold my details in line with their privacy policy.",
  candidate_registration:
    "I'm happy for The JobFather to contact me about work and to hold my details in line with their privacy policy.",
  employer_brief:
    "I'm happy for The JobFather to contact me about this vacancy and to hold these details in line with their privacy policy.",
  booking:
    "I'm happy for The JobFather to contact me about this booking and hold my details in line with their privacy policy.",
  contact:
    "I'm happy for The JobFather to reply to this message and hold my details in line with their privacy policy.",
};
