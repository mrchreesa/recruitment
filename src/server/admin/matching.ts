import "server-only";
import { and, desc, eq, inArray, notInArray, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { MATCH_STAGES, type MatchStage } from "@/lib/admin/constants";
import { candidateReadiness, missingChecksMessage } from "@/lib/admin/readiness";
import type { Db } from "@/server/db/client";
import { activity, matches, submissions, users } from "@/server/db/schema";
import { AdminError, touch, type Actor } from "./mutations";
import { longestWaiting, waitingCandidates } from "./categories";
import { candidateCategories, validCategories, waitingTime } from "@/lib/work-categories";
import { searchCondition } from "./queries";
import { EMPLOYER_TYPES, PLACEABLE } from "./workflow";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Matching: candidates put forward to an employer, with a stage. Each change is logged on both
 * records' history. Placements stay their own records — "Hired" is where someone adds one.
 */
export async function addMatch(db: Db, actor: Actor, employerId: string, candidateId: string, now: Date = new Date()): Promise<string> {
  if (!UUID.test(employerId) || !UUID.test(candidateId)) throw new AdminError("Unknown submission.");
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: submissions.id,
        type: submissions.type,
        status: submissions.status,
        paidAt: submissions.paidAt,
        cvReceivedAt: submissions.cvReceivedAt,
        rightToWorkAt: submissions.rightToWorkAt,
      })
      .from(submissions)
      .where(inArray(submissions.id, [employerId, candidateId]));
    const employer = rows.find((r) => r.id === employerId);
    const candidate = rows.find((r) => r.id === candidateId);
    if (!employer || !EMPLOYER_TYPES.includes(employer.type)) throw new AdminError("Candidates can only be put forward to employer briefs or registrations.");
    if (!candidate || !PLACEABLE.includes(candidate.type)) throw new AdminError("Only job seekers and candidate registrations can be put forward.");
    if (candidate.status === "awaiting_payment" || employer.status === "awaiting_payment") throw new AdminError("Mark the registration as paid first.");
    const readiness = candidateReadiness(candidate);
    if (!readiness.ready) throw new AdminError(missingChecksMessage(readiness.missing));

    const [match] = await tx
      .insert(matches)
      .values({ employerSubmissionId: employerId, candidateSubmissionId: candidateId, createdBy: actor.id, createdAt: now, updatedAt: now })
      .onConflictDoNothing()
      .returning({ id: matches.id });
    if (!match) throw new AdminError("They're already on this shortlist.");
    await tx.insert(activity).values([
      { submissionId: employerId, actorId: actor.id, kind: "match_added", data: { matchId: match.id, candidateId }, createdAt: now },
      { submissionId: candidateId, actorId: actor.id, kind: "match_added", data: { matchId: match.id, employerId }, createdAt: now },
    ]);
    await touch(tx, employerId, now);
    await touch(tx, candidateId, now);
    return match.id;
  });
}

async function loadMatch(tx: Pick<Db, "select">, id: string) {
  if (!UUID.test(id)) throw new AdminError("That match no longer exists.");
  const [m] = await tx.select().from(matches).where(eq(matches.id, id));
  if (!m) throw new AdminError("That match no longer exists.");
  return m;
}

export async function setMatchStage(db: Db, actor: Actor, matchId: string, stage: MatchStage, now: Date = new Date()): Promise<void> {
  if (!(MATCH_STAGES as readonly string[]).includes(stage)) throw new AdminError("Unknown stage.");
  await db.transaction(async (tx) => {
    const m = await loadMatch(tx, matchId);
    if (m.stage === stage) return;
    await tx.update(matches).set({ stage, updatedAt: now }).where(eq(matches.id, matchId));
    const data = { matchId, from: m.stage, to: stage };
    await tx.insert(activity).values([
      { submissionId: m.employerSubmissionId, actorId: actor.id, kind: "match_stage_changed", data: { ...data, candidateId: m.candidateSubmissionId }, createdAt: now },
      { submissionId: m.candidateSubmissionId, actorId: actor.id, kind: "match_stage_changed", data: { ...data, employerId: m.employerSubmissionId }, createdAt: now },
    ]);
    await touch(tx, m.employerSubmissionId, now);
    await touch(tx, m.candidateSubmissionId, now);
  });
}

