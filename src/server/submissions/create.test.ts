import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseSubmission } from "@/lib/forms/schemas";
import type { Db } from "@/server/db/client";
import { activity, files, submissions } from "@/server/db/schema";
import { createTestDb } from "@/test/db";
import { createSubmission } from "./create";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createTestDb()));
afterAll(() => close());

const now = new Date("2026-11-27T10:00:00Z");

function parsed(type: Parameters<typeof parseSubmission>[0], entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, v);
  const result = parseSubmission(type, fd, now);
  if (!result.success) throw new Error(JSON.stringify(result.fieldErrors));
  return result.data;
}

const jobSeeker = {
  name: "Jordan Okafor",
  phone: "07984 690625",
  email: "jordan@example.com",
  location: "Croydon",
  workType: "Warehouse & Logistics",
  availability: "Immediately",
  message: "Can't do Mondays",
  consent: "on",
};

describe("createSubmission", () => {
  it("saves a job seeker with typed columns, payload, labels, consent, CV and a created event", async () => {
    const data = parsed("job_seeker", {
      ...jobSeeker,
      cvPath: "cv/jordan-x1.pdf",
      cvName: "Jordan CV.pdf",
      cvSize: "2048",
      cvType: "application/pdf",
    });
    const { id, ref } = await createSubmission(db, {
      type: "job_seeker",
      data,
      meta: { sourcePath: "/upload-cv", utm: { utm_source: "flyer" }, ipHash: "abc", now },
    });

    expect(ref).toBe("JS-0001");
    const [row] = await db.select().from(submissions).where(eq(submissions.id, id));
    expect(row).toMatchObject({
      type: "job_seeker",
      status: "new",
      name: "Jordan Okafor",
      email: "jordan@example.com",
      phone: "07984 690625",
      phoneNormalised: "+447984690625",
      location: "Croydon",
      sector: "Warehouse & Logistics",
      sourcePath: "/upload-cv",
      utm: { utm_source: "flyer" },
      ipHash: "abc",
    });
    expect(row.payload).toMatchObject({ message: "Can't do Mondays", rotation: [], noCv: false });
    expect(row.payload).not.toHaveProperty("consent");
    expect(row.payload).not.toHaveProperty("cvPath");
    expect(row.labels.workType).toBe("Type of work");
    expect(row.consentAt?.toISOString()).toBe(now.toISOString());
    expect(row.consentText).toMatch(/contact me about work/);

    const [file] = await db.select().from(files).where(eq(files.submissionId, id));
    expect(file).toMatchObject({ blobPathname: "cv/jordan-x1.pdf", originalName: "Jordan CV.pdf", sizeBytes: 2048 });
    expect(row.cvReceivedAt?.toISOString()).toBe(now.toISOString());

    const events = await db.select().from(activity).where(eq(activity.submissionId, id));
    expect(events.map((e) => e.kind)).toEqual(["created"]);
    expect(events[0].actorId).toBeNull();
  });

  it("numbers refs per type, and the search column matches by phone and message", async () => {
    const second = await createSubmission(db, { type: "job_seeker", data: parsed("job_seeker", jobSeeker), meta: { now } });
    const contact = await createSubmission(db, {
      type: "contact",
      data: parsed("contact", { name: "Amara", email: "a@b.co", message: "Do you cover Sutton?", consent: "on" }),
      meta: { now },
    });
    expect(second.ref).toBe("JS-0002");
    expect(contact.ref).toBe("CT-0001");

    const { sql } = await import("drizzle-orm");
    const hits = await db
      .select({ ref: submissions.ref })
      .from(submissions)
      .where(sql`${submissions.search} @@ plainto_tsquery('english', 'Sutton')`);
    expect(hits.map((h) => h.ref)).toEqual(["CT-0001"]);
  });

  it("stores bookings with their scheduled time and registrations as awaiting payment", async () => {
    const booking = await createSubmission(db, {
      type: "booking",
      data: parsed("booking", {
        day: "2026-12-01",
        slot: "9:30am",
        meetingType: "Phone call",
        name: "Sarah",
        email: "s@n.co.uk",
        phone: "020 7946 0018",
        consent: "on",
      }),
      meta: { now },
    });
    const reg = await createSubmission(db, {
      type: "candidate_registration",
      data: parsed("candidate_registration", {
        ...jobSeeker,
        name: "Lee",
        email: "lee@x.com",
        rightToWork: "on",
        noCv: "on",
      }),
      meta: { now },
    });
    const employerReg = await createSubmission(db, {
      type: "employer_registration",
      data: parsed("employer_registration", {
        company: "Northfield Ltd",
        name: "Pat",
        phone: "020 7946 0018",
        email: "pat@northfield.co.uk",
      }),
      meta: { now },
    });

    const [b] = await db.select().from(submissions).where(eq(submissions.id, booking.id));
    expect(b.scheduledFor?.toISOString()).toBe("2026-12-01T09:30:00.000Z");
    expect(b.meetingType).toBe("Phone call");
    const [r] = await db.select().from(submissions).where(eq(submissions.id, reg.id));
    expect(r.status).toBe("awaiting_payment");
    expect(r.consentAt?.toISOString()).toBe(now.toISOString());
    expect(r.cvReceivedAt).toBeNull();
    const [er] = await db.select().from(submissions).where(eq(submissions.id, employerReg.id));
    expect(er.status).toBe("awaiting_payment");
    expect(er.consentAt).toBeNull();
  });
});
