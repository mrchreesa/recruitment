import "server-only";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { InboxFilters } from "@/lib/admin/search-params";
import type { Db } from "@/server/db/client";
import { placements, submissions, users } from "@/server/db/schema";
import { endOfTodayUk, filterConditions, startOfTodayUk, UK } from "./queries";
import { EMPLOYER_TYPES } from "./workflow";

const OPEN = notInArray(submissions.status, ["closed", "archived", "placed", "awaiting_payment"]);

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Monday of the UK week containing `now`, as YYYY-MM-DD. */
export function mondayOf(now: Date): string {
  const today = formatInTimeZone(now, UK, "yyyy-MM-dd");
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(today, dow === 0 ? -6 : 1 - dow);
}

const ukMidnight = (day: string) => fromZonedTime(`${day}T00:00:00`, UK);

/** Everything the Today screen needs, in four small queries. */
export async function todayData(db: Db, meId: string, now: Date = new Date()) {
  const dayStart = startOfTodayUk(now);
  const dayEnd = endOfTodayUk(now);
  const weekStart = ukMidnight(mondayOf(now));
  const monthStart = ukMidnight(`${formatInTimeZone(now, UK, "yyyy-MM")}-01`);
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000);

  const assignee = alias(users, "assignee");
  const row = {
    id: submissions.id,
    ref: submissions.ref,
    type: submissions.type,
    status: submissions.status,
    name: submissions.name,
    phone: submissions.phone,
    company: submissions.company,
    location: submissions.location,
    sector: submissions.sector,
    createdAt: submissions.createdAt,
    paidAt: submissions.paidAt,
    followUpAt: submissions.followUpAt,
    scheduledFor: submissions.scheduledFor,
    meetingType: submissions.meetingType,
    assigneeId: submissions.assigneeId,
    assigneeName: assignee.name,
  };

  const [firstCalls, followUps, bookings, [week], [picked], [placed]] = await Promise.all([
    db
      .select(row)
      .from(submissions)
      .leftJoin(assignee, eq(assignee.id, submissions.assigneeId))
      .where(and(eq(submissions.status, "new"), ne(submissions.type, "booking")))
      .orderBy(sql`coalesce(${submissions.paidAt}, ${submissions.createdAt}) asc`)
      .limit(100),
    db
      .select(row)
      .from(submissions)
      .leftJoin(assignee, eq(assignee.id, submissions.assigneeId))
      .where(and(isNotNull(submissions.followUpAt), lte(submissions.followUpAt, dayEnd), OPEN))
      .orderBy(sql`(${submissions.assigneeId} = ${meId}) desc nulls last`, asc(submissions.followUpAt))
      .limit(100),
    db
      .select(row)
      .from(submissions)
      .leftJoin(assignee, eq(assignee.id, submissions.assigneeId))
      .where(
        and(
          eq(submissions.type, "booking"),
          gte(submissions.scheduledFor, dayStart),
          lte(submissions.scheduledFor, dayEnd),
          notInArray(submissions.status, ["closed", "archived"]),
        ),
      )
      .orderBy(asc(submissions.scheduledFor)),
    db
      .select({ n: count() })
      .from(submissions)
      .where(and(gte(submissions.createdAt, weekStart), ne(submissions.status, "awaiting_payment"))),
    db
      .select({
        total: count(),
        picked: sql<number>`count(*) filter (where ${submissions.status} not in ('new'))`.mapWith(Number),
      })
      .from(submissions)
      .where(and(gte(submissions.createdAt, monthAgo), ne(submissions.status, "awaiting_payment"), ne(submissions.type, "booking"))),
    db.select({ n: count() }).from(placements).where(gte(placements.createdAt, monthStart)),
  ]);

  return {
    firstCalls,
    followUps,
    bookings,
    stats: {
      newThisWeek: week.n,
      pickedUpRate: picked.total ? Math.round((picked.picked / picked.total) * 100) : null,
      pickedUpBase: picked.total,
      placementsThisMonth: placed.n,
    },
  };
}

export type TodayRow = Awaited<ReturnType<typeof todayData>>["firstCalls"][number];

/** Bookings in the UK week starting `weekStart` (a Monday), plus any that didn't pick a time. */
export async function calendarWeek(db: Db, weekStart: string) {
  const from = ukMidnight(weekStart);
  const to = ukMidnight(addDays(weekStart, 7));
  const assignee = alias(users, "assignee");
  const select = {
    id: submissions.id,
    ref: submissions.ref,
    status: submissions.status,
    name: submissions.name,
    company: submissions.company,
    scheduledFor: submissions.scheduledFor,
    meetingType: submissions.meetingType,
    topic: sql<string | null>`${submissions.payload}->>'topic'`,
    /** The UK day they picked (bookings can pick a day without a time). */
    day: sql<string | null>`${submissions.payload}->>'day'`,
    assigneeName: assignee.name,
    createdAt: submissions.createdAt,
  };
  const dayField = sql`${submissions.payload}->>'day'`;
  const [scheduled, unscheduled] = await Promise.all([
    db
      .select(select)
      .from(submissions)
      .leftJoin(assignee, eq(assignee.id, submissions.assigneeId))
      .where(
        and(
          eq(submissions.type, "booking"),
          ne(submissions.status, "archived"),
          or(
            and(gte(submissions.scheduledFor, from), lt(submissions.scheduledFor, to)),
            and(isNull(submissions.scheduledFor), sql`${dayField} >= ${weekStart}`, sql`${dayField} < ${addDays(weekStart, 7)}`),
          ),
        ),
      )
      .orderBy(sql`${dayField} asc`, sql`${submissions.scheduledFor} asc nulls last`),
    db
      .select(select)
      .from(submissions)
      .leftJoin(assignee, eq(assignee.id, submissions.assigneeId))
      .where(and(eq(submissions.type, "booking"), isNull(submissions.scheduledFor), sql`${dayField} is null`, notInArray(submissions.status, ["closed", "archived"])))
      .orderBy(desc(submissions.createdAt))
      .limit(50),
  ]);
  return { scheduled, unscheduled, days: Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)) };
}

