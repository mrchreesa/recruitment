import "server-only";
import type { Db } from "@/server/db/client";
import { stripeEvents } from "@/server/db/schema";
import { findRegistrationForPayment, markPaid } from "@/server/admin/workflow";
import type { AlertInput } from "@/server/notify/alert";
import { verifyStripeSignature } from "./stripe-signature";

type CheckoutSession = {
  payment_status?: string;
  client_reference_id?: string | null;
  customer_details?: { email?: string | null } | null;
  customer_email?: string | null;
};

const HANDLED = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

export type WebhookOutcome =
  | { status: 400; reason: "signature" | "payload" }
  | { status: 200; result: "ignored" | "waiting" | "duplicate" | "unmatched" }
  | { status: 200; result: "paid"; alert: AlertInput | null };

/**
 * Stripe → "registration paid". Payment Links create Checkout Sessions; we match one to the
 * registration by our ref (client_reference_id), falling back to the latest unpaid registration for
 * the payer's email. Each event id is applied once, however often Stripe retries it.
 */
export async function handleStripeWebhook(db: Db, body: string, signature: string | null, secret: string, now: Date = new Date()): Promise<WebhookOutcome> {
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

  return db.transaction(async (tx) => {
    const [fresh] = await tx.insert(stripeEvents).values({ id: event.id!, type: event.type!, receivedAt: now }).onConflictDoNothing().returning({ id: stripeEvents.id });
    if (!fresh) return { status: 200, result: "duplicate" } as const;
    const txDb = tx as unknown as Db;
    const id = await findRegistrationForPayment(txDb, {
      ref: session.client_reference_id,
      email: session.customer_details?.email ?? session.customer_email,
    });
    if (!id) return { status: 200, result: "unmatched" } as const;
    return { status: 200, result: "paid", alert: await markPaid(txDb, null, id, "stripe", now) } as const;
  });
}