export async function removeMatch(db: Db, actor: Actor, matchId: string, now: Date = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    const m = await loadMatch(tx, matchId);
    await tx.delete(matches).where(eq(matches.id, matchId));
    await tx.insert(activity).values([
      { submissionId: m.employerSubmissionId, actorId: actor.id, kind: "match_removed", data: { matchId, candidateId: m.candidateSubmissionId }, createdAt: now },
      { submissionId: m.candidateSubmissionId, actorId: actor.id, kind: "match_removed", data: { matchId, employerId: m.employerSubmissionId }, createdAt: now },
    ]);
    await touch(tx, m.employerSubmissionId, now);
    await touch(tx, m.candidateSubmissionId, now);
  });
}

/** Matches involving one record, with the other side's details. */
export async function matchesFor(db: Db, submissionId: string) {
  if (!UUID.test(submissionId)) return [];
  const employer = alias(submissions, "employer");
  const candidate = alias(submissions, "candidate");
  const author = alias(users, "author");
  return db
    .select({
      id: matches.id,
      stage: matches.stage,
      updatedAt: matches.updatedAt,
      employerId: matches.employerSubmissionId,
      employerName: employer.company,
      employerContact: employer.name,
      employerRef: employer.ref,
      candidateId: matches.candidateSubmissionId,
      candidateName: candidate.name,
      candidateRef: candidate.ref,
      candidateStatus: candidate.status,
      candidateLocation: candidate.location,
      createdByName: author.name,
    })
    .from(matches)
    .innerJoin(employer, eq(employer.id, matches.employerSubmissionId))
    .innerJoin(candidate, eq(candidate.id, matches.candidateSubmissionId))
    .leftJoin(author, eq(author.id, matches.createdBy))
    .where(or(eq(matches.employerSubmissionId, submissionId), eq(matches.candidateSubmissionId, submissionId)))
    .orderBy(desc(matches.updatedAt));
}

export type MatchRow = Awaited<ReturnType<typeof matchesFor>>[number];

/** Picker search: candidates to put forward, or employers to put someone forward to. */
export async function searchForMatch(db: Db, kind: "candidates" | "employers", q: string, categories: number[] = [], ready = false, page = 0) {
  if (!validCategories(categories) || !Number.isSafeInteger(page) || page < 0 || page > 10000) return [];
  const search = searchCondition(q);
  if (!search && (kind !== "candidates" || (!categories.length && !ready))) return [];
  const rows = await db
    .select({
      id: submissions.id,
      ref: submissions.ref,
      name: submissions.name,
      company: submissions.company,
      location: submissions.location,
      sector: submissions.sector,
      categories: submissions.categories,
      createdAt: submissions.createdAt,
      status: submissions.status,
      paidAt: submissions.paidAt,
      cvReceivedAt: submissions.cvReceivedAt,
      rightToWorkAt: submissions.rightToWorkAt,
    })
    .from(submissions)
    .where(and(kind === "candidates"
      ? waitingCandidates(categories, ready)
      : and(inArray(submissions.type, EMPLOYER_TYPES), notInArray(submissions.status, ["archived", "awaiting_payment"])), search))
    .orderBy(...(kind === "candidates" ? longestWaiting : [desc(submissions.createdAt)]))
    .limit(9).offset(page * 8);

  return rows.map(({ paidAt, cvReceivedAt, rightToWorkAt, createdAt, categories, ...rest }) => {
    if (kind !== "candidates") return { ...rest, categories: [], waiting: "", ready: true, missing: [] as ReturnType<typeof candidateReadiness>["missing"] };
    const r = candidateReadiness({ status: rest.status, paidAt, cvReceivedAt, rightToWorkAt });
    return { ...rest, categories: candidateCategories({ categories, sector: rest.sector }), waiting: waitingTime(paidAt ?? createdAt, new Date()), ready: r.ready, missing: r.missing };
  });
}
