import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/server/db/client";
import { createTestDb } from "@/test/db";
import { hashIp } from "./ip";
import { checkRateLimit } from "./rate-limit";
import { verifyTurnstile } from "./turnstile";

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => ({ db, close } = await createTestDb()));
afterAll(() => close());

describe("checkRateLimit", () => {
  const opts = { limit: 3, windowMs: 10 * 60_000 };
  const t0 = new Date("2026-11-27T10:00:00Z");

  it("allows up to the limit inside a window, then blocks", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await checkRateLimit(db, "submit:a", opts, t0));
    expect(results).toEqual([true, true, true, false]);
  });

  it("keeps keys separate and starts a fresh window once the old one has passed", async () => {
    expect(await checkRateLimit(db, "submit:b", opts, t0)).toBe(true);
    const later = new Date(t0.getTime() + 10 * 60_000 + 1);
    expect(await checkRateLimit(db, "submit:a", opts, later)).toBe(true);
  });
});

describe("hashIp", () => {
  it("is stable per salt, differs across salts, and never contains the IP", () => {
    expect(hashIp("203.0.113.9", "s1")).toBe(hashIp("203.0.113.9", "s1"));
    expect(hashIp("203.0.113.9", "s1")).not.toBe(hashIp("203.0.113.9", "s2"));
    expect(hashIp("203.0.113.9", "s1")).not.toContain("203");
    expect(hashIp("203.0.113.9", "s1")).toHaveLength(32);
  });
});

describe("verifyTurnstile", () => {
  const ok = (success: boolean) =>
    vi.fn(async () => new Response(JSON.stringify({ success }), { headers: { "content-type": "application/json" } }));

  it("passes when Turnstile isn't configured, so missing keys never lose leads", async () => {
    expect(await verifyTurnstile({ token: undefined, secret: undefined })).toBe(true);
  });

  it("fails without a token when configured", async () => {
    expect(await verifyTurnstile({ token: undefined, secret: "s", fetchImpl: ok(true) })).toBe(false);
  });

  it("asks Cloudflare and returns its verdict", async () => {
    const fetchImpl = ok(false);
    expect(await verifyTurnstile({ token: "t", secret: "s", ip: "1.2.3.4", fetchImpl })).toBe(false);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(String(init.body)).toContain("remoteip=1.2.3.4");
    expect(await verifyTurnstile({ token: "t", secret: "s", fetchImpl: ok(true) })).toBe(true);
  });

  it("fails open when Cloudflare can't be reached", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(await verifyTurnstile({ token: "t", secret: "s", fetchImpl })).toBe(true);
  });
});
