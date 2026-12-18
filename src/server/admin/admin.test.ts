import { verifyPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { inboxParams, type InboxFilters } from "@/lib/admin/search-params";
import { parseSubmission } from "@/lib/forms/schemas";
import { ensureBootstrapAdmin, isActiveTeamMember } from "@/server/auth/auth";
import type { Db } from "@/server/db/client";
import { accounts, activity, files, notes, sessions, submissions, users } from "@/server/db/schema";
import { createSubmission } from "@/server/submissions/create";
import { createTestDb } from "@/test/db";
import { AdminError, addNote, assign, editNote, inviteUser, setDisabled, setFollowUp, setRole, setStatus, setUserPassword } from "./mutations";
import { attachDocument } from "./documents";
import { saveRecordNote } from "./mutations";
import { markPaid } from "./workflow";
import { endOfTodayUk, getSubmissionDetail, inboxCounts, listSubmissions } from "./queries";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createTestDb()));
afterAll(() => close());

const now = new Date("2026-11-27T10:00:00Z");
const admin = { id: "u-admin", role: "admin" as const };
const staff = { id: "u-staff", role: "staff" as const };

/** Default filters, as if the URL had no query string. */
function filters(overrides: Partial<InboxFilters> = {}): InboxFilters {
  const base = Object.fromEntries(
    Object.entries(inboxParams).map(([k, p]) => [k, "defaultValue" in p ? p.defaultValue : null]),
  ) as InboxFilters;
  return { ...base, ...overrides };
}

async function seed(type: Parameters<typeof parseSubmission>[0], entries: Record<string, string>, at = now) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, v);
  const parsed = parseSubmission(type, fd, now);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.fieldErrors));
  return createSubmission(db, { type, data: parsed.data, meta: { now: at } });
}

const seeker = (name: string, extra: Record<string, string> = {}) => ({
  name,
  phone: "07984 690625",
  email: `${name.toLowerCase().replace(/\s/g, ".")}@example.com`,
  location: "Croydon",
  workType: "Office & Admin",
  availability: "Immediately",
  consent: "on",
  ...extra,
});

const candidateReg = (name: string, extra: Record<string, string> = {}) => ({
  ...seeker(name, extra),
  noCv: "on",
  rightToWork: "on",
});

beforeEach(async () => {
  await db.delete(activity);
  await db.delete(submissions);
  await db.delete(users);
  await db.insert(users).values([
    { id: "u-admin", name: "Ada Admin", email: "ada@example.com", role: "admin" },
    { id: "u-staff", name: "Sam Staff", email: "sam@example.com", role: "staff" },
  ]);
});

describe("listSubmissions", () => {
  it("hides archived and unpaid registrations by default, newest first", async () => {
    const a = await seed("job_seeker", seeker("Amara Bello"), new Date("2026-11-25T09:00:00Z"));
    const b = await seed("job_seeker", seeker("Lee Chan"), new Date("2026-11-26T09:00:00Z"));
    await seed("candidate_registration", candidateReg("Reg", { email: "reg@example.com" }));
    await setStatus(db, staff, a.id, "archived");

    const { rows, total } = await listSubmissions(db, filters(), staff.id, now);
    expect(rows.map((r) => r.ref)).toEqual([b.ref]);
    expect(total).toBe(1);

    const regs = await listSubmissions(db, filters({ view: "candidate_registration" }), staff.id, now);
    expect(regs.rows.map((r) => r.status)).toEqual(["awaiting_payment"]);
  });

  it("searches names, refs, message text and phone numbers however they're typed", async () => {
    await seed("job_seeker", seeker("Amara Bello", { message: "I can drive a forklift" }));
    const other = await seed("contact", { name: "Lee", email: "lee@x.com", phone: "020 7946 0018", message: "Hi", consent: "on" });

    const hit = async (q: string) => (await listSubmissions(db, filters({ q }), staff.id, now)).rows.map((r) => r.name);
    expect(await hit("amara")).toEqual(["Amara Bello"]);
    expect(await hit("forklift")).toEqual(["Amara Bello"]);
    expect(await hit(other.ref)).toEqual(["Lee"]);
    expect(await hit("+44 20 7946 0018")).toEqual(["Lee"]);
    expect(await hit("02079460018")).toEqual(["Lee"]);
    expect(await hit("100%_")).toEqual([]);
  });

  it("filters by assignee, follow-up due and CV", async () => {
    const a = await seed("job_seeker", seeker("Amara Bello"));
    const b = await seed("job_seeker", seeker("Lee Chan"));
    await assign(db, staff, a.id, staff.id);
    await setFollowUp(db, staff, b.id, new Date("2026-11-27T15:00:00Z"));
    await db.insert(files).values({ submissionId: b.id, blobPathname: "cv/lee-1.pdf", originalName: "lee.pdf" });

    const names = async (f: Partial<InboxFilters>) => (await listSubmissions(db, filters(f), staff.id, now)).rows.map((r) => r.name);
    expect(await names({ assignee: "me" })).toEqual(["Amara Bello"]);
    expect(await names({ assignee: "unassigned" })).toEqual(["Lee Chan"]);
    expect(await names({ due: true })).toEqual(["Lee Chan"]);
    expect(await names({ cv: true })).toEqual(["Lee Chan"]);

    const counts = await inboxCounts(db, staff.id, now);
    expect(counts.newByType.job_seeker).toBe(2);
    expect(counts.myDue).toBe(0); // Lee's follow-up isn't assigned to Sam
  });
});

