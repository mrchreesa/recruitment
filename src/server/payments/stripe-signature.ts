import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Checks a Stripe webhook's `Stripe-Signature` header (Stripe's documented scheme: HMAC-SHA256 of
 * "<timestamp>.<raw body>" with the endpoint secret, compared to each v1 signature) and rejects
 * deliveries older than `toleranceSeconds`, so a captured request can't be replayed later.
 */
export function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
  now: Date = new Date(),
  toleranceSeconds = 300,
): boolean {
  if (!header || !secret) return false;
  let timestamp: number | undefined;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [key, value] = part.split("=", 2).map((s) => s?.trim());
    if (key === "t") timestamp = Number(value);
    else if (key === "v1" && value) signatures.push(value);
  }
  if (!timestamp || !Number.isFinite(timestamp) || signatures.length === 0) return false;
  if (Math.abs(now.getTime() / 1000 - timestamp) > toleranceSeconds) return false;

  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest();
  return signatures.some((sig) => {
    if (!/^[0-9a-f]{64}$/i.test(sig)) return false;
    return timingSafeEqual(Buffer.from(sig, "hex"), expected);
  });
}

/** Builds a valid header — for tests and local webhook simulation only. */
export function signStripePayload(payload: string, secret: string, now: Date = new Date()): string {
  const t = Math.floor(now.getTime() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${payload}`, "utf8").digest("hex");
  return `t=${t},v1=${v1}`;
}
