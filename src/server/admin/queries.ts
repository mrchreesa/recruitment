import "server-only";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { longestWaiting, waitingCandidates } from "./categories";
import type { Actor } from "./mutations";
import { alias } from "drizzle-orm/pg-core";
import type { InboxFilters } from "@/lib/admin/search-params";
import { SUBMISSION_TYPES, type SubmissionType } from "@/lib/forms/definitions";
import { normalisePhone } from "@/lib/forms/phone";
import type { Db } from "@/server/db/client";
import { activity, files, notes, recordNotes, submissions, users } from "@/server/db/schema";

export const PAGE_SIZE = 50;

export const UK = "Europe/London";
const REGISTRATION_TYPES: SubmissionType[] = ["candidate_registration", "employer_registration"];

/** Midnight at the start of today, UK time. */
export function startOfTodayUk(now: Date = new Date()): Date {
  return fromZonedTime(`${formatInTimeZone(now, UK, "yyyy-MM-dd")}T00:00:00`, UK);
}

/** End of today, UK time — "follow-up due" means due today or overdue. */
export function endOfTodayUk(now: Date = new Date()): Date {
  return fromZonedTime(`${formatInTimeZone(now, UK, "yyyy-MM-dd")}T23:59:59.999`, UK);
}

export function searchCondition(q: string): SQL | undefined {
  const term = q.trim().slice(0, 100);
  if (!term) return undefined;
  const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const parts: SQL[] = [
    sql`${submissions.search} @@ websearch_to_tsquery('english', ${term})`,
    ilike(submissions.name, like),
    ilike(submissions.email, like),
    ilike(submissions.company, like),
    ilike(submissions.ref, like),
  ];
  // Phone numbers match however they're typed: 07984 690625, +44 7984 690625, 07984690625…
  const digits = term.replace(/\D/g, "");
  if (digits.length >= 6) {
    const normalised = normalisePhone(term);
    parts.push(normalised ? eq(submissions.phoneNormalised, normalised) : ilike(submissions.phoneNormalised, `%${digits.slice(1)}%`));
  }
  return or(...parts);
}

export function filterConditions(f: InboxFilters, meId: string, now: Date): SQL[] {
  const where: SQL[] = [];
  if (f.view !== "all") where.push(eq(submissions.type, f.view));

  if (f.status.length) {
    where.push(inArray(submissions.status, f.status));
  } else {
    // Default inbox: hide archived, and unpaid registrations outside the Registrations views.
    where.push(ne(submissions.status, "archived"));
    if (!REGISTRATION_TYPES.includes(f.view as SubmissionType)) where.push(ne(submissions.status, "awaiting_payment"));
  }

  if (f.assignee === "me") where.push(eq(submissions.assigneeId, meId));
  else if (f.assignee === "unassigned") where.push(isNull(submissions.assigneeId));
  else if (f.assignee) where.push(eq(submissions.assigneeId, f.assignee));

  const search = searchCondition(f.q);
  if (search) where.push(search);

  if (f.from) where.push(gte(submissions.createdAt, f.from));
  if (f.to) where.push(lt(submissions.createdAt, new Date(f.to.getTime() + 86_400_000)));
  if (f.location) where.push(eq(submissions.location, f.location));
  if (f.sector) where.push(eq(submissions.sector, f.sector));
  if (f.categories.length || f.ready || f.sort === "waiting") where.push(waitingCandidates(f.categories, f.ready));
  if (f.cv) where.push(sql`exists (select 1 from ${files} where ${files.submissionId} = ${submissions.id} and ${files.isCv})`);
  if (f.due) where.push(and(isNotNull(submissions.followUpAt), lte(submissions.followUpAt, endOfTodayUk(now)))!);
  return where;
}

export type InboxRow = Awaited<ReturnType<typeof listSubmissions>>["rows"][number];

export async function listSubmissions(db: Db, f: InboxFilters, meId: string, now: Date = new Date()) {
  const where = and(...filterConditions(f, meId, now));
  const page = Math.max(1, f.page);

  const order =
    f.sort === "waiting" ? longestWaiting : f.sort === "oldest"
      ? [asc(submissions.createdAt)]
      : f.sort === "follow_up"
        ? [sql`${submissions.followUpAt} asc nulls last`, desc(submissions.createdAt)]
        : [desc(submissions.createdAt)];

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: submissions.id,
        ref: submissions.ref,
        type: submissions.type,
        status: submissions.status,
        name: submissions.name,
        email: submissions.email,
        phone: submissions.phone,
        company: submissions.company,
        location: submissions.location,
        sector: submissions.sector,
        categories: submissions.categories,
        scheduledFor: submissions.scheduledFor,
        meetingType: submissions.meetingType,
        followUpAt: submissions.followUpAt,
        paidAt: submissions.paidAt,
        cvReceivedAt: submissions.cvReceivedAt,
        rightToWorkAt: submissions.rightToWorkAt,
        createdAt: submissions.createdAt,
        assigneeId: submissions.assigneeId,
        assigneeName: users.name,
        availability: sql<string | null>`${submissions.payload}->>'availability'`,
        staffCount: sql<string | null>`${submissions.payload}->>'staffCount'`,
        urgency: sql<string | null>`${submissions.payload}->>'urgency'`,
        reason: sql<string | null>`${submissions.payload}->>'reason'`,
        topic: sql<string | null>`${submissions.payload}->>'topic'`,
        message: sql<string | null>`left(${submissions.payload}->>'message', 140)`,
        hasCv: sql<boolean>`exists(select 1 from ${files} where ${files.submissionId} = ${submissions.id} and ${files.isCv})`,
      })
      .from(submissions)
      .leftJoin(users, eq(users.id, submissions.assigneeId))
      .where(where)
      .orderBy(...order)
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(submissions).where(where),
  ]);

  return { rows, total, page, pageSize: PAGE_SIZE };
}

