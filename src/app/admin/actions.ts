"use server";

import { del } from "@vercel/blob";
import { refresh } from "next/cache";
import { after } from "next/server";
import { siteUrl } from "@/lib/site";
import type { SubmissionStatus } from "@/lib/forms/definitions";
import * as m from "@/server/admin/mutations";
import * as w from "@/server/admin/workflow";
import { runBackup } from "@/server/backup/backup";
import { blobConfigured } from "@/server/files/blob";
import { sendAlert } from "@/server/notify/alert";
import { requireAdmin, requireUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import type { CandidateCheck, CloseReason, MatchStage, UserRole } from "@/lib/admin/constants";
import * as matching from "@/server/admin/matching";
import * as views from "@/server/admin/saved-views";
import { sendMail, simpleHtml } from "@/server/notify/mailer";

export type ActionResult<T = unknown> = { ok: true; value?: T } | { ok: false; error: string };

/** Runs a change as the signed-in team member; refusals come back as a message, real failures are logged. */
async function run<T>(fn: (db: Awaited<ReturnType<typeof getDb>>) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const value = await fn(await getDb());
    refresh();
    return { ok: true, value };
  } catch (error) {
    if (error instanceof m.AdminError) return { ok: false, error: error.message };
    console.error("[admin] action failed", error);
    return { ok: false, error: "Something went wrong — please try again." };
  }
}

export async function setStatusAction(id: string, status: SubmissionStatus, reason: CloseReason | null = null) {
  const me = await requireUser();
  return run((db) => m.setStatus(db, me, id, status, reason));
}

export async function assignAction(id: string, assigneeId: string | null) {
  const me = await requireUser();
  return run((db) => m.assign(db, me, id, assigneeId));
}

export async function setFollowUpAction(id: string, isoOrNull: string | null) {
  const me = await requireUser();
  return run((db) => m.setFollowUp(db, me, id, isoOrNull ? new Date(isoOrNull) : null));
}

export async function addNoteAction(id: string, body: string) {
  const me = await requireUser();
  return run((db) => m.addNote(db, me, id, body));
}

export async function editNoteAction(noteId: string, body: string) {
  const me = await requireUser();
  return run((db) => m.editNote(db, me, noteId, body));
}

export async function inviteUserAction(input: { email: string; name: string; role: UserRole }) {
  const me = await requireAdmin();
  return run(async (db) => {
    await m.inviteUser(db, me, input);
    const login = new URL("/admin/login", siteUrl).toString();
    await sendMail({
      kind: "team invite",
      to: input.email.trim().toLowerCase(),
      subject: "You've been added to The JobFather admin",
      text: `Hi ${input.name.trim()},\n\n${me.name} has added you to The JobFather admin panel. There's no password — sign in with this email address and we'll send you a link:\n\n${login}`,
      html: simpleHtml(
        [`Hi ${input.name.trim()},`, `${me.name} has added you to The JobFather admin panel. There's no password — sign in with this email address and we'll send you a link.`],
        { href: login, label: "Sign in" },
      ),
    });
  });
}

export async function setRoleAction(userId: string, role: UserRole) {
  const me = await requireAdmin();
  return run((db) => m.setRole(db, me, userId, role));
}

export async function setDisabledAction(userId: string, disabled: boolean) {
  const me = await requireAdmin();
  return run((db) => m.setDisabled(db, me, userId, disabled));
}

/** "Mark as paid": moves an unpaid registration into the inbox and sends the team its alert. */
export async function markPaidAction(id: string) {
  const me = await requireUser();
  return run(async (db) => {
    const alert = await w.markPaid(db, me, id, "manual");
    if (alert) after(() => sendAlert(alert));
  });
}

export async function setCandidateCheckAction(id: string, check: CandidateCheck, checked: boolean) {
  const me = await requireUser();
  return run((db) => w.setCandidateCheck(db, me, id, check, checked));
}

export async function addPlacementAction(submissionId: string, input: w.PlacementInput) {
  const me = await requireUser();
  return run((db) => w.addPlacement(db, me, submissionId, input));
}

export async function removePlacementAction(placementId: string) {
  const me = await requireUser();
  return run((db) => w.removePlacement(db, me, placementId));
}

export async function bulkStatusAction(ids: string[], status: SubmissionStatus, reason: CloseReason | null = null) {
  const me = await requireUser();
  return run((db) => w.bulkSetStatus(db, me, ids, status, reason));
}

export async function bulkAssignAction(ids: string[], assigneeId: string | null) {
  const me = await requireUser();
  return run((db) => w.bulkAssign(db, me, ids, assigneeId));
}

/** Admin only: permanently erases a person's submissions, then their CV files. */
export async function eraseAction(input: { primaryId: string; ids: string[]; confirmName: string }) {
  const me = await requireAdmin();
  return run(async (db) => {
    const { refs, blobPathnames } = await w.erasePeople(db, me, input);
    if (blobPathnames.length && blobConfigured()) {
      // If this fails the files are unreferenced, so the nightly orphan clean-up removes them.
      after(() => del(blobPathnames).catch((error) => console.error("[erase] CV delete failed; nightly clean-up will retry", error)));
    }
    return refs.length;
  });
}

/** Admin only: takes a backup now, on top of the weekly one. */
export async function backupNowAction() {
  await requireAdmin();
  return run(async (db) => {
    if (!blobConfigured()) throw new m.AdminError("Backups need Blob storage — add BLOB_READ_WRITE_TOKEN first.");
    return (await runBackup(db)).pathname;
  });
}

/* Saved views ------------------------------------------------------ */

export async function saveViewAction(name: string, query: string) {
  const me = await requireUser();
  return run((db) => views.saveView(db, me, name, query));
}

export async function deleteViewAction(id: string) {
  const me = await requireUser();
  return run((db) => views.deleteView(db, me, id));
}

/* Matching --------------------------------------------------------- */

export async function addMatchAction(employerId: string, candidateId: string) {
  const me = await requireUser();
  return run((db) => matching.addMatch(db, me, employerId, candidateId));
}

export async function setMatchStageAction(matchId: string, stage: MatchStage) {
  const me = await requireUser();
  return run((db) => matching.setMatchStage(db, me, matchId, stage));
}

export async function removeMatchAction(matchId: string) {
  const me = await requireUser();
  return run((db) => matching.removeMatch(db, me, matchId));
}

/** Read-only search for the matching picker (no page refresh). */
export async function searchForMatchAction(kind: "candidates" | "employers", q: string) {
  await requireUser();
  if (kind !== "candidates" && kind !== "employers") return [];
  return matching.searchForMatch(await getDb(), kind, String(q).slice(0, 100));
}