describe("endOfTodayUk", () => {
  it("is 23:59:59.999 London time in GMT and in BST", () => {
    expect(endOfTodayUk(new Date("2026-11-27T10:00:00Z")).toISOString()).toBe("2026-11-27T23:59:59.999Z");
    expect(endOfTodayUk(new Date("2026-06-02T10:00:00Z")).toISOString()).toBe("2026-06-02T22:59:59.999Z");
  });
});

describe("record changes", () => {
  it("logs status, assignment, follow-up and notes in the history without personal data", async () => {
    const { id } = await seed("job_seeker", seeker("Amara Bello"));
    await setStatus(db, staff, id, "closed", "no_response", now);
    await assign(db, staff, id, admin.id, now);
    await setFollowUp(db, staff, id, new Date("2026-12-01T09:00:00Z"), now);
    const noteId = await addNote(db, staff, id, "  Called, no answer  ", now);

    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row).toMatchObject({ status: "closed", closeReason: "no_response", assigneeId: admin.id });
    expect(row.followUpAt?.toISOString()).toBe("2026-12-01T09:00:00.000Z");

    const [note] = await db.select().from(notes).where(eq(notes.id, noteId));
    expect(note.body).toBe("Called, no answer");

    const detail = await getSubmissionDetail(db, id);
    expect(detail?.events.map((e) => e.kind).sort()).toEqual(["assigned", "created", "follow_up_set", "note_added", "status_changed"]);
    const statusEvent = detail?.events.find((e) => e.kind === "status_changed");
    expect(statusEvent).toMatchObject({ data: { from: "new", to: "closed", reason: "no_response" }, actorName: "Sam Staff" });
    expect(JSON.stringify(detail?.events.map((e) => e.data))).not.toMatch(/Amara|example\.com|no answer/);

    await setStatus(db, staff, id, "contacted", null, now);
    const [reopened] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(reopened.closeReason).toBeNull();
  });

  it("refuses statuses that need another step", async () => {
    const reg = await seed("candidate_registration", candidateReg("Reg", { email: "reg@example.com" }));
    await expect(setStatus(db, staff, reg.id, "contacted")).rejects.toThrow("Mark this registration as paid first.");
    await expect(setStatus(db, staff, reg.id, "new")).rejects.toThrow("paid first"); // that's markPaid's job
    await markPaid(db, staff, reg.id, "manual");
    await expect(setStatus(db, staff, reg.id, "placed")).rejects.toBeInstanceOf(AdminError);
  });

  it("allows a team member to correct an older note and reschedule a call", async () => {
    const { id } = await seed("job_seeker", seeker("Amara Bello"));
    const noteId = await addNote(db, staff, id, "Call at 10", now);
    const later = new Date(now.getTime() + 86_400_000);
    await editNote(db, admin, noteId, "Call at noon", later);
    await setFollowUp(db, staff, id, now);
    await setFollowUp(db, staff, id, new Date("2026-11-27T12:00:00Z"));
    const record = await getSubmissionDetail(db, id);
    expect(record?.notes[0]).toMatchObject({ body: "Call at noon", editedAt: later, authorId: staff.id });
    expect(record?.events.find(e => e.kind === "note_edited")?.actorName).toBe("Ada Admin");
    expect(record?.submission.followUpAt?.getUTCHours()).toBe(12);
    await expect(editNote(db, staff, noteId, "   ")).rejects.toThrow("Write something first.");
  });

  it("keeps private support out of shared notes, answers and activity and checks access on read and write", async () => {
    const { id } = await seed("candidate_registration", candidateReg("Demo"));
    await saveRecordNote(db, staff, id, "rightToWork", "Awaiting passport", "");
    await saveRecordNote(db, admin, id, "support", "Private adjustment", "");
    const normal = await getSubmissionDetail(db, id, staff);
    expect(normal?.sectionNotes).toMatchObject({ rightToWork: "Awaiting passport", support: null });
    expect(normal?.submission.rightToWorkAt).toBeNull();
    expect(JSON.stringify(normal)).not.toContain("Private adjustment");
    await expect(saveRecordNote(db, staff, id, "support", "Change", "Private adjustment")).rejects.toThrow("cannot edit");
    await expect(saveRecordNote(db, admin, id, "expectations", "No", "")).rejects.toThrow("cannot edit");
    await assign(db, admin, id, staff.id);
    expect((await getSubmissionDetail(db, id, staff))?.sectionNotes.support).toBeNull();
    expect((await getSubmissionDetail(db, id, admin))?.sectionNotes.support).toBe("Private adjustment");
    await saveRecordNote(db, admin, id, "support", "", "Private adjustment");
    expect((await getSubmissionDetail(db, id, admin))?.sectionNotes.support).toBe("");
  });

  it("saves employer expectations separately and refuses stale changes", async () => {
    const { id } = await seed("employer_registration", { company: "Demo", name: "Test", phone: "07700 900123", email: "test@example.com" });
    await saveRecordNote(db, staff, id, "expectations", "Fixed hours", "");
    await expect(saveRecordNote(db, admin, id, "expectations", "Other", "")).rejects.toThrow("changed");
    await expect(saveRecordNote(db, admin, id, "support", "No", "")).rejects.toThrow("cannot edit");
    expect((await getSubmissionDetail(db, id, staff))?.sectionNotes.expectations).toBe("Fixed hours");
  });

  it("keeps supporting scans separate from CVs, and rejects misfiled originals", async () => {
    const { id } = await seed("job_seeker", seeker("Demo"));
    const scan = { pathname: `cv/admin/${id}/document/${crypto.randomUUID()}.png`, size: 3402, contentType: "image/png" };
    await attachDocument(db, staff, id, "Original.png", scan);
    const withCV = () => listSubmissions(db, filters({ cv: true }), staff.id, now);
    expect((await withCV()).total).toBe(0);
    expect((await getSubmissionDetail(db, id))?.submission.cvReceivedAt).toBeNull();
    await expect(attachDocument(db, staff, id, "Original.png", scan)).rejects.toThrow("already");
    await expect(attachDocument(db, staff, crypto.randomUUID(), "Original.png", scan)).rejects.toThrow("belong");
    const cv = { pathname: `cv/admin/${id}/cv/${crypto.randomUUID()}.pdf`, size: 4552, contentType: "application/pdf" };
    await expect(attachDocument(db, staff, id, "Demo.pdf", { ...cv, size: 12_000_000 })).rejects.toThrow("10 MB");
    await attachDocument(db, staff, id, "Demo.pdf", cv);
    expect((await withCV()).total).toBe(1);
    expect((await getSubmissionDetail(db, id))?.files).toHaveLength(2);
  });

  it("finds other submissions from the same person by email or phone", async () => {
    const a = await seed("job_seeker", seeker("Amara Bello"));
    await seed("contact", { name: "Amara", email: "amara.bello@example.com", message: "Hi", consent: "on" });
    await seed("candidate_registration", candidateReg("A Bello", { phone: "+447984690625", email: "different@example.com" }));
    const detail = await getSubmissionDetail(db, a.id);
    expect(detail?.related.map((r) => r.type).sort()).toEqual(["candidate_registration", "contact"]);
    expect(await getSubmissionDetail(db, "not-a-uuid")).toBeNull();
  });
});

