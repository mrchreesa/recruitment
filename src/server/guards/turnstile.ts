import "server-only";

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/**
 * Checks a Cloudflare Turnstile token.
 * - Not configured (no secret) → pass: spam protection is off, but leads are never lost.
 * - Configured, no/invalid token → fail.
 * - Cloudflare unreachable → pass and log: honeypot and rate limit still apply.
 */
export async function verifyTurnstile({
  token,
  secret = process.env.TURNSTILE_SECRET_KEY,
  ip,
  fetchImpl = fetch,
}: {
  token: string | undefined;
  secret?: string;
  ip?: string;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  if (!secret) return true;
  if (!token) return false;

  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);

  try {
    const res = await fetchImpl(SITEVERIFY, { method: "POST", body, signal: AbortSignal.timeout(5_000) });
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch (error) {
    console.error("[turnstile] verification unavailable, allowing submission", error);
    return true;
  }
}
