import { sql } from "drizzle-orm";
import {
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { STATUSES, SUBMISSION_TYPES, type SubmissionType } from "@/lib/forms/definitions";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

export const submissionType = pgEnum("submission_type", SUBMISSION_TYPES);
export const submissionStatus = pgEnum("submission_status", STATUSES);
export const activityKind = pgEnum("activity_kind", [
  "created",
  "status_changed",
  "assigned",
  "follow_up_set",
  "note_added",
  "placement_added",
  "cv_viewed",
  "exported",
  "erased",
  "user_invited",
  "user_removed",
  "signed_in",
]);

/*
 * One counter per submission type, so refs read JS-0001, EB-0001, … independently.
 * Each is exported on its own because drizzle-kit only picks up top-level exports.
 */
export const refSeqJobSeeker = pgSequence("ref_seq_job_seeker", { startWith: 1 });
export const refSeqEmployerBrief = pgSequence("ref_seq_employer_brief", { startWith: 1 });
export const refSeqBooking = pgSequence("ref_seq_booking", { startWith: 1 });
export const refSeqContact = pgSequence("ref_seq_contact", { startWith: 1 });
export const refSeqCandidateRegistration = pgSequence("ref_seq_candidate_registration", { startWith: 1 });
export const refSeqEmployerRegistration = pgSequence("ref_seq_employer_registration", { startWith: 1 });

/** Sequence name per type — a fixed whitelist, safe to splice into SQL. */
export const REF_SEQUENCE: Record<SubmissionType, string> = {
  job_seeker: "ref_seq_job_seeker",
  employer_brief: "ref_seq_employer_brief",
  booking: "ref_seq_booking",
  contact: "ref_seq_contact",
  candidate_registration: "ref_seq_candidate_registration",
  employer_registration: "ref_seq_employer_registration",
};

export const submissions = pgTable(
  "submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ref: text("ref").notNull().unique(),
    type: submissionType("type").notNull(),
    status: submissionStatus("status").notNull(),
    /** Better Auth user id; the foreign key arrives with the auth tables in phase 2. */
    assigneeId: text("assignee_id"),
    followUpAt: timestamp("follow_up_at", { withTimezone: true }),

    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    phoneNormalised: text("phone_normalised"),
    company: text("company"),
    location: text("location"),
    sector: text("sector"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    meetingType: text("meeting_type"),

    /** Every submitted answer keyed by field name. */
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    /** Question text per field at submit time. */
    labels: jsonb("labels").$type<Record<string, string>>().notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    consentText: text("consent_text"),

    sourcePath: text("source_path"),
    referrer: text("referrer"),
    utm: jsonb("utm").$type<Record<string, string>>(),
    ipHash: text("ip_hash"),

    search: tsvector("search").generatedAlwaysAs(
      sql`to_tsvector('english'::regconfig,
        coalesce(name, '') || ' ' || coalesce(email, '') || ' ' || coalesce(phone, '') || ' ' ||
        coalesce(phone_normalised, '') || ' ' || coalesce(company, '') || ' ' || coalesce(ref, '') || ' ' ||
        coalesce(payload->>'message', '') || ' ' || coalesce(payload->>'experience', ''))`,
    ),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("submissions_type_status_created_idx").on(t.type, t.status, t.createdAt.desc()),
    index("submissions_assignee_idx").on(t.assigneeId),
    index("submissions_follow_up_idx").on(t.followUpAt),
    index("submissions_email_idx").on(t.email),
    index("submissions_phone_idx").on(t.phoneNormalised),
    index("submissions_search_idx").using("gin", t.search),
  ],
);

export const files = pgTable("files", {
  id: uuid("id").primaryKey().defaultRandom(),
  submissionId: uuid("submission_id")
    .notNull()
    .references(() => submissions.id, { onDelete: "cascade" }),
  blobPathname: text("blob_pathname").notNull().unique(),
  originalName: text("original_name").notNull(),
  contentType: text("content_type"),
  sizeBytes: integer("size_bytes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionId: uuid("submission_id").references(() => submissions.id, { onDelete: "cascade" }),
    /** Better Auth user id; null means the system did it. */
    actorId: text("actor_id"),
    kind: activityKind("kind").notNull(),
    /** Ids, enum values and dates only — never names, contact details or note text. */
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_submission_idx").on(t.submissionId, t.createdAt)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});
