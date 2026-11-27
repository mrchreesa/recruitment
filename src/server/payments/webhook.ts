import "server-only";
import type { Db } from "@/server/db/client";
import { stripeEvents } from "@/server/db/schema";
import { findRegistrationForPayment, markPaid } from "@/server/admin/workflow";
import type { AlertInput } from "@/server/notify/alert";
import { verifyStripeSignature } from "./stripe-signature";

type CheckoutSession = {
  payment_status?: string;
  payment_link?: string | null;
  currency?: string | null;
  client_reference_id?: string | null;
  customer_details?: { email?: string | null } | null;
  customer_email?: string | null;
};

type RegistrationType = "candidate_registration" | "employer_registration";

/**
 * Which Stripe Payment Link pays for which registration (live links in src/lib/content.ts). A
 * payment only counts for a registration of the type its link sells, so paying the £30 candidate
 * link can never mark an employer registration paid, whatever reference is put in the URL.
 * Override with STRIPE_CANDIDATE_LINK_ID / STRIPE_EMPLOYER_LINK_ID for test-mode links.
 */
export function registrationPaymentLinks(env: Record<string, string | undefined> = process.env): Record<string, RegistrationType> {
  return {
    [env.STRIPE_CANDIDATE_LINK_ID || "plink_1Ug1kNDIFudheP1LkmasxKkS"]: "candidate_registration", // £30 one-off
    [env.STRIPE_EMPLOYER_LINK_ID || "plink_1Ug1kODIFudheP1LYHsIzrFU"]: "employer_registration", // £1,250 one-off
  };
}

const HANDLED = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

export type WebhookOutcome =
  | { status: 400; reason: "signature" | "payload" }
  | { status: 200; result: "ignored" | "waiting" | "duplicate" | "unmatched" | "other_product" }
  | { status: 200; result: "paid"; alert: AlertInput | null };

/**
 * Stripe → "registration paid". Payment Links create Checkout Sessions. The link used decides the
 * registration type; within that type we match by our ref (client_reference_id), falling back to
 * the latest unpaid registration for the payer's email. Each event id is applied once, however
 * often Stripe retries it. Anything that doesn't fit is left for the team's "Mark as paid".
 */
export async function handleStripeWebhook(
  db: Db,
  body: string,
  signature: string | null,
  secret: string,
  now: Date = new Date(),
  links: Record<string, RegistrationType> = registrationPaymentLinks(),
): Promise<WebhookOutcome> {
  if (!verifyStripeSignature(body, signature, secret, now)) return { status: 400, reason: "signature" };

  let event: { id?: string; type?: string; data?: { object?: CheckoutSession } };
  try {
    event = JSON.parse(body);
  } catch {
    return { status: 400, reason: "payload" };
  }
  if (!event.id || !event.type || !HANDLED.has(event.type)) return { status: 200, result: "ignored" };

  const session = event.data?.object ?? {};
  // Card payments are paid on completion; slower methods finish later with async_payment_succeeded.
  if (event.type === "checkout.session.completed" && session.payment_status === "unpaid") return { status: 200, result: "waiting" };

  const type = session.payment_link ? links[session.payment_link] : undefined;
  if (!type || (session.currency && session.currency.toLowerCase() !== "gbp")) return { status: 200, result: "other_product" };

  return db.transaction(async (tx) => {
    const [fresh] = await tx.insert(stripeEvents).values({ id: event.id!, type: event.type!, receivedAt: now }).onConflictDoNothing().returning({ id: stripeEvents.id });
    if (!fresh) return { status: 200, result: "duplicate" } as const;
    const txDb = tx as unknown as Db;
    const id = await findRegistrationForPayment(txDb, type, {
      ref: session.client_reference_id,
      email: session.customer_details?.email ?? session.customer_email,
    });
    if (!id) return { status: 200, result: "unmatched" } as const;
    return { status: 200, result: "paid", alert: await markPaid(txDb, null, id, "stripe", now) } as const;
  });
}
