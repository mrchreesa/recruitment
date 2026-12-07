import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseSubmission } from "@/lib/forms/schemas";
import type { Db } from "@/server/db/client";
import { activity, erasures, files, notes, placements, submissions, users } from "@/server/db/schema";
import { createSubmission } from "@/server/submissions/create";
import { createTestDb } from "@/test/db";
import { snapshot } from "@/server/backup/backup";
import { sessions } from "@/server/db/schema";
import { addNote, setFollowUp, setStatus } from "./mutations";
import { calendarWeek, clashes, exportRows, listPlacements, mondayOf, placementsFor, todayData } from "./views";
import { addPlacement, bulkAssign, bulkSetStatus, erasePeople, findRegistrationForPayment, markPaid, removePlacement, setCandidateCheck } from "./workflow";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createTestDb()));
afterAll(() => close());

const now = new Date("2026-11-27T10:00:00Z"); // Friday
const admin = { id: "u-admin", role: "admin" as const };
const staff = { id: "u-staff", role: "staff" as const };

async function seed(type: Parameters<typeof parseSubmission>[0], entries: Record<string, string>, at = now) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, v);
  const parsed = parseSubmission(type, fd, new Date("2026-11-20T10:00:00Z"));
  if (!parsed.success) throw new Error(JSON.stringify(parsed.fieldErrors));
  return createSubmission(db, { type, data: parsed.data, meta: { now: at } });
}

const seeker = (name: string, extra: Record<string, string> = {}) => ({
  name,
  phone: "07984 690625",
  email: `${name.toLowerCase().replace(/\s/g, ".")}@example.com`,
  location: "Croydon",
  workType: "Warehouse & Logistics",
  availability: "Immediately",
  consent: "on",
  ...extra,
});
const employer = (company: string) => ({
  company,
  contact: "Pat",
  phone: "020 7946 0018",
  email: `jobs@${company.toLowerCase()}.com`,
  location: "Sutton",
  staffType: "Warehouse & Logistics",
  staffCount: "3 – 5",
  urgency: "Within 2 weeks",
  consent: "on",
});
const reg = (email: string, extra: Record<string, string> = {}) => ({
  name: "Reg Person",
  phone: "07700 900123",
  email,
  location: "Croydon",
  workType: "Warehouse & Logistics",
  availability: "Immediately",
  noCv: "on",
  rightToWork: "on",
  consent: "on",
  ...extra,
});
const employerReg = (email: string) => ({ company: "Acme", name: "Reg Person", phone: "07700 900123", email });

async function clearCandidate(id: string) {
  await setCandidateCheck(db, staff, id, "cv", true, now);
  await setCandidateCheck(db, staff, id, "paid", true, now);
  await setCandidateCheck(db, staff, id, "right_to_work", true, now);
}

beforeEach(async () => {
  await db.delete(activity);
  await db.delete(submissions);
  await db.delete(erasures);
  await db.delete(users);
  await db.insert(users).values([
    { id: "u-admin", name: "Ada Admin", email: "ada@example.com", role: "admin" },
    { id: "u-staff", name: "Sam Staff", email: "sam@example.com", role: "staff" },
  ]);
});

describe("payments", () => {
  it("marks a registration paid once, by ref or by email, and returns the team alert", async () => {
    const a = await seed("candidate_registration", reg("pay@example.com"));
    expect(await findRegistrationForPayment(db, "candidate_registration", { ref: a.ref.toLowerCase() })).toBe(a.id);
    expect(await findRegistrationForPayment(db, "candidate_registration", { ref: "JS-0001", email: "PAY@example.com" })).toBe(a.id);
    expect(await findRegistrationForPayment(db, "employer_registration", { ref: a.ref, email: "pay@example.com" })).toBeNull();
    expect(await findRegistrationForPayment(db, "candidate_registration", { email: "nobody@example.com" })).toBeNull();

    const alert = await markPaid(db, null, a.id, "stripe", now);
    expect(alert).toMatchObject({ ref: a.ref, type: "candidate_registration", name: "Reg Person" });
    expect(await markPaid(db, null, a.id, "stripe", now)).toBeNull();

    const [row] = await db.select().from(submissions).where(eq(submissions.id, a.id));
    expect(row).toMatchObject({ status: "new", paidAt: now });
    const [event] = await db.select().from(activity).where(eq(activity.kind, "status_changed"));
    expect(event).toMatchObject({ actorId: null, data: { from: "awaiting_payment", to: "new", via: "stripe" } });

    // Once paid, the email fallback no longer matches it.
    expect(await findRegistrationForPayment(db, "candidate_registration", { email: "pay@example.com" })).toBeNull();
  });

  it("won't change an unpaid registration's status by hand", async () => {
    const a = await seed("employer_registration", employerReg("e@example.com"));
    await expect(setStatus(db, staff, a.id, "new")).rejects.toThrow("Mark this registration as paid first.");
  });
});

