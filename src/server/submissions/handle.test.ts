import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/server/db/client";
import { files, submissions } from "@/server/db/schema";
import { createTestDb } from "@/test/db";
import { handleSubmission, type HandleDeps } from "./handle";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createTestDb()));
afterAll(() => close());

const now = new Date("2026-11-27T10:00:00Z");

let deps: HandleDeps;
beforeEach(async () => {
  await db.delete(submissions);
  deps = {
    db,
    verifyTurnstile: vi.fn(async () => true),
    checkRateLimit: vi.fn(async () => true),
    cvExists: vi.fn(async () => true),
    ipSalt: "salt",
  };
});

function form(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.append(k, v);
  return fd;
}

const contact = { name: "Amara Bello", email: "amara@example.com", message: "Hello", consent: "on" };
const ctx = { ip: "203.0.113.9", sourcePath: "/contact", now };

describe("handleSubmission", () => {
  it("saves a valid submission and returns the ref plus an alert", async () => {
    const result = await handleSubmission(deps, "contact", form(contact), ctx);
    expect(result.state).toEqual({ status: "success", ref: "CT-0001" });
    expect(result.alert).toMatchObject({ ref: "CT-0001", type: "contact", name: "Amara Bello", email: "amara@example.com" });
    expect(await db.select().from(submissions)).toHaveLength(1);
    expect(deps.checkRateLimit).toHaveBeenCalledWith(expect.stringMatching(/^submit:[0-9a-f]{32}$/));
  });

  it("pretends to succeed for bots that fill the honeypot, saving nothing", async () => {
    const result = await handleSubmission(deps, "contact", form({ ...contact, website: "http://spam" }), ctx);
    expect(result.state.status).toBe("success");
    expect(result.alert).toBeUndefined();
    expect(await db.select().from(submissions)).toHaveLength(0);
  });

  it("stops on failed Turnstile and on rate limiting, before saving", async () => {
    deps.verifyTurnstile = vi.fn(async () => false);
    expect((await handleSubmission(deps, "contact", form(contact), ctx)).state).toEqual({ status: "verification_failed" });

    deps.verifyTurnstile = vi.fn(async () => true);
    deps.checkRateLimit = vi.fn(async () => false);
    expect((await handleSubmission(deps, "contact", form(contact), ctx)).state).toEqual({ status: "rate_limited" });
    expect(await db.select().from(submissions)).toHaveLength(0);
  });

  it("returns field errors for invalid input", async () => {
    const result = await handleSubmission(deps, "contact", form({ ...contact, email: "nope" }), ctx);
    expect(result.state).toEqual({ status: "invalid", fieldErrors: { email: "Please enter a valid email address." } });
  });

  it("keeps the lead but drops a CV reference that isn't really in storage", async () => {
    deps.cvExists = vi.fn(async () => false);
    const result = await handleSubmission(
      deps,
      "job_seeker",
      form({
        name: "Jordan",
        phone: "07984 690625",
        email: "j@x.com",
        location: "Croydon",
        workType: "Office & Admin",
        availability: "Immediately",
        consent: "on",
        cvPath: "cv/forged-abc.pdf",
        cvName: "forged.pdf",
      }),
      ctx,
    );
    expect(result.state.status).toBe("success");
    expect(await db.select().from(files)).toHaveLength(0);
  });

  it("doesn't alert for registrations until they're paid, and rejects a missing CV blob unless noCv is ticked", async () => {
    const candidate = {
      name: "Lee",
      phone: "07984 690625",
      email: "lee@x.com",
      location: "Croydon",
      workType: "Office & Admin",
      availability: "Immediately",
      rightToWork: "on",
      consent: "on",
    };

    deps.cvExists = vi.fn(async () => false);
    const forged = await handleSubmission(
      deps,
      "candidate_registration",
      form({ ...candidate, cvPath: "cv/missing-abc.pdf", cvName: "missing.pdf" }),
      ctx,
    );
    expect(forged.state.status).toBe("invalid");
    if (forged.state.status === "invalid") expect(forged.state.fieldErrors.cvPath).toMatch(/didn't finish uploading/i);

    deps.cvExists = vi.fn(async () => true);
    const result = await handleSubmission(
      deps,
      "candidate_registration",
      form({ ...candidate, cvPath: "cv/lee-abc.pdf", cvName: "lee.pdf" }),
      ctx,
    );
    expect(result.state).toEqual({ status: "success", ref: "CR-0001" });
    expect(result.alert).toBeUndefined();
    expect(await db.select().from(files)).toHaveLength(1);
  });

  it("reports a generic error if saving fails", async () => {
    const broken = { ...deps, db: { transaction: () => Promise.reject(new Error("db down")) } as unknown as Db };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await handleSubmission(broken, "contact", form(contact), ctx)).state).toEqual({ status: "error" });
  });
});