export type CalendarBooking = Awaited<ReturnType<typeof calendarWeek>>["scheduled"][number];

export type PlacementFilters = { month?: string | null; employer?: string | null };

function placementConditions(f: PlacementFilters): SQL | undefined {
  const where: SQL[] = [];
  if (f.month && /^\d{4}-\d{2}$/.test(f.month)) {
    const [y, m] = f.month.split("-").map(Number);
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    where.push(gte(placements.startDate, `${f.month}-01`), lt(placements.startDate, `${next}-01`));
  }
  const employer = f.employer?.trim().slice(0, 100);
  if (employer) where.push(ilike(placements.employerName, `%${employer.replace(/[\\%_]/g, (c) => `\\${c}`)}%`));
  return where.length ? and(...where) : undefined;
}

/** All placements, newest start first, with who was placed and who recorded it. */
export async function listPlacements(db: Db, f: PlacementFilters = {}, limit = 500, extra?: SQL) {
  const candidate = alias(submissions, "candidate");
  const employer = alias(submissions, "employer");
  const author = alias(users, "author");
  return db
    .select({
      id: placements.id,
      submissionId: placements.submissionId,
      candidateName: candidate.name,
      candidateRef: candidate.ref,
      candidatePhone: candidate.phone,
      candidateEmail: candidate.email,
      employerName: placements.employerName,
      employerSubmissionId: placements.employerSubmissionId,
      employerRef: employer.ref,
      sector: placements.sector,
      startDate: placements.startDate,
      endDate: placements.endDate,
      rotation: placements.rotation,
      note: placements.note,
      createdBy: placements.createdBy,
      createdByName: author.name,
      createdAt: placements.createdAt,
    })
    .from(placements)
    .innerJoin(candidate, eq(candidate.id, placements.submissionId))
    .leftJoin(employer, eq(employer.id, placements.employerSubmissionId))
    .leftJoin(author, eq(author.id, placements.createdBy))
    .where(and(placementConditions(f), extra))
    .orderBy(desc(placements.startDate), desc(placements.createdAt))
    .limit(limit);
}

export type PlacementRow = Awaited<ReturnType<typeof listPlacements>>[number];

/** Placements involving one record — as the person placed, or as the employer. */
export async function placementsFor(db: Db, submissionId: string) {
  return listPlacements(db, {}, 200, or(eq(placements.submissionId, submissionId), eq(placements.employerSubmissionId, submissionId)));
}

/** Employer briefs and registrations to link a placement to. */
export async function employerOptions(db: Db) {
  return db
    .select({ id: submissions.id, ref: submissions.ref, company: submissions.company, name: submissions.name })
    .from(submissions)
    .where(and(inArray(submissions.type, EMPLOYER_TYPES), ne(submissions.status, "archived")))
    .orderBy(desc(submissions.createdAt))
    .limit(300);
}

export const EXPORT_LIMIT = 5000;

/** Full rows for CSV export: the current filters (ignoring paging), or a picked set of ids. */
export async function exportRows(db: Db, source: { filters: InboxFilters } | { ids: string[] }, meId: string, now: Date = new Date()) {
  const assignee = alias(users, "assignee");
  const where =
    "ids" in source
      ? inArray(submissions.id, source.ids.length ? source.ids : ["00000000-0000-0000-0000-000000000000"])
      : and(...filterConditions(source.filters, meId, now));
  return db
    .select({ s: submissions, assigneeName: assignee.name })
    .from(submissions)
    .leftJoin(assignee, eq(assignee.id, submissions.assigneeId))
    .where(where)
    .orderBy(desc(submissions.createdAt))
    .limit(EXPORT_LIMIT);
}

/** Booking ids that share a start time with another booking (likely clashes). */
export function clashes(bookings: { id: string; scheduledFor: Date | null; status: string }[]): Set<string> {
  const byTime = new Map<number, string[]>();
  for (const b of bookings) {
    if (!b.scheduledFor || b.status === "closed") continue;
    const k = b.scheduledFor.getTime();
    byTime.set(k, [...(byTime.get(k) ?? []), b.id]);
  }
  return new Set([...byTime.values()].filter((ids) => ids.length > 1).flat());
}

