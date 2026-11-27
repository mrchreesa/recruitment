import { after } from "next/server";
import { getDb } from "@/server/db/client";
import { sendAlert } from "@/server/notify/alert";
import { handleStripeWebhook } from "@/server/payments/webhook";

/** Stripe calls this when a registration payment completes. See src/server/payments/webhook.ts. */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[stripe] STRIPE_WEBHOOK_SECRET is not set");
    return new Response("Not configured", { status: 503 });
  }
  const outcome = await handleStripeWebhook(await getDb(), await request.text(), request.headers.get("stripe-signature"), secret);
  if (outcome.status === 400) return new Response(outcome.reason === "signature" ? "Bad signature" : "Bad payload", { status: 400 });
  if (outcome.result === "unmatched") console.warn("[stripe] payment with no matching registration — use Mark as paid if needed");
  if (outcome.result === "paid" && outcome.alert) {
    const alert = outcome.alert;
    after(() => sendAlert(alert));
  }
  // Always 200 once verified, so Stripe doesn't keep retrying events we've handled or don't need.
  return Response.json({ received: true, result: outcome.result });
}
