import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { CLOSE_REASONS, MATCH_STAGES, type UserRole } from "@/lib/admin/constants";
import { STATUSES, SUBMISSION_TYPES, type SubmissionType } from "@/lib/forms/definitions";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

/* ------------------------------------------------------------------ */
/* Team members & sign-in (Better Auth tables; property names are what */
/* Better Auth expects, table names are ours)                          */
/* ------------------------------------------------------------------ */

export { USER_ROLES, CLOSE_REASONS, MATCH_STAGES, type UserRole, type CloseReason, type MatchStage } from "@/lib/admin/constants";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  /** admin: manages the team and can erase people; staff: everything else. */
  role: text("role").$type<UserRole>().notNull().default("staff"),
  /** Set when an admin removes someone's access; they can no longer sign in. */
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

/** Better Auth's own sign-in rate limiting, kept in Postgres so it holds across serverless instances. */
export const authRateLimits = pgTable("auth_rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const submissionType = pgEnum("submission_type", SUBMISSION_TYPES);
export const submissionStatus = pgEnum("submission_status", STATUSES);
export const closeReason = pgEnum("close_reason", CLOSE_REASONS);
export const activityKind = pgEnum("activity_kind", [
  "created",
  "status_changed",
  "assigned",
  "follow_up_set",
  "note_added",
  "placement_added",
  "placement_removed",
  "match_added",
  "match_stage_changed",
  "match_removed",
  "check_updated",
  "cv_viewed",
  "exported",
  "erased",
  "user_invited",
  "user_removed",
  "signed_in",
  "note_edited",
  "section_updated",
  "document_added",
  "categories_updated",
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
    /** Why it was closed; only set while status is "closed". */
    closeReason: closeReason("close_reason"),
    assigneeId: text("assignee_id").references(() => users.id, { onDelete: "set null" }),
    followUpAt: timestamp("follow_up_at", { withTimezone: true }),
    /** Registrations: when the payment was confirmed (by Stripe or by hand). Starts the response clock. */
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** Candidates: when a CV was received (auto-set on upload, or ticked by hand once built/received). */
    cvReceivedAt: timestamp("cv_received_at", { withTimezone: true }),
    /** Candidates: when UK right to work (passport / share code / certificate) was verified by staff. */
    rightToWorkAt: timestamp("right_to_work_at", { withTimezone: true }),

    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    phoneNormalised: text("phone_normalised"),
    company: text("company"),
    location: text("location"),
    sector: text("sector"),
    categories: integer("categories").array(),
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

// Kept separate from the original answers, inbox searches and CSV exports.
export const recordNotes = pgTable("record_notes", {
  submissionId: uuid("submission_id").primaryKey().references(() => submissions.id, { onDelete: "cascade" }),
  rightToWork: text("right_to_work").notNull().default(""),
  support: text("support").notNull().default(""),
  expectations: text("expectations").notNull().default(""),
});

export const files = pgTable("files", {
  id: uuid("id").primaryKey().defaultRandom(),
  submissionId: uuid("submission_id")
    .notNull()
    .references(() => submissions.id, { onDelete: "cascade" }),
  isCv: boolean("is_cv").notNull().default(true),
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
    /** Team member who did it; null means the system did it. */
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    kind: activityKind("kind").notNull(),
    /** Ids, enum values and dates only — never names, contact details or note text. */
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_submission_idx").on(t.submissionId, t.createdAt)],
);

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
  },
  (t) => [index("notes_submission_idx").on(t.submissionId, t.createdAt)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
  count: integer("count").notNull(),
});

/**
 * A job placed with an employer. Belongs to the job seeker (or candidate registration) row it was
 * added from; counts come from this table, never from statuses, so one person is never counted twice.
 */
export const placements = pgTable(
  "placements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    employerName: text("employer_name").notNull(),
    /** Optional link to the employer's brief or registration (the hook for matching later). */
    employerSubmissionId: uuid("employer_submission_id").references(() => submissions.id, { onDelete: "set null" }),
    sector: text("sector"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }),
    rotation: text("rotation"),
    note: text("note"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("placements_submission_idx").on(t.submissionId),
    index("placements_employer_idx").on(t.employerSubmissionId),
    index("placements_start_idx").on(t.startDate),
  ],
);

/**
 * People erased on request. Holds only refs and keyed hashes of their email and phone, so a restored
 * backup can be cleaned of them again before it's used.
 */
export const erasures = pgTable("erasures", {
  id: uuid("id").primaryKey().defaultRandom(),
  refs: jsonb("refs").$type<string[]>().notNull(),
  identityHashes: jsonb("identity_hashes").$type<string[]>().notNull(),
  erasedBy: text("erased_by").references(() => users.id, { onDelete: "set null" }),
  erasedAt: timestamp("erased_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Stripe webhook events already handled, so a retried delivery is never applied twice. */
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A team member's saved inbox filters, shown in their sidebar. `query` is the inbox query string. */
export const savedViews = pgTable(
  "saved_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    query: text("query").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("saved_views_user_idx").on(t.userId)],
);

export const matchStage = pgEnum("match_stage", MATCH_STAGES);

/** A candidate put forward to an employer's brief or registration, and how far it has got. */
export const matches = pgTable(
  "matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    employerSubmissionId: uuid("employer_submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    candidateSubmissionId: uuid("candidate_submission_id")
      .notNull()
      .references(() => submissions.id, { onDelete: "cascade" }),
    stage: matchStage("stage").notNull().default("suggested"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("matches_pair_unique").on(t.employerSubmissionId, t.candidateSubmissionId),
    index("matches_candidate_idx").on(t.candidateSubmissionId),
  ],
);
