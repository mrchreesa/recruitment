import "server-only";
import { createHash } from "node:crypto";

/** Salted, truncated SHA-256 of a visitor IP — enough to rate-limit, useless for identifying anyone. */
export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

/** The visitor's IP as Vercel reports it (first hop of x-forwarded-for). */
export function clientIp(headers: Headers): string | undefined {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || undefined;
}

export function ipSalt(): string {
  return process.env.IP_HASH_SALT ?? "dev-only-salt";
}
