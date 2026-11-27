import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** Salted, truncated SHA-256 of a visitor IP — enough to rate-limit, useless for identifying anyone. */
export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

/** The visitor's IP as Vercel reports it (first hop of x-forwarded-for). */
export function clientIp(headers: Headers): string | undefined {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || undefined;
}

let fallbackSalt: string | undefined;

/**
 * Salt for IP hashes. In production a missing IP_HASH_SALT must not mean a guessable salt (the IPv4
 * space is small enough to brute-force), nor refusing real submissions — so fall back to a random,
 * in-memory salt: hashes stay irreversible, and rate limiting only weakens to per-instance until it's set.
 */
export function ipSalt(): string {
  const configured = process.env.IP_HASH_SALT;
  if (configured) return configured;
  if (process.env.NODE_ENV !== "production") return "dev-only-salt";
  if (!fallbackSalt) {
    console.warn("[ip] IP_HASH_SALT is not set — using a random per-instance salt. Set it in Vercel.");
    fallbackSalt = randomBytes(32).toString("hex");
  }
  return fallbackSalt;
}
