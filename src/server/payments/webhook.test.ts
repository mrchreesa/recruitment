import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseSubmission } from "@/lib/forms/schemas";
import type { Db } from "@/server/db/client";
import { submissions } from "@/server/db/schema";
import { createSubmission } from "@/server/submissions/create";
import { createTestDb } from "@/test/db";
import { signStripePayload } from "./stripe-signature";
import { handleStripeWebhook } from "./webhook";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createTestDb()));
afterAll(() => close());

const secret = "whsec_test";
const now = new Date("2026-11-27T10:00:00Z");

async function registration(email: string) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ name: "Reg Person", phone: "07700 900123", email })) fd.append(k, v);
  const parsed = parseSubmission("candidate_registration", fd, now);
  if (!parsed.success) throw new Error("bad seed");
  return createSubmission(db, { type: "candidate_registration", data: parsed.data, meta: { now } });
}

function deliver(event: object) {
  const body = JSON.stringify(event);
  return handleStripeWebhook(db, body, signStripePayload(body, secret, now), secret, now);
}

const completed = (id: string, object: object) => ({ id, type: "checkout.session.completed", data: { object: { payment_status: "paid", ...object } } });

describe("Stripe webhook", () => {
  it("marks the registration named by client_reference_id as paid, once", async () => {
    const reg = await registration("a@example.com");
    const first = await deliver(completed("evt_1", { client_reference_id: reg.ref }));
    expect(first).toMatchObject({ status: 200, result: "paid", alert: { ref: reg.ref } });
    expect(await deliver(completed("evt_1", { client_reference_id: reg.ref }))).toEqual({ status: 200, result: "duplicate" });
    const [row] = await db.select().from(submissions).where(eq(submissions.id, reg.id));
    expect(row.status).toBe("new");
  });

  it("falls back to the payer's email, and ignores unpaid or unrelated events", async () => {
    const reg = await registration("b@example.com");
    expect(await deliver(completed("evt_2", { payment_status: "unpaid", customer_details: { email: "b@example.com" } }))).toEqual({ status: 200, result: "waiting" });
    expect(await deliver({ id: "evt_3", type: "invoice.paid", data: { object: {} } })).toEqual({ status: 200, result: "ignored" });
    expect(await deliver(completed("evt_4", { customer_details: { email: "B@Example.com" } }))).toMatchObject({ result: "paid", alert: { ref: reg.ref } });
    expect(await deliver(completed("evt_5", { customer_details: { email: "nobody@example.com" } }))).toEqual({ status: 200, result: "unmatched" });
  });

  it("rejects bad signatures", async () => {
    const body = JSON.stringify(completed("evt_6", {}));
    expect(await handleStripeWebhook(db, body, signStripePayload(body, "whsec_wrong", now), secret, now)).toEqual({ status: 400, reason: "signature" });
  });
});