describe("team", () => {
  it("invites with a hashed password, prevents duplicates, resets passwords, and restores removed people", async () => {
    await expect(inviteUser(db, staff, { email: "x@y.com", name: "X", role: "staff", password: "password123" })).rejects.toThrow("Only admins");
    await expect(inviteUser(db, admin, { email: "x@y.com", name: "X", role: "staff", password: "short" })).rejects.toThrow("at least 8 characters");

    const { id } = await inviteUser(db, admin, { email: " New.Person@Example.com ", name: "New Person", role: "staff", password: "password123" });
    const [u] = await db.select().from(users).where(eq(users.id, id));
    expect(u).toMatchObject({ email: "new.person@example.com", role: "staff", disabledAt: null });
    const [cred] = await db.select().from(accounts).where(eq(accounts.userId, id));
    expect(cred.providerId).toBe("credential");
    expect(await verifyPassword({ hash: cred.password!, password: "password123" })).toBe(true);

    await expect(inviteUser(db, admin, { email: "new.person@example.com", name: "N", role: "staff", password: "password123" })).rejects.toThrow("already on the team");

    await db.insert(sessions).values({ id: "s-reset", token: "t-reset", userId: id, expiresAt: new Date(Date.now() + 3_600_000) });
    await setUserPassword(db, admin, id, "newsecret99");
    const [updatedCred] = await db.select().from(accounts).where(eq(accounts.userId, id));
    expect(await verifyPassword({ hash: updatedCred.password!, password: "newsecret99" })).toBe(true);
    expect(await db.select().from(sessions).where(eq(sessions.userId, id))).toHaveLength(0);

    await setDisabled(db, admin, id, true);
    const restored = await inviteUser(db, admin, { email: "new.person@example.com", name: "New Person", role: "admin", password: "restored99" });
    expect(restored).toEqual({ id, restored: true });
    const [restoredCred] = await db.select().from(accounts).where(eq(accounts.userId, id));
    expect(await verifyPassword({ hash: restoredCred.password!, password: "restored99" })).toBe(true);
  });

  it("removing someone signs them out and unassigns their work; the last admin stays", async () => {
    const { id } = await seed("job_seeker", seeker("Amara Bello"));
    await assign(db, admin, id, staff.id);
    await db.insert(sessions).values({ id: "s1", token: "t1", userId: staff.id, expiresAt: new Date(Date.now() + 3_600_000) });

    await setDisabled(db, admin, staff.id, true);
    expect(await db.select().from(sessions)).toHaveLength(0);
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row.assigneeId).toBeNull();
    await expect(assign(db, admin, id, staff.id)).rejects.toThrow("isn't on the team");

    await expect(setDisabled(db, admin, admin.id, true)).rejects.toThrow("can't remove yourself");
    await expect(setRole(db, admin, admin.id, "staff")).rejects.toThrow("at least one admin");
    expect((await db.select().from(activity).where(eq(activity.kind, "user_removed"))).length).toBe(1);
  });
});

