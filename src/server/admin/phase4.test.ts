import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseSubmission } from "@/lib/forms/schemas";
import type { Db } from "@/server/db/client";
import { activity, matches, submissions, users } from "@/server/db/schema";
import { createSubmission } from "@/server/submissions/create";
import { createTestDb } from "@/test/db";
import { addMatch, matchesFor, removeMatch, searchForMatch, setMatchStage } from "./matching";
import { deleteView, listSavedViews, MAX_SAVED_VIEWS, normaliseInboxQuery, saveView } from "./saved-views";
import { erasePeople, setCandidateCheck } from "./workflow";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createTestDb()));
afterAll(() => close());

const now = new Date("2026-11-27T10:00:00Z");
const admin = { id: "u-admin", role: "admin" as const };
const staff = { id: "u-staff", role: "staff" as const };

async function seed(type: Parameters<typeof parseSubmission>[0], entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, v);
  const parsed = parseSubmission(type, fd, now);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.fieldErrors));
  return createSubmission(db, { type, data: parsed.data, meta: { now } });
}
const seeker = (name: string) => ({
  name,
  phone: "07984 690625",
  email: `${name.toLowerCase().replace(/\s/g, ".")}@example.com`,
  location: "Croydon",
  workType: "Warehouse & Logistics",
  availability: "Immediately",
  consent: "on",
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

async function clearCandidate(id: string) {
  await setCandidateCheck(db, staff, id, "cv", true, now);
  await setCandidateCheck(db, staff, id, "paid", true, now);
  await setCandidateCheck(db, staff, id, "right_to_work", true, now);
}

beforeEach(async () => {
  await db.delete(activity);
  await db.delete(submissions);
  await db.delete(users);
  await db.insert(users).values([
    { id: "u-admin", name: "Ada Admin", email: "ada@example.com", role: "admin" },
    { id: "u-staff", name: "Sam Staff", email: "sam@example.com", role: "staff" },
  ]);
});

describe("saved views", () => {
  it("normalises the query so the same filters are one view", () => {
    expect(normaliseInboxQuery("?status=new&view=job_seeker&id=abc&page=3")).toBe("view=job_seeker&status=new");
    expect(normaliseInboxQuery("q=  &bogus=1")).toBe("");
  });

  it("saves, renames on re-save, lists per person and deletes only your own", async () => {
    const id = await saveView(db, staff, " New  job seekers ", "view=job_seeker&status=new", now);
    expect(await saveView(db, staff, "Fresh JS", "?status=new&view=job_seeker&page=2", now)).toBe(id);
    await saveView(db, admin, "Admin's", "view=booking&due=true", now);
    expect(await listSavedViews(db, staff.id)).toEqual([{ id, name: "Fresh JS", query: "view=job_seeker&status=new" }]);

    await expect(saveView(db, staff, "", "view=booking")).rejects.toThrow("Give the view a name");
    await expect(saveView(db, staff, "Everything", "")).rejects.toThrow("Pick some filters");
    await expect(saveView(db, staff, "Bookings", "view=booking")).rejects.toThrow("Pick some filters");
    await expect(deleteView(db, admin, id)).rejects.toThrow("no longer exists");
    await deleteView(db, staff, id);
    expect(await listSavedViews(db, staff.id)).toEqual([]);
  });

  it("caps how many views one person keeps", async () => {
    for (let i = 0; i < MAX_SAVED_VIEWS; i++) await saveView(db, staff, `View ${i}`, `q=term${i}`, now);
    await expect(saveView(db, staff, "One more", "q=extra")).rejects.toThrow(`up to ${MAX_SAVED_VIEWS}`);
  });
});

describe("matching", () => {
  it("blocks putting a candidate forward until all 3 compliance checks are ticked", async () => {
    const js = await seed("job_seeker", seeker("Amara Bello"));
    const eb = await seed("employer_brief", employer("Acme"));
    await expect(addMatch(db, staff, eb.id, js.id, now)).rejects.toThrow(/All compliance checks must be ticked/);

    const unready = await searchForMatch(db, "candidates", "amara");
    expect(unready).toHaveLength(1);
    expect(unready[0]).toMatchObject({ id: js.id, ready: false, missing: ["cv", "paid", "right_to_work"] });

    await clearCandidate(js.id);
    const ready = await searchForMatch(db, "candidates", "amara");
    expect(ready[0]).toMatchObject({ id: js.id, ready: true, missing: [] });

    const id = await addMatch(db, staff, eb.id, js.id, now);
    await expect(addMatch(db, staff, eb.id, js.id, now)).rejects.toThrow("already on this shortlist");
    await setMatchStage(db, staff, id, "interview", now);

    const fromEmployer = await matchesFor(db, eb.id);
    const fromCandidate = await matchesFor(db, js.id);
    expect(fromEmployer).toHaveLength(1);
    expect(fromEmployer[0]).toMatchObject({ stage: "interview", candidateName: "Amara Bello", employerName: "Acme", createdByName: "Sam Staff" });
    expect(fromCandidate.map((m) => m.id)).toEqual([id]);

    const kinds = async (sid: string) => (await db.select().from(activity).where(eq(activity.submissionId, sid))).map((a) => a.kind).sort();
    expect(await kinds(js.id)).toEqual(["check_updated", "check_updated", "check_updated", "created", "match_added", "match_stage_changed"]);
    expect(await kinds(eb.id)).toEqual(["created", "match_added", "match_stage_changed"]);

    await removeMatch(db, staff, id, now);
    expect(await matchesFor(db, eb.id)).toEqual([]);
  });

  it("only pairs candidates with employers, and finds them by search", async () => {
    const js = await seed("job_seeker", seeker("Amara Bello"));
    const other = await seed("job_seeker", seeker("Lee Chan"));
    const eb = await seed("employer_brief", employer("Acme"));
    await expect(addMatch(db, staff, js.id, other.id)).rejects.toThrow("employer briefs");
    await expect(addMatch(db, staff, eb.id, eb.id)).rejects.toThrow("Only job seekers");
    await expect(setMatchStage(db, staff, "00000000-0000-0000-0000-000000000000", "sent")).rejects.toThrow("no longer exists");

    expect((await searchForMatch(db, "candidates", "amara")).map((r) => r.id)).toEqual([js.id]);
    expect((await searchForMatch(db, "employers", "acme")).map((r) => r.id)).toEqual([eb.id]);
    expect(await searchForMatch(db, "employers", "amara")).toEqual([]);
    expect(await searchForMatch(db, "candidates", "   ")).toEqual([]);
  });

  it("disappears when either side is erased", async () => {
    const js = await seed("job_seeker", seeker("Amara Bello"));
    await clearCandidate(js.id);
    const eb = await seed("employer_brief", employer("Acme"));
    await addMatch(db, staff, eb.id, js.id, now);
    await erasePeople(db, admin, { primaryId: js.id, ids: [js.id], confirmName: "Amara Bello" }, now);
    expect(await db.select().from(matches)).toHaveLength(0);
  });
});