describe("compliance checks", () => {
  it("tracks CV, payment and right to work, logs changes, and blocks placements until all 3 are ticked", async () => {
    const cr = await seed("candidate_registration", reg("vet@example.com"));
    const eb = await seed("employer_brief", employer("Acme"));

    await expect(setCandidateCheck(db, staff, eb.id, "cv", true, now)).rejects.toThrow("only apply to candidates");
    await expect(setCandidateCheck(db, staff, cr.id, "paid", true, now)).rejects.toThrow("Mark as paid");

    await markPaid(db, staff, cr.id, "manual", now);
    await expect(setCandidateCheck(db, staff, cr.id, "paid", false, now)).rejects.toThrow("can't be unticked");
    await expect(addPlacement(db, staff, cr.id, { employerName: "Acme", startDate: "2026-12-01" }, now)).rejects.toThrow(
      /CV received.*Right to work/i,
    );

    await setCandidateCheck(db, staff, cr.id, "cv", true, now);
    await expect(addPlacement(db, staff, cr.id, { employerName: "Acme", startDate: "2026-12-01" }, now)).rejects.toThrow(
      /Right to work/i,
    );

    await setCandidateCheck(db, staff, cr.id, "right_to_work", true, now);
    const placementId = await addPlacement(db, staff, cr.id, { employerName: "Acme", startDate: "2026-12-01" }, now);
    expect(placementId).toBeTruthy();

    const checkEvents = await db.select().from(activity).where(eq(activity.kind, "check_updated"));
    expect(checkEvents.map((e) => e.data)).toEqual([
      { check: "cv", checked: true },
      { check: "right_to_work", checked: true },
    ]);
  });
});

describe("placements", () => {
  it("records a placement, marks the person Placed, and reverts when the last one is removed", async () => {
    const js = await seed("job_seeker", seeker("Amara Bello"));
    await clearCandidate(js.id);
    const eb = await seed("employer_brief", employer("Acme"));
    const id = await addPlacement(db, staff, js.id, { employerName: " Acme Ltd ", employerSubmissionId: eb.id, startDate: "2026-12-01", rotation: "3 days" }, now);

    const [row] = await db.select().from(submissions).where(eq(submissions.id, js.id));
    expect(row.status).toBe("placed");
    const list = await listPlacements(db, { month: "2026-12" });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ employerName: "Acme Ltd", candidateName: "Amara Bello", employerRef: eb.ref, createdByName: "Sam Staff" });
    expect(await listPlacements(db, { month: "2026-11" })).toHaveLength(0);
    expect(await listPlacements(db, { employer: "acme" })).toHaveLength(1);
    expect((await placementsFor(db, eb.id)).map((p) => p.id)).toEqual([id]);

    await expect(removePlacement(db, { id: "someone-else", role: "staff" }, id)).rejects.toThrow("Only the person who added it");
    await removePlacement(db, admin, id, now);
    const [after] = await db.select().from(submissions).where(eq(submissions.id, js.id));
    expect(after.status).toBe("in_progress");
    expect(await db.select().from(placements)).toHaveLength(0);
  });

  it("only places cleared candidates, with valid dates", async () => {
    const eb = await seed("employer_brief", employer("Acme"));
    const cr = await seed("candidate_registration", reg("c@example.com"));
    const js = await seed("job_seeker", seeker("Lee Chan"));
    await clearCandidate(js.id);
    await expect(addPlacement(db, staff, eb.id, { employerName: "X", startDate: "2026-12-01" })).rejects.toThrow("only be added to job seekers");
    await expect(addPlacement(db, staff, cr.id, { employerName: "X", startDate: "2026-12-01" })).rejects.toThrow("paid first");
    await expect(addPlacement(db, staff, js.id, { employerName: "", startDate: "2026-12-01" })).rejects.toThrow("employer's name");
    await expect(addPlacement(db, staff, js.id, { employerName: "X", startDate: "2026-02-30" })).rejects.toThrow("valid start date");
    await expect(addPlacement(db, staff, js.id, { employerName: "X", startDate: "2026-12-05", endDate: "2026-12-01" })).rejects.toThrow("end date");
    await expect(addPlacement(db, staff, js.id, { employerName: "X", startDate: "2026-12-05", employerSubmissionId: js.id })).rejects.toThrow("employer record");
  });
});

