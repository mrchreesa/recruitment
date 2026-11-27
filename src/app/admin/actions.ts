"use server";

import { refresh } from "next/cache";
import { siteUrl } from "@/lib/site";
import type { SubmissionStatus } from "@/lib/forms/definitions";
import * as m from "@/server/admin/mutations";
import { requireAdmin, requireUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import type { CloseReason, UserRole } from "@/lib/admin/constants";
import { sendMail, simpleHtml } from "@/server/notify/mailer";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** Runs a change as the signed-in team member; refusals come back as a message, real failures are logged. */
async function run(fn: (db: Awaited<ReturnType<typeof getDb>>) => Promise<unknown>): Promise<ActionResult> {
  try {
    await fn(await getDb());
    refresh();
    return { ok: true };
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
