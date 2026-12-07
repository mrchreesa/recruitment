import "server-only";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { CANDIDATE_CHECKS, MANUAL_STATUSES, type CandidateCheck, type CloseReason } from "@/lib/admin/constants";
import { candidateReadiness, missingChecksMessage } from "@/lib/admin/readiness";
import type { SubmissionStatus, SubmissionType } from "@/lib/forms/definitions";
import type { Db } from "@/server/db/client";
import { activity, erasures, files, placements, submissions } from "@/server/db/schema";
import type { AlertInput } from "@/server/notify/alert";
import { identityHashes } from "./identity";
import { AdminError, assign, currentStatus, setStatus, touch, type Actor } from "./mutations";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const PLACEABLE: SubmissionType[] = ["job_seeker", "candidate_registration"];
export const EMPLOYER_TYPES: SubmissionType[] = ["employer_brief", "employer_registration"];

function checkIds(ids: string[], max: number): string[] {
  const unique = [...new Set(ids)];
  if (unique.length === 0) throw new AdminError("Pick at least one submission.");
  if (unique.length > max) throw new AdminError(`You can change up to ${max} at a time.`);
  if (!unique.every((id) => UUID.test(id))) throw new AdminError("Unknown submission.");
  return unique;
}

/* ------------------------------------------------------------------ */
/* Payment                                                             */
/* ------------------------------------------------------------------ */

/**
 * Moves an unpaid registration into the inbox. Used by "Mark as paid" and by the Stripe webhook
 * (actor null = the system). Returns the team alert to send, or null if it was already paid.
 */
export async function markPaid(
  db: Db,
  actor: Actor | null,
  id: string,
  via: "manual" | "stripe",
  now: Date = new Date(),
): Promise<AlertInput | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(submissions).where(eq(submissions.id, id)).for("update");
    if (!row) throw new AdminError("That submission no longer exists.");
    if (row.status !== "awaiting_payment") return null;
    await tx.update(submissions).set({ status: "new", paidAt: now }).where(eq(submissions.id, id));
    await tx.insert(activity).values({
      submissionId: id,
      actorId: actor?.id ?? null,
      kind: "status_changed",
      data: { from: "awaiting_payment", to: "new", via },
      createdAt: now,
    });
    await touch(tx, id, now);
    return {
      id: row.id,
      ref: row.ref,
      type: row.type,
      name: row.name,
      email: row.email,
      phone: row.phone ?? undefined,
      company: row.company ?? undefined,
    };
  });
}

/**
 * The unpaid-or-paid registration of `type` a Stripe payment belongs to: by our ref
 * (client_reference_id, which must carry that type's prefix), else the latest unpaid one of that
 * type for the payer's email. The caller decides `type` from which Payment Link was used.
 */
export async function findRegistrationForPayment(
  db: Db,
  type: "candidate_registration" | "employer_registration",
  match: { ref?: string | null; email?: string | null },
): Promise<string | null> {
  const prefix = type === "candidate_registration" ? "CR" : "ER";
  const ref = match.ref?.trim().toUpperCase();
  if (ref && new RegExp(`^${prefix}-\\d{1,9}$`).test(ref)) {
    const [row] = await db
      .select({ id: submissions.id })
      .from(submissions)
      .where(and(eq(submissions.ref, ref), eq(submissions.type, type)));
    if (row) return row.id;
  }
  const email = match.email?.trim().toLowerCase();
  if (email) {
    const [row] = await db
      .select({ id: submissions.id })
      .from(submissions)
      .where(and(eq(submissions.email, email), eq(submissions.status, "awaiting_payment"), eq(submissions.type, type)))
      .orderBy(desc(submissions.createdAt))
      .limit(1);
    if (row) return row.id;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Candidate compliance checks                                         */
/* ------------------------------------------------------------------ */

/**
 * Ticks or unticks one of the three pre-submission checks on a candidate (CV received, £30 fee
 * paid, UK right to work verified). All three must be ticked before putting them forward or placing.
 */
export async function setCandidateCheck(
  db: Db,
  actor: Actor,
  id: string,
  check: CandidateCheck,
  checked: boolean,
  now: Date = new Date(),
): Promise<void> {
  if (!UUID.test(id)) throw new AdminError("That submission no longer exists.");
  if (!(CANDIDATE_CHECKS as readonly string[]).includes(check)) throw new AdminError("Unknown check.");

  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        type: submissions.type,
        status: submissions.status,
        paidAt: submissions.paidAt,
        cvReceivedAt: submissions.cvReceivedAt,
        rightToWorkAt: submissions.rightToWorkAt,
      })
      .from(submissions)
      .where(eq(submissions.id, id))
      .for("update");
    if (!row) throw new AdminError("That submission no longer exists.");
    if (!PLACEABLE.includes(row.type)) throw new AdminError("Compliance checks only apply to candidates.");
    if (check === "paid") {
      if (row.status === "awaiting_payment") throw new AdminError("Use Mark as paid to confirm payment first.");
      if (row.type === "candidate_registration" && !checked) {
        throw new AdminError("Confirmed registration payments can't be unticked.");
      }
    }

    const current =
      check === "cv" ? row.cvReceivedAt : check === "paid" ? row.paidAt : row.rightToWorkAt;
    if (Boolean(current) === checked) return;

    const patch =
      check === "cv"
        ? { cvReceivedAt: checked ? now : null }
        : check === "paid"
          ? { paidAt: checked ? now : null }
          : { rightToWorkAt: checked ? now : null };

    await tx.update(submissions).set(patch).where(eq(submissions.id, id));
    await tx.insert(activity).values({
      submissionId: id,
      actorId: actor.id,
      kind: "check_updated",
      data: { check, checked },
      createdAt: now,
    });
    await touch(tx, id, now);
  });
}