describe("isActiveTeamMember", () => {
  it("only says yes for current team members, whatever the email's case", async () => {
    expect(await isActiveTeamMember(db, " SAM@example.com")).toBe(true);
    expect(await isActiveTeamMember(db, "stranger@example.com")).toBe(false);
    await setDisabled(db, admin, staff.id, true);
    expect(await isActiveTeamMember(db, "sam@example.com")).toBe(false);
  });
});

describe("ensureBootstrapAdmin", () => {
  it("creates the first admin only when the team is empty, and attaches a password if missing", async () => {
    await db.delete(users);
    await ensureBootstrapAdmin(db, "Owner@Example.com", undefined);
    await ensureBootstrapAdmin(db, "someone.else@example.com", "ignored99");
    const all = await db.select().from(users);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ email: "owner@example.com", role: "admin" });
    expect(await db.select().from(accounts)).toHaveLength(0);

    // Adding ADMIN_BOOTSTRAP_PASSWORD later backfills the credential row for the bootstrap admin.
    await ensureBootstrapAdmin(db, "Owner@Example.com", "bootstrap99");
    const [cred] = await db.select().from(accounts).where(eq(accounts.userId, all[0].id));
    expect(cred.providerId).toBe("credential");
    expect(await verifyPassword({ hash: cred.password!, password: "bootstrap99" })).toBe(true);
  });
});
