import "server-only";
import { and, arrayOverlaps, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { candidateCategories, validCategories, workCategories } from "@/lib/work-categories";
import { OPEN_STATUSES } from "@/lib/admin/constants";
import { isCandidateType } from "@/lib/admin/record-notes";
import type { Db } from "@/server/db/client";
import { activity, submissions } from "@/server/db/schema";
import { AdminError, type Actor } from "./mutations";

export const longestWaiting = [sql`coalesce(${submissions.paidAt}, ${submissions.createdAt}) asc`, asc(submissions.id)];

// Use the same waiting list and checks in the inbox, export and employer shortlist.
export function waitingCandidates(numbers: number[], ready: boolean) {
  const original = workCategories.filter((c) => numbers.includes(c.number)).map((c) => c.name);
  return and(
    inArray(submissions.type, ["candidate_registration", "job_seeker"]),
    inArray(submissions.status, [...OPEN_STATUSES]),
    numbers.length ? or(
      arrayOverlaps(submissions.categories, numbers),
      and(isNull(submissions.categories), inArray(submissions.sector, original)),
    ) : undefined,
    ready ? and(isNotNull(submissions.paidAt), isNotNull(submissions.cvReceivedAt), isNotNull(submissions.rightToWorkAt)) : undefined,
  )!;
}

export async function saveCategories(db: Db, actor: Actor, id: string, next: number[], previous: number[]) {
  if (!validCategories(next) || !validCategories(previous)) throw new AdminError("Choose categories from 1 to 8.");
  const categories = [...next].sort((a, b) => a - b);
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ type: submissions.type, sector: submissions.sector, categories: submissions.categories })
      .from(submissions).where(eq(submissions.id, id)).for("update");
    if (!row || !isCandidateType(row.type)) throw new AdminError("Choose a candidate record.");
    const current = candidateCategories(row);
    if (current.join() !== previous.join()) throw new AdminError("Categories have changed. Refresh before editing again.");
    if (current.join() === categories.join()) return;
    const now = new Date();
    await tx.update(submissions).set({ categories, updatedAt: now, lastActivityAt: now }).where(eq(submissions.id, id));
    await tx.insert(activity).values({ submissionId: id, actorId: actor.id, kind: "categories_updated", data: { categories } });
  });
}