/* ------------------------------------------------------------------ */
/* Placements                                                          */
/* ------------------------------------------------------------------ */

export type PlacementInput = {
  employerName: string;
  employerSubmissionId?: string | null;
  sector?: string | null;
  startDate: string;
  endDate?: string | null;
  rotation?: string | null;
  note?: string | null;
};

function clean(value: string | null | undefined, max: number, label: string): string | null {
  const text = value?.trim() ?? "";
  if (text.length > max) throw new AdminError(`${label} can be up to ${max} characters.`);
  return text || null;
}

function realDay(day: string): boolean {
  return DAY.test(day) && new Date(`${day}T12:00:00Z`).toISOString().slice(0, 10) === day;
}

/** Records a placement and marks the row Placed. A person can have several placements over time. */
export async function addPlacement(db: Db, actor: Actor, submissionId: string, input: PlacementInput, now: Date = new Date()): Promise<string> {
  const employerName = clean(input.employerName, 200, "Employer");
  if (!employerName) throw new AdminError("Who are they working for? Add the employer's name.");
  if (!realDay(input.startDate)) throw new AdminError("Add a valid start date.");
  const endDate = input.endDate ? input.endDate : null;
  if (endDate && (!realDay(endDate) || endDate < input.startDate)) throw new AdminError("The end date must be on or after the start date.");
  const values = {
    employerName,
    sector: clean(input.sector, 120, "Sector"),
    rotation: clean(input.rotation, 200, "Rotation"),
    note: clean(input.note, 2000, "The note"),
  };

  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        type: submissions.type,
        status: submissions.status,
        paidAt: submissions.paidAt,
        cvReceivedAt: submissions.cvReceivedAt,
        rightToWorkAt: submissions.rightToWorkAt,
      })
      .from(submissions)
      .where(eq(submissions.id, submissionId));
    if (!row) throw new AdminError("That submission no longer exists.");
    if (!PLACEABLE.includes(row.type)) throw new AdminError("Placements can only be added to job seekers and candidate registrations.");
    if (row.status === "awaiting_payment") throw new AdminError("Mark this registration as paid first.");
    const readiness = candidateReadiness(row);
    if (!readiness.ready) throw new AdminError(missingChecksMessage(readiness.missing));

    let employerSubmissionId: string | null = null;
    if (input.employerSubmissionId) {
      if (!UUID.test(input.employerSubmissionId)) throw new AdminError("Unknown employer record.");
      const [employer] = await tx
        .select({ id: submissions.id })
        .from(submissions)
        .where(and(eq(submissions.id, input.employerSubmissionId), inArray(submissions.type, EMPLOYER_TYPES)));
      if (!employer) throw new AdminError("That employer record no longer exists.");
      employerSubmissionId = employer.id;
    }

    const [placement] = await tx
      .insert(placements)
      .values({ submissionId, ...values, employerSubmissionId, startDate: input.startDate, endDate, createdBy: actor.id, createdAt: now })
      .returning({ id: placements.id });
    await tx.insert(activity).values({
      submissionId,
      actorId: actor.id,
      kind: "placement_added",
      data: { placementId: placement.id, startDate: input.startDate, ...(employerSubmissionId ? { employerSubmissionId } : {}) },
      createdAt: now,
    });
    if (row.status !== "placed") {
      await tx.update(submissions).set({ status: "placed", closeReason: null }).where(eq(submissions.id, submissionId));
      await tx.insert(activity).values({ submissionId, actorId: actor.id, kind: "status_changed", data: { from: row.status, to: "placed" }, createdAt: now });
    }
    await touch(tx, submissionId, now);
    return placement.id;
  });
}