/** Sidebar badges: New per type, plus my follow-ups due today. */
export async function inboxCounts(db: Db, meId: string, now: Date = new Date()) {
  const byType = await db
    .select({ type: submissions.type, n: count() })
    .from(submissions)
    .where(eq(submissions.status, "new"))
    .groupBy(submissions.type);
  const [{ due }] = await db
    .select({ due: count() })
    .from(submissions)
    .where(
      and(
        eq(submissions.assigneeId, meId),
        isNotNull(submissions.followUpAt),
        lte(submissions.followUpAt, endOfTodayUk(now)),
        notInArray(submissions.status, ["closed", "archived", "placed"]),
      ),
    );
  const newByType = Object.fromEntries(SUBMISSION_TYPES.map((t) => [t, 0])) as Record<SubmissionType, number>;
  for (const row of byType) newByType[row.type] = row.n;
  const totalNew = Object.values(newByType).reduce((a, b) => a + b, 0);
  return { newByType, totalNew, myDue: due };
}

export type SubmissionDetail = NonNullable<Awaited<ReturnType<typeof getSubmissionDetail>>>;

export async function getSubmissionDetail(db: Db, id: string, viewer?: Actor) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [submission] = await db
    .select({ s: submissions, assigneeName: users.name })
    .from(submissions)
    .leftJoin(users, eq(users.id, submissions.assigneeId))
    .where(eq(submissions.id, id));
  if (!submission) return null;
  const s = submission.s;

  const author = alias(users, "author");
  const actor = alias(users, "actor");

  const includeSupport = viewer?.role === "admin";
  const [sections, fileRows, noteRows, events, related] = await Promise.all([
    db.select({
      rightToWork: recordNotes.rightToWork,
      expectations: recordNotes.expectations,
      support: includeSupport ? recordNotes.support : sql<null>`null`,
    }).from(recordNotes).where(eq(recordNotes.submissionId, id)),
    db.select().from(files).where(eq(files.submissionId, id)).orderBy(asc(files.createdAt)),
    db
      .select({
        id: notes.id,
        body: notes.body,
        createdAt: notes.createdAt,
        editedAt: notes.editedAt,
        authorId: notes.authorId,
        authorName: author.name,
      })
      .from(notes)
      .leftJoin(author, eq(author.id, notes.authorId))
      .where(eq(notes.submissionId, id))
      .orderBy(desc(notes.createdAt)),
    db
      .select({ id: activity.id, kind: activity.kind, data: activity.data, createdAt: activity.createdAt, actorName: actor.name })
      .from(activity)
      .leftJoin(actor, eq(actor.id, activity.actorId))
      .where(eq(activity.submissionId, id))
      .orderBy(desc(activity.createdAt)),
    db
      .select({ id: submissions.id, ref: submissions.ref, type: submissions.type, status: submissions.status, createdAt: submissions.createdAt })
      .from(submissions)
      .where(
        and(
          ne(submissions.id, id),
          s.phoneNormalised
            ? or(eq(submissions.email, s.email), eq(submissions.phoneNormalised, s.phoneNormalised))
            : eq(submissions.email, s.email),
        ),
      )
      .orderBy(desc(submissions.createdAt))
      .limit(20),
  ]);

  return {
    sectionNotes: {
      rightToWork: sections[0]?.rightToWork ?? "",
      expectations: sections[0]?.expectations ?? "",
      support: includeSupport ? sections[0]?.support ?? "" : null,
    },
    submission: s, assigneeName: submission.assigneeName, files: fileRows, notes: noteRows,
    events: includeSupport ? events : events.filter((event) => event.kind !== "section_updated" || event.data.section !== "support"),
    related,
  };
}

export async function listTeam(db: Db) {
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, disabledAt: users.disabledAt, createdAt: users.createdAt })
    .from(users)
    .orderBy(asc(users.disabledAt), asc(users.name));
}

/** People who can be assigned work. */
export async function listAssignees(db: Db) {
  return db.select({ id: users.id, name: users.name }).from(users).where(isNull(users.disabledAt)).orderBy(asc(users.name));
}
