import { describe, expect, it } from "vitest";
import { signStripePayload, verifyStripeSignature } from "./stripe-signature";

const secret = "whsec_test";
const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
const now = new Date("2026-11-27T10:00:00Z");

describe("verifyStripeSignature", () => {
  it("accepts a correctly signed, fresh payload", () => {
    expect(verifyStripeSignature(body, signStripePayload(body, secret, now), secret, now)).toBe(true);
  });

  it("rejects a changed body, the wrong secret, or a missing header", () => {
    const header = signStripePayload(body, secret, now);
    expect(verifyStripeSignature(body + " ", header, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, header, "whsec_other", now)).toBe(false);
    expect(verifyStripeSignature(body, null, secret, now)).toBe(false);
    expect(verifyStripeSignature(body, "t=123,v1=nothex", secret, now)).toBe(false);
  });

  it("rejects old deliveries (replays)", () => {
    const header = signStripePayload(body, secret, new Date(now.getTime() - 10 * 60_000));
    expect(verifyStripeSignature(body, header, secret, now)).toBe(false);
  });

  it("accepts when any of several v1 signatures matches (secret rotation)", () => {
    const good = signStripePayload(body, secret, now);
    const t = good.split(",")[0];
    const v1 = good.split(",")[1];
    expect(verifyStripeSignature(body, `${t},v1=${"0".repeat(64)},${v1}`, secret, now)).toBe(true);
  });
});
