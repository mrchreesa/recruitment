import { describe, expect, it } from "vitest";
import { responseClock, workingMsBetween } from "./response-time";

const H = 3_600_000;
const none = new Set<string>();

describe("workingMsBetween", () => {
  it("counts plain clock time on open days", () => {
    expect(workingMsBetween(new Date("2026-11-24T09:00:00Z"), new Date("2026-11-24T15:30:00Z"), none)).toBe(6.5 * H);
  });

  it("skips Sundays", () => {
    // Sat 28 Nov 18:00 → Mon 30 Nov 10:00 = 6h Sat + 0 Sun + 10h Mon
    expect(workingMsBetween(new Date("2026-11-28T18:00:00Z"), new Date("2026-11-30T10:00:00Z"), none)).toBe(16 * H);
  });

  it("skips bank holidays", () => {
    const holidays = new Set(["2026-12-25", "2026-12-28"]);
    // Thu 24 Dec 12:00 → Tue 29 Dec 12:00: Thu 12h, Fri hol, Sat 24h, Sun closed, Mon hol, Tue 12h
    expect(workingMsBetween(new Date("2026-12-24T12:00:00Z"), new Date("2026-12-29T12:00:00Z"), holidays)).toBe(48 * H);
  });

  it("uses UK days across the clocks changing (BST)", () => {
    // Sat 4 Apr 2026 23:30 BST is 22:30Z; Sunday is closed; Monday 6 Apr is Easter Monday (holiday)
    const holidays = new Set(["2026-04-06"]);
    expect(workingMsBetween(new Date("2026-04-04T22:30:00Z"), new Date("2026-04-07T08:00:00Z"), holidays)).toBe(0.5 * H + 9 * H);
  });

  it("is zero when the end is before the start", () => {
    expect(workingMsBetween(new Date("2026-11-24T10:00:00Z"), new Date("2026-11-24T09:00:00Z"), none)).toBe(0);
  });
});

describe("responseClock", () => {
  const start = new Date("2026-11-24T09:00:00Z"); // Tuesday
  it("is ok, then amber at 80%, then red once the target passes", () => {
    expect(responseClock("job_seeker", start, new Date("2026-11-24T19:00:00Z"), none)).toMatchObject({ level: "ok", label: "14h 0m left" });
    expect(responseClock("job_seeker", start, new Date("2026-11-25T04:12:00Z"), none)?.level).toBe("amber");
    expect(responseClock("job_seeker", start, new Date("2026-11-25T11:30:00Z"), none)).toMatchObject({ level: "red", label: "2h 30m over" });
  });

  it("has no target for bookings", () => {
    expect(responseClock("booking", start, new Date(), none)).toBeNull();
  });
});
