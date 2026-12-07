import "server-only";
import { hashPassword } from "better-auth/crypto";
import { and, count, eq, isNull, ne } from "drizzle-orm";
import { CLOSE_REASONS, MANUAL_STATUSES, USER_ROLES, type CloseReason, type UserRole } from "@/lib/admin/constants";
import type { SubmissionStatus } from "@/lib/forms/definitions";
import type { Db } from "@/server/db/client";
import { accounts, activity, notes, sessions, submissions, users } from "@/server/db/schema";

/** A refusal the person can act on; its message is shown to them as-is. */
export class AdminError extends Error {}

export type Actor = { id: string; role: UserRole };


/** Notes can be corrected by their author for this long, then they're permanent. */
export const NOTE_EDIT_WINDOW_MS = 15 * 60_000;

export async function touch(tx: Pick<Db, "update">, id: string, now: Date) {
  await tx.update(submissions).set({ updatedAt: now, lastActivityAt: now }).where(eq(submissions.id, id));
}

export async function currentStatus(db: Pick<Db, "select">, id: string) {
  const [row] = await db
    .select({ status: submissions.status, assigneeId: submissions.assigneeId })
    .from(submissions)
    .where(eq(submissions.id, id));
  if (!row) throw new AdminError("That submission no longer exists.");
  return row;
}

export async function setStatus(
  db: Db,
  actor: Actor,
  id: string,
  status: SubmissionStatus,
  reason: CloseReason | null = null,
  now: Date = new Date(),
): Promise<void> {
  if (!(MANUAL_STATUSES as readonly string[]).includes(status)) throw new AdminError("That status can't be set by hand.");
  if (reason && !(CLOSE_REASONS as readonly string[]).includes(reason)) throw new AdminError("Unknown close reason.");

  await db.transaction(async (tx) => {
    const { status: from } = await currentStatus(tx, id);
    if (from === status) return;
    if (from === "awaiting_payment") throw new AdminError("Mark this registration as paid first.");
    await tx
      .update(submissions)
      .set({ status, closeReason: status === "closed" ? reason : null })
      .where(eq(submissions.id, id));
    await tx.insert(activity).values({
      submissionId: id,
      actorId: actor.id,
      kind: "status_changed",
      data: { from, to: status, ...(status === "closed" && reason ? { reason } : {}) },
      createdAt: now,
    });
    await touch(tx, id, now);
  });
}

export async function assign(db: Db, actor: Actor, id: string, assigneeId: string | null, now: Date = new Date()) {
  await db.transaction(async (tx) => {
    const { assigneeId: from } = await currentStatus(tx, id);
    if (from === assigneeId) return;
    if (assigneeId) {
      const [user] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, assigneeId), isNull(users.disabledAt)));
      if (!user) throw new AdminError("That person isn't on the team any more.");
    }
    await tx.update(submissions).set({ assigneeId }).where(eq(submissions.id, id));
    await tx.insert(activity).values({ submissionId: id, actorId: actor.id, kind: "assigned", data: { from, to: assigneeId }, createdAt: now });
    await touch(tx, id, now);
  });
}

export async function setFollowUp(db: Db, actor: Actor, id: string, at: Date | null, now: Date = new Date()) {
  if (at && Number.isNaN(at.getTime())) throw new AdminError("That date isn't valid.");
  await db.transaction(async (tx) => {
    await currentStatus(tx, id);
    await tx.update(submissions).set({ followUpAt: at }).where(eq(submissions.id, id));
    await tx.insert(activity).values({
      submissionId: id,
      actorId: actor.id,
      kind: "follow_up_set",
      data: { at: at ? at.toISOString() : null },
      createdAt: now,
    });
    await touch(tx, id, now);
  });
}

function cleanNote(body: string): string {
  const text = body.replace(/\r\n/g, "\n").trim();
  if (!text) throw new AdminError("Write something first.");
  if (text.length > 5000) throw new AdminError("Notes can be up to 5,000 characters.");
  return text;
}

export async function addNote(db: Db, actor: Actor, id: string, body: string, now: Date = new Date()): Promise<string> {
  const text = cleanNote(body);
  return db.transaction(async (tx) => {
    await currentStatus(tx, id);
    const [note] = await tx
      .insert(notes)
      .values({ submissionId: id, authorId: actor.id, body: text, createdAt: now })
      .returning({ id: notes.id });
    await tx.insert(activity).values({ submissionId: id, actorId: actor.id, kind: "note_added", data: { noteId: note.id }, createdAt: now });
    await touch(tx, id, now);
    return note.id;
  });
}

export async function editNote(db: Db, actor: Actor, noteId: string, body: string, now: Date = new Date()) {
  const text = cleanNote(body);
  const [note] = await db.select().from(notes).where(eq(notes.id, noteId));
  if (!note) throw new AdminError("That note no longer exists.");
  if (note.authorId !== actor.id) throw new AdminError("You can only edit your own notes.");
  if (now.getTime() - note.createdAt.getTime() > NOTE_EDIT_WINDOW_MS) {
    throw new AdminError("Notes can only be edited for 15 minutes after writing them.");
  }
  await db.update(notes).set({ body: text, editedAt: now }).where(eq(notes.id, noteId));
}

