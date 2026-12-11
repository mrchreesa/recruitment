import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseSubmission } from "@/lib/forms/schemas";
import type { Db } from "@/server/db/client";
import { submissions } from "@/server/db/schema";
import { createSubmission } from "@/server/submissions/create";
import { createTestDb } from "@/test/db";
import { employerCheckoutUrl, previousEmployerLinkId } from "./links";
import { signStripePayload } from "./stripe-signature";
import { handleStripeWebhook, registrationPaymentLinks } from "./webhook";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createTestDb()));
afterAll(() => close());

const secret = "whsec_test";
const now = new Date("2026-11-27T10:00:00Z");

const CANDIDATE_LINK = "plink_candidate";
const EMPLOYER_LINK = "plink_employer";
const links = { [CANDIDATE_LINK]: "candidate_registration", [EMPLOYER_LINK]: "employer_registration" } as const;

async function registration(email: string, type: "candidate_registration" | "employer_registration" = "candidate_registration") {
  const fd = new FormData();
  const fields: Record<string, string> =
    type === "employer_registration"
      ? { company: "Acme", name: "Reg Person", phone: "07700 900123", email }
      : {
          name: "Reg Person",
          phone: "07700 900123",
          email,
          location: "Croydon",
          workType: "Warehouse & Logistics",
          availability: "Immediately",
          noCv: "on",
          rightToWork: "on",
          consent: "on",
        };
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const parsed = parseSubmission(type, fd, now);
  if (!parsed.success) throw new Error("bad seed");
  return createSubmission(db, { type, data: parsed.data, meta: { now } });
}

function deliver(event: object, paymentLinks: ReturnType<typeof registrationPaymentLinks> = links) {
  const body = JSON.stringify(event);
  return handleStripeWebhook(db, body, signStripePayload(body, secret, now), secret, now, paymentLinks);
}

const completed = (id: string, object: object) => ({
  id,
  type: "checkout.session.completed",
  data: { object: { payment_status: "paid", payment_link: CANDIDATE_LINK, currency: "gbp", ...object } },
});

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

  it("never lets one product's payment mark another type of registration paid", async () => {
    const employer = await registration("boss@example.com", "employer_registration");
    // Paying the cheap candidate link with the employer's ref (or email) must not count.
    expect(await deliver(completed("evt_7", { client_reference_id: employer.ref }))).toEqual({ status: 200, result: "unmatched" });
    expect(await deliver(completed("evt_8", { customer_details: { email: "boss@example.com" } }))).toEqual({ status: 200, result: "unmatched" });
    // Other products (e.g. the quarterly subscription link) and other currencies are left alone.
    expect(await deliver(completed("evt_9", { payment_link: "plink_other", client_reference_id: employer.ref }))).toEqual({ status: 200, result: "other_product" });
    expect(await deliver(completed("evt_10", { payment_link: EMPLOYER_LINK, currency: "usd", client_reference_id: employer.ref }))).toEqual({ status: 200, result: "other_product" });
    let [row] = await db.select().from(submissions).where(eq(submissions.id, employer.id));
    expect(row.status).toBe("awaiting_payment");

    expect(await deliver(completed("evt_11", { payment_link: EMPLOYER_LINK, client_reference_id: employer.ref }))).toMatchObject({ result: "paid" });
    [row] = await db.select().from(submissions).where(eq(submissions.id, employer.id));
    expect(row.status).toBe("new");
  });

  it("accepts payments from the new and previous employer links during cutover", async () => {
    const oldRegistration = await registration("previous@example.com", "employer_registration");
    const newRegistration = await registration("replacement@example.com", "employer_registration");
    const paymentLinks = registrationPaymentLinks({ STRIPE_EMPLOYER_LINK_ID: EMPLOYER_LINK });
    for (const [record, link] of [[oldRegistration, previousEmployerLinkId], [newRegistration, EMPLOYER_LINK]] as const) {
      const event = completed(`evt_${record.ref}`, { client_reference_id: record.ref, payment_link: link });
      expect(await deliver(event, paymentLinks)).toMatchObject({ result: "paid", alert: { ref: record.ref } });
    }
  });

  it("rejects bad signatures", async () => {
    const body = JSON.stringify(completed("evt_6", {}));
    expect(await handleStripeWebhook(db, body, signStripePayload(body, "whsec_wrong", now), secret, now)).toEqual({ status: 400, reason: "signature" });
  });
});

describe("Employer checkout configuration", () => {
  it("requires the replacement link and rejects the old checkout", () => {
    const config = {
      STRIPE_EMPLOYER_LINK_URL: "https://buy.stripe.com/test_replacement",
      STRIPE_EMPLOYER_LINK_ID: EMPLOYER_LINK,
    };
    expect(employerCheckoutUrl({})).toBe("");
    expect(employerCheckoutUrl({ ...config, STRIPE_EMPLOYER_LINK_ID: "" })).toBe("");
    expect(employerCheckoutUrl({ ...config, STRIPE_EMPLOYER_LINK_ID: previousEmployerLinkId })).toBe("");
    expect(employerCheckoutUrl({ ...config, STRIPE_EMPLOYER_LINK_URL: "https://buy.stripe.com/00w4gz2fnd7U30nbj23Nm01" })).toBe("");
    expect(employerCheckoutUrl(config)).toBe(config.STRIPE_EMPLOYER_LINK_URL);
  });
});