describe("bulk changes", () => {
  it("updates what it can and counts what it skips", async () => {
    const a = await seed("job_seeker", seeker("A One"));
    const b = await seed("job_seeker", seeker("B Two"));
    const r = await seed("candidate_registration", reg("r@example.com"));
    expect(await bulkSetStatus(db, staff, [a.id, b.id, r.id], "contacted", null, now)).toEqual({ updated: 2, skipped: 1 });
    expect(await bulkAssign(db, staff, [a.id, b.id], staff.id, now)).toEqual({ updated: 2, skipped: 0 });
    await expect(bulkAssign(db, staff, [a.id], "ghost", now)).rejects.toThrow("isn't on the team");
    await expect(bulkSetStatus(db, staff, [], "contacted")).rejects.toThrow("at least one");
    await expect(bulkSetStatus(db, staff, ["nope"], "contacted")).rejects.toThrow("Unknown submission");
  });
});

describe("erasure", () => {
  it("deletes the person's records and everything attached, keeping refs and hashes only", async () => {
    const js = await seed("job_seeker", seeker("Amara Bello"));
    const ct = await seed("contact", { name: "Amara", email: "amara.bello@example.com", message: "Hi", consent: "on" });
    const other = await seed("job_seeker", seeker("Lee Chan"));
    const eb = await seed("employer_brief", employer("Acme"));
    await clearCandidate(js.id);
    await clearCandidate(other.id);
    await db.insert(files).values({ submissionId: js.id, blobPathname: "cv/amara.pdf", originalName: "amara.pdf" });
    await addNote(db, staff, js.id, "Called her", now);
    await addPlacement(db, staff, js.id, { employerName: "Acme", startDate: "2026-12-01" }, now);
    await addPlacement(db, staff, other.id, { employerName: "Acme", employerSubmissionId: eb.id, startDate: "2026-12-01" }, now);

    await expect(erasePeople(db, staff, { primaryId: js.id, ids: [js.id], confirmName: "Amara Bello" })).rejects.toThrow("Only admins");
    await expect(erasePeople(db, admin, { primaryId: js.id, ids: [js.id], confirmName: "Amara" })).rejects.toThrow("Type their name");
    await expect(erasePeople(db, admin, { primaryId: js.id, ids: [ct.id], confirmName: "Amara Bello" })).rejects.toThrow("Keep the record");

    const result = await erasePeople(db, admin, { primaryId: js.id, ids: [js.id, ct.id], confirmName: "  amara   bello " }, now);
    expect(result.blobPathnames).toEqual(["cv/amara.pdf"]);
    expect(result.refs).toEqual([ct.ref, js.ref].sort());

    const left = (await db.select({ id: submissions.id }).from(submissions)).map((r) => r.id).sort();
    expect(left).toEqual([other.id, eb.id].sort());
    expect(await db.select().from(notes)).toHaveLength(0);
    expect(await db.select().from(files)).toHaveLength(0);
    expect(await db.select().from(placements)).toHaveLength(1); // Lee's placement stays

    const [record] = await db.select().from(erasures);
    expect(record.refs).toEqual(result.refs);
    expect(record.identityHashes.length).toBe(2); // one email + one phone (shared phone, deduplicated)
    const audit = await db.select().from(activity).where(eq(activity.kind, "erased"));
    expect(JSON.stringify(audit)).not.toMatch(/Amara|example\.com|07984/);
  });
});