/* ------------------------------------------------------------------ */
/* Team (admins only)                                                  */
/* ------------------------------------------------------------------ */

function requireAdminActor(actor: Actor) {
  if (actor.role !== "admin") throw new AdminError("Only admins can manage the team.");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function checkPassword(password: string): string {
  if (password.length < 8) throw new AdminError("Password must be at least 8 characters.");
  if (password.length > 128) throw new AdminError("Password can be up to 128 characters.");
  return password;
}

async function upsertCredentialPassword(tx: Pick<Db, "select" | "insert" | "update">, userId: string, hashed: string, now: Date) {
  const [existing] = await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));
  if (existing) {
    await tx.update(accounts).set({ password: hashed, updatedAt: now }).where(eq(accounts.id, existing.id));
  } else {
    await tx.insert(accounts).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: hashed,
      createdAt: now,
      updatedAt: now,
    });
  }
}

/** Adds a team member (or restores a removed one) with an email + password login. */
export async function inviteUser(
  db: Db,
  actor: Actor,
  input: { email: string; name: string; role: UserRole; password: string },
  now: Date = new Date(),
): Promise<{ id: string; restored: boolean }> {
  requireAdminActor(actor);
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!EMAIL.test(email)) throw new AdminError("Please enter a valid email address.");
  if (!name) throw new AdminError("Please enter their name.");
  if (!(USER_ROLES as readonly string[]).includes(input.role)) throw new AdminError("Unknown role.");
  const hashed = await hashPassword(checkPassword(input.password));

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(users).where(eq(users.email, email));
    if (existing && !existing.disabledAt) throw new AdminError("They're already on the team.");

    const id = existing?.id ?? crypto.randomUUID();
    if (existing) {
      await tx.update(users).set({ name, role: input.role, disabledAt: null, updatedAt: now }).where(eq(users.id, id));
    } else {
      await tx.insert(users).values({ id, email, name, role: input.role, emailVerified: true, createdAt: now, updatedAt: now });
    }
    await upsertCredentialPassword(tx, id, hashed, now);
    await tx.insert(activity).values({ actorId: actor.id, kind: "user_invited", data: { userId: id, role: input.role }, createdAt: now });
    return { id, restored: Boolean(existing) };
  });
}

/** Admin only: sets or resets a team member's password. */
export async function setUserPassword(
  db: Db,
  actor: Actor,
  userId: string,
  password: string,
  now: Date = new Date(),
): Promise<void> {
  requireAdminActor(actor);
  const hashed = await hashPassword(checkPassword(password));
  await db.transaction(async (tx) => {
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId));
    if (!user) throw new AdminError("That team member no longer exists.");
    await upsertCredentialPassword(tx, userId, hashed, now);
    if (userId !== actor.id) {
      await tx.delete(sessions).where(eq(sessions.userId, userId));
    }
  });
}

async function activeAdminCount(db: Pick<Db, "select">, excludingId: string) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(users)
    .where(and(eq(users.role, "admin"), isNull(users.disabledAt), ne(users.id, excludingId)));
  return n;
}

export async function setRole(db: Db, actor: Actor, userId: string, role: UserRole, now: Date = new Date()) {
  requireAdminActor(actor);
  if (!(USER_ROLES as readonly string[]).includes(role)) throw new AdminError("Unknown role.");
  await db.transaction(async (tx) => {
    if (role !== "admin" && (await activeAdminCount(tx, userId)) === 0) {
      throw new AdminError("There must always be at least one admin.");
    }
    await tx.update(users).set({ role, updatedAt: now }).where(eq(users.id, userId));
  });
}

/** Removes (or restores) someone's access. Removing also signs them out everywhere. */
export async function setDisabled(db: Db, actor: Actor, userId: string, disabled: boolean, now: Date = new Date()) {
  requireAdminActor(actor);
  if (disabled && userId === actor.id) throw new AdminError("You can't remove yourself.");
  await db.transaction(async (tx) => {
    if (disabled && (await activeAdminCount(tx, userId)) === 0) {
      throw new AdminError("There must always be at least one admin.");
    }
    await tx.update(users).set({ disabledAt: disabled ? now : null, updatedAt: now }).where(eq(users.id, userId));
    if (disabled) {
      await tx.delete(sessions).where(eq(sessions.userId, userId));
      // Their open work goes back to the unassigned pile.
      await tx.update(submissions).set({ assigneeId: null }).where(eq(submissions.assigneeId, userId));
      await tx.insert(activity).values({ actorId: actor.id, kind: "user_removed", data: { userId }, createdAt: now });
    } else {
      await tx.insert(activity).values({ actorId: actor.id, kind: "user_invited", data: { userId, restored: true }, createdAt: now });
    }
  });
}