/** Removes a placement added by mistake (its author or an admin). The last one going moves the row back to In progress. */
export async function removePlacement(db: Db, actor: Actor, placementId: string, now: Date = new Date()): Promise<void> {
  if (!UUID.test(placementId)) throw new AdminError("That placement no longer exists.");
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(placements).where(eq(placements.id, placementId));
    if (!p) throw new AdminError("That placement no longer exists.");
    if (p.createdBy !== actor.id && actor.role !== "admin") throw new AdminError("Only the person who added it, or an admin, can remove a placement.");
    await tx.delete(placements).where(eq(placements.id, placementId));
    await tx.insert(activity).values({ submissionId: p.submissionId, actorId: actor.id, kind: "placement_removed", data: { placementId }, createdAt: now });

    const [{ left }] = await tx.select({ left: count() }).from(placements).where(eq(placements.submissionId, p.submissionId));
    const { status } = await currentStatus(tx, p.submissionId);
    if (left === 0 && status === "placed") {
      await tx.update(submissions).set({ status: "in_progress" }).where(eq(submissions.id, p.submissionId));
      await tx.insert(activity).values({
        submissionId: p.submissionId,
        actorId: actor.id,
        kind: "status_changed",
        data: { from: "placed", to: "in_progress" },
        createdAt: now,
      });
    }
    await touch(tx, p.submissionId, now);
  });
}

/* ------------------------------------------------------------------ */
/* Bulk changes                                                        */
/* ------------------------------------------------------------------ */

export const BULK_LIMIT = 200;
export type BulkResult = { updated: number; skipped: number };

/** Applies one status to many rows. Rows that can't take it (e.g. unpaid registrations) are skipped and counted. */
export async function bulkSetStatus(
  db: Db,
  actor: Actor,
  ids: string[],
  status: SubmissionStatus,
  reason: CloseReason | null = null,
  now: Date = new Date(),
): Promise<BulkResult> {
  if (!(MANUAL_STATUSES as readonly string[]).includes(status)) throw new AdminError("That status can't be set by hand.");
  const result: BulkResult = { updated: 0, skipped: 0 };
  for (const id of checkIds(ids, BULK_LIMIT)) {
    try {
      await setStatus(db, actor, id, status, reason, now);
      result.updated++;
    } catch (error) {
      if (!(error instanceof AdminError)) throw error;
      result.skipped++;
    }
  }
  return result;
}

export async function bulkAssign(db: Db, actor: Actor, ids: string[], assigneeId: string | null, now: Date = new Date()): Promise<BulkResult> {
  const result: BulkResult = { updated: 0, skipped: 0 };
  for (const id of checkIds(ids, BULK_LIMIT)) {
    try {
      await assign(db, actor, id, assigneeId, now);
      result.updated++;
    } catch (error) {
      if (!(error instanceof AdminError)) throw error;
      if (error.message.includes("isn't on the team")) throw error; // same for every row
      result.skipped++;
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Erasure (admins only)                                               */
/* ------------------------------------------------------------------ */

/**
 * Permanently deletes a person's submissions with their notes, placements, files and history, on
 * their request. Keeps one audit line (refs only) and keyed hashes of their email/phone so a
 * restored backup can be cleaned again. Returns the CV paths for the caller to delete from storage.
 */
export async function erasePeople(
  db: Db,
  actor: Actor,
  input: { primaryId: string; ids: string[]; confirmName: string },
  now: Date = new Date(),
): Promise<{ refs: string[]; blobPathnames: string[] }> {
  if (actor.role !== "admin") throw new AdminError("Only admins can erase people.");
  const ids = checkIds(input.ids, 50);
  if (!ids.includes(input.primaryId)) throw new AdminError("Keep the record you started from ticked.");

  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: submissions.id, ref: submissions.ref, name: submissions.name, email: submissions.email, phone: submissions.phone, phoneNormalised: submissions.phoneNormalised })
      .from(submissions)
      .where(inArray(submissions.id, ids));
    if (rows.length !== ids.length) throw new AdminError("Some of those submissions no longer exist — refresh and try again.");
    const primary = rows.find((r) => r.id === input.primaryId)!;
    const typed = input.confirmName.trim().replace(/\s+/g, " ").toLowerCase();
    if (typed !== primary.name.trim().replace(/\s+/g, " ").toLowerCase()) throw new AdminError("Type their name exactly as shown to confirm.");

    const blobPathnames = (await tx.select({ p: files.blobPathname }).from(files).where(inArray(files.submissionId, ids))).map((f) => f.p);
    const refs = rows.map((r) => r.ref).sort();
    const hashes = [...new Set(rows.flatMap((r) => identityHashes(r)))];

    await tx.insert(erasures).values({ refs, identityHashes: hashes, erasedBy: actor.id, erasedAt: now });
    // Cascades remove files, notes, placements and per-record history; links from other people's placements are cleared.
    await tx.delete(submissions).where(inArray(submissions.id, ids));
    await tx.insert(activity).values({ actorId: actor.id, kind: "erased", data: { refs, count: refs.length }, createdAt: now });
    return { refs, blobPathnames };
  });
}
