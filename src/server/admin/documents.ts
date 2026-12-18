import "server-only";
import { eq, sql } from "drizzle-orm";
import { adminPath, DOCUMENT_TYPES, documentProblem } from "@/lib/admin/documents";
import { isCandidateType, isEmployerType } from "@/lib/admin/record-notes";
import type { Db } from "@/server/db/client";
import { activity, files, submissions } from "@/server/db/schema";
import { AdminError, type Actor } from "./mutations";

export async function attachDocument(db: Db, actor: Actor, id: string, originalName: string,
  blob: { pathname: string; size: number; contentType: string }) {
  const path = adminPath(blob.pathname);
  if (!path || path[1] !== id || !originalName.toLowerCase().endsWith("." + path[3])) {
    throw new AdminError("This file does not belong to this record.");
  }
  const problem = documentProblem(originalName, blob.size);
  if (problem || !DOCUMENT_TYPES.includes(blob.contentType)) throw new AdminError(problem ?? "Unsupported document format.");
  const isCv = path[2] === "cv";
  await db.transaction(async (tx) => {
    const [row] = await tx.select({type: submissions.type}).from(submissions).where(eq(submissions.id, id)).for("update");
    if (!row || !(isCandidateType(row.type) || (!isCv && isEmployerType(row.type)))) {
      throw new AdminError("This record cannot accept that document.");
    }
    const now = new Date();
    const [file] = await tx.insert(files).values({
      submissionId: id, originalName, isCv, blobPathname: blob.pathname, sizeBytes: blob.size, contentType: blob.contentType,
    }).onConflictDoNothing().returning({ id: files.id });
    if (!file) throw new AdminError("This file has already been saved.");
    await tx.update(submissions).set({
      ...(isCv && { cvReceivedAt: sql`coalesce(${submissions.cvReceivedAt}, now())` }),
      updatedAt: now, lastActivityAt: now,
    }).where(eq(submissions.id, id));
    await tx.insert(activity).values({
      submissionId: id, actorId: actor.id, kind: "document_added", data: { fileId: file.id, isCv },
    });
  });
}