describe("views", () => {
  it("builds Today: first calls oldest-first (paid time for registrations), follow-ups mine first, today's bookings", async () => {
    const old = await seed("job_seeker", seeker("Old One"), new Date("2026-11-25T09:00:00Z"));
    const fresh = await seed("contact", { name: "Fresh", email: "f@example.com", message: "Hi", consent: "on" }, new Date("2026-11-27T09:00:00Z"));
    const paid = await seed("candidate_registration", reg("p@example.com"), new Date("2026-11-20T09:00:00Z"));
    await markPaid(db, staff, paid.id, "manual", new Date("2026-11-26T09:00:00Z"));
    await seed("candidate_registration", reg("unpaid@example.com"));

    const mine = await seed("job_seeker", seeker("Mine Due"));
    const theirs = await seed("job_seeker", seeker("Theirs Due"));
    await setStatus(db, staff, mine.id, "contacted");
    await setStatus(db, staff, theirs.id, "contacted");
    await setFollowUp(db, staff, theirs.id, new Date("2026-11-27T08:00:00Z"));
    await setFollowUp(db, staff, mine.id, new Date("2026-11-27T16:00:00Z"));
    await db.update(submissions).set({ assigneeId: staff.id }).where(eq(submissions.id, mine.id));

    await seed("booking", { day: "2026-11-27", slot: "2:30pm", meetingType: "Phone call", name: "Book Today", email: "b@example.com", phone: "07700 900123", consent: "on" });

    const t = await todayData(db, staff.id, now);
    expect(t.firstCalls.map((r) => r.name)).toEqual(["Old One", "Reg Person", "Fresh"]);
    expect(t.followUps.map((r) => r.name)).toEqual(["Mine Due", "Theirs Due"]);
    expect(t.bookings.map((r) => r.name)).toEqual(["Book Today"]);
    expect(t.stats.newThisWeek).toBe(5); // excludes the unpaid registration and the one created last week
    void old;
    void fresh;
  });

  it("finds the Monday of the UK week and flags booking clashes", async () => {
    expect(mondayOf(new Date("2026-11-27T10:00:00Z"))).toBe("2026-11-23");
    expect(mondayOf(new Date("2026-11-29T23:30:00Z"))).toBe("2026-11-23"); // still Sunday in the UK
    expect(mondayOf(new Date("2026-06-07T23:30:00Z"))).toBe("2026-06-08"); // 00:30 BST Monday
    const t = new Date("2026-12-01T09:30:00Z");
    expect([...clashes([
      { id: "a", scheduledFor: t, status: "new" },
      { id: "b", scheduledFor: t, status: "contacted" },
      { id: "c", scheduledFor: t, status: "closed" },
      { id: "d", scheduledFor: null, status: "new" },
    ])].sort()).toEqual(["a", "b"]);
  });

  it("lists a week of bookings and exports filtered or picked rows", async () => {
    await seed("booking", { day: "2026-12-01", slot: "9:30am", meetingType: "Video call", name: "Tue Booking", email: "t@example.com", phone: "07700 900123", consent: "on" });
    await seed("booking", { day: "2026-12-02", name: "Any Time", email: "n@example.com", phone: "07700 900123", consent: "on" });
    const week = await calendarWeek(db, "2026-11-30");
    expect(week.days[0]).toBe("2026-11-30");
    expect(week.scheduled.map((b) => [b.name, b.day])).toEqual([
      ["Tue Booking", "2026-12-01"],
      ["Any Time", "2026-12-02"],
    ]);
    expect(week.unscheduled).toEqual([]);

    const js = await seed("job_seeker", seeker("Export Me"));
    const picked = await exportRows(db, { ids: [js.id] }, staff.id, now);
    expect(picked.map((r) => r.s.name)).toEqual(["Export Me"]);
  });
});

describe("backup snapshot", () => {
  it("copies the team's data but no sign-in sessions or search index", async () => {
    const js = await seed("job_seeker", seeker("Backup Me"));
    await addNote(db, staff, js.id, "A note", now);
    await db.insert(sessions).values({ id: "s1", token: "secret-token", userId: staff.id, expiresAt: new Date(Date.now() + 3_600_000) });
    const snap = await snapshot(db, now);
    expect(snap).toMatchObject({ format: "jobfather-backup", version: 1, createdAt: now.toISOString() });
    expect(snap.tables.submissions).toHaveLength(1);
    expect(snap.tables.notes).toHaveLength(1);
    expect(snap.tables.users).toHaveLength(2);
    expect("search" in snap.tables.submissions[0]).toBe(false);
    expect(JSON.stringify(snap)).not.toContain("secret-token");
  });
});
