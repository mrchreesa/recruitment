import "server-only";
import { createHmac } from "node:crypto";
import { normalisePhone } from "@/lib/forms/phone";

/**
 * Keyed hash of an email or phone number, so an erased person can be recognised again (in a restored
 * backup) without keeping their details. Uses ERASURE_HASH_KEY, else BETTER_AUTH_SECRET — keep
 * whichever is used stable, or old erasure records stop matching.
 */
function key(): string {
  const k = process.env.ERASURE_HASH_KEY ?? process.env.BETTER_AUTH_SECRET;
  if (k) return k;
  if (process.env.NODE_ENV === "production") throw new Error("ERASURE_HASH_KEY or BETTER_AUTH_SECRET must be set.");
  return "dev-only-erasure-key";
}

export function identityHashes(person: { email?: string | null; phone?: string | null; phoneNormalised?: string | null }): string[] {
  const out = new Set<string>();
  const email = person.email?.trim().toLowerCase();
  if (email) out.add(createHmac("sha256", key()).update(`email:${email}`).digest("hex"));
  const phone = person.phoneNormalised ?? (person.phone ? normalisePhone(person.phone) : null);
  if (phone) out.add(createHmac("sha256", key()).update(`phone:${phone}`).digest("hex"));
  return [...out];
}
