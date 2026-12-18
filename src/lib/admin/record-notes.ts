import type { SubmissionType } from "@/lib/forms/definitions";

export const noteSections = {
  rightToWork: {
    title: "Right to work notes",
    hint: "What have you seen? What is still needed? Tick the check above only after verification.",
  },
  support: {
    title: "Health & support",
    hint: "Record only necessary workplace adjustments. Visible to admins only.",
  },
  expectations: {
    title: "Employer expectations & site visits",
    hint: "Record duties, hours, flexibility, working conditions and observations from visits.",
  },
};

export type NoteSection = keyof typeof noteSections;

export function isCandidateType(type: SubmissionType) {
  return type === "candidate_registration" || type === "job_seeker";
}

export function isEmployerType(type: SubmissionType) {
  return type === "employer_registration" || type === "employer_brief";
}
