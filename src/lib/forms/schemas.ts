import { z } from "zod";
import {
  availabilityOptions,
  locations,
  rotationOptions,
  staffCountOptions,
  staffTypeOptions,
  urgencyOptions,
  workTypes,
} from "@/lib/content";
import { bookingDayProblem, slotsForDay, toScheduledFor } from "./booking-time";
import type { SubmissionType } from "./definitions";
import { bookingTopics, callTypes, contactReasons } from "./options";
import { isPlausiblePhone } from "./phone";

/* ------------------------------------------------------------------ */
/* Field building blocks                                               */
/* ------------------------------------------------------------------ */

const REQUIRED = "Please fill this in.";
const CHOOSE = "Please choose one of the options.";

const text = (max: number) => z.string({ error: REQUIRED }).trim().min(1, REQUIRED).max(max, `Please keep this under ${max} characters.`);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Please keep this under ${max} characters.`)
    .optional()
    .transform((v) => (v ? v : undefined));

const email = z
  .string({ error: REQUIRED })
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Please enter a valid email address."));

const PHONE_MSG = "Please enter a valid phone number.";
const phone = z.string({ error: REQUIRED }).trim().min(1, REQUIRED).refine(isPlausiblePhone, PHONE_MSG);
const optPhone = optText(40).refine((v) => !v || isPlausiblePhone(v), PHONE_MSG);

const choice = (options: readonly string[]) =>
  z.string({ error: CHOOSE }).refine((v) => options.includes(v), CHOOSE);
const optChoice = (options: readonly string[]) =>
  optText(200).refine((v) => !v || options.includes(v), CHOOSE);

const consent = z.literal("on", { error: "Please tick this box to continue." }).transform(() => true);
const rightToWork = z
  .literal("on", { error: "Please confirm you have the right to work in the UK." })
  .transform(() => true);
const flag = z
  .literal("on")
  .optional()
  .transform((v) => v === "on");

/** Uploaded CV reference; the pathname must be one our upload route could have issued. */
const cvFields = {
  cvPath: z
    .string()
    .regex(/^cv\/[A-Za-z0-9._-]{1,200}$/, "That file upload didn't work — please try again.")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  cvName: optText(255),
  cvSize: z.coerce.number().int().nonnegative().optional().catch(undefined),
  cvType: optText(120),
};

/* ------------------------------------------------------------------ */
/* One raw schema per form                                             */
/* ------------------------------------------------------------------ */

const rawSchemas = {
  job_seeker: z.object({
    name: text(120),
    phone,
    email,
    location: choice(locations),
    workType: choice(workTypes),
    availability: choice(availabilityOptions),
    experience: optText(2000),
    rotation: z.array(choice(rotationOptions)).max(rotationOptions.length).default([]),
    noCv: flag,
    message: optText(5000),
    consent,
    ...cvFields,
  }),
  employer_brief: z.object({
    company: text(160),
    contact: text(120),
    phone,
    email,
    location: choice(locations),
    staffType: choice(staffTypeOptions),
    staffCount: choice(staffCountOptions),
    urgency: choice(urgencyOptions),
    message: optText(5000),
    consent,
  }),
  booking: z.object({
    day: z.string({ error: "Please pick a day." }),
    slot: optText(20),
    meetingType: optChoice(callTypes),
    name: text(120),
    company: optText(160),
    email,
    phone,
    topic: optChoice(bookingTopics),
    message: optText(5000),
    consent,
  }),
  contact: z.object({
    reason: optChoice(contactReasons),
    name: text(120),
    email,
    phone: optPhone,
    company: optText(160),
    message: text(5000),
    consent,
  }),
  candidate_registration: z.object({
    name: text(120),
    phone,
    email,
    location: choice(locations),
    workType: choice(workTypes),
    availability: choice(availabilityOptions),
    experience: optText(2000),
    rotation: z.array(choice(rotationOptions)).max(rotationOptions.length).default([]),
    noCv: flag,
    message: optText(5000),
    rightToWork,
    consent,
    ...cvFields,
  }),
  employer_registration: z.object({
    company: text(160),
    name: text(120),
    phone,
    email,
  }),
} satisfies Record<SubmissionType, z.ZodType>;

/* ------------------------------------------------------------------ */
/* Parsing                                                             */
/* ------------------------------------------------------------------ */

export type CvFile = { pathname: string; originalName: string; sizeBytes?: number; contentType?: string };

/** Parsed answers, flattened, plus the derived values the database needs. */
export type SubmissionData = Record<string, unknown> & {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  location?: string;
  /** Work type (job seekers) or staff type (employers). */
  sector?: string;
  consent: boolean;
  cv?: CvFile;
  /** Bookings only: the chosen slot as an instant, or null when no time was picked. */
  scheduledFor?: Date | null;
  meetingType?: string;
  /** What gets stored as the submission's payload: every answer, minus consent and file plumbing. */
  answers: Record<string, unknown>;
};

export type ParseResult =
  | { success: true; data: SubmissionData }
  | { success: false; fieldErrors: Record<string, string> };

/** Fields that are always arrays, even with a single value. */
const ARRAY_FIELDS = new Set(["rotation"]);

/** FormData → plain object. Repeated keys become arrays; File entries are ignored (CVs arrive as Blob paths). */
export function formDataToObject(formData: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(formData.keys())) {
    const values = formData.getAll(key).filter((v): v is string => typeof v === "string");
    if (values.length === 0) continue;
    out[key] = values.length > 1 || ARRAY_FIELDS.has(key) ? values : values[0];
  }
  return out;
}

export function parseSubmission(type: SubmissionType, formData: FormData, now: Date = new Date()): ParseResult {
  const parsed = rawSchemas[type].safeParse(formDataToObject(formData));
  if (!parsed.success) return { success: false, fieldErrors: firstErrors(parsed.error) };

  const raw = parsed.data as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};
  let scheduledFor: Date | null | undefined;

  if (type === "booking") {
    const day = raw.day as string;
    const slot = raw.slot as string | undefined;
    const dayProblem = bookingDayProblem(day, now);
    if (dayProblem) fieldErrors.day = dayProblem;
    else if (slot && !slotsForDay(day).includes(slot)) fieldErrors.slot = "That time isn't available on this day.";
    else scheduledFor = slot ? toScheduledFor(day, slot) : null;
  }
  if (type === "candidate_registration" && !raw.cvPath && raw.noCv !== true) {
    fieldErrors.cvPath = "Please upload your CV, or tick that you don't have one yet.";
  }
  if (Object.keys(fieldErrors).length) return { success: false, fieldErrors };

  const { consent: consented, cvPath, cvName, cvSize, cvType, ...answers } = raw;
  for (const key of Object.keys(answers)) if (answers[key] === undefined) delete answers[key];

  const cv: CvFile | undefined =
    typeof cvPath === "string"
      ? {
          pathname: cvPath,
          originalName: (cvName as string | undefined) ?? cvPath.slice(cvPath.lastIndexOf("/") + 1),
          ...(typeof cvSize === "number" ? { sizeBytes: cvSize } : {}),
          ...(typeof cvType === "string" ? { contentType: cvType } : {}),
        }
      : undefined;

  const data: SubmissionData = {
    ...answers,
    name: (type === "employer_brief" ? raw.contact : raw.name) as string,
    email: raw.email as string,
    phone: raw.phone as string | undefined,
    company: raw.company as string | undefined,
    location: raw.location as string | undefined,
    sector: (raw.workType ?? raw.staffType) as string | undefined,
    meetingType: raw.meetingType as string | undefined,
    consent: consented === true,
    answers,
    ...(cv ? { cv } : {}),
    ...(scheduledFor !== undefined ? { scheduledFor } : {}),
  };
  return { success: true, data };
}

function firstErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
