import { describe, expect, it } from "vitest";
import { bookingDayProblem, slotsForDay, toScheduledFor } from "./booking-time";
import { isPlausiblePhone, normalisePhone } from "./phone";

describe("normalisePhone", () => {
  it("turns UK numbers in any common format into E.164", () => {
    expect(normalisePhone("07984 690625")).toBe("+447984690625");
    expect(normalisePhone("+44 7984 690625")).toBe("+447984690625");
    expect(normalisePhone("0044 7984 690625")).toBe("+447984690625");
    expect(normalisePhone("020 7946 0018")).toBe("+442079460018");
  });

  it("returns null for things that aren't phone numbers", () => {
    expect(normalisePhone("12345")).toBeNull();
    expect(normalisePhone("call me")).toBeNull();
    expect(normalisePhone("")).toBeNull();
  });

  it("accepts the placeholder-style drama numbers as plausible input", () => {
    expect(isPlausiblePhone("07700 900123")).toBe(true);
    expect(isPlausiblePhone("12")).toBe(false);
  });
});

describe("toScheduledFor", () => {
  it("reads slots as UK time in winter (GMT)", () => {
    expect(toScheduledFor("2026-12-01", "9:30am").toISOString()).toBe("2026-12-01T09:30:00.000Z");
    expect(toScheduledFor("2026-12-01", "12:30pm").toISOString()).toBe("2026-12-01T12:30:00.000Z");
    expect(toScheduledFor("2026-12-05", "2:00pm").toISOString()).toBe("2026-12-05T14:00:00.000Z");
  });

  it("reads slots as UK time in summer (BST)", () => {
    expect(toScheduledFor("2026-06-02", "10:30am").toISOString()).toBe("2026-06-02T09:30:00.000Z");
  });
});

describe("slotsForDay", () => {
  it("uses Saturday hours on Saturdays and none on Sundays", () => {
    expect(slotsForDay("2026-12-05")).toContain("10:00am"); // Saturday
    expect(slotsForDay("2026-12-05")).not.toContain("9:30am");
    expect(slotsForDay("2026-12-01")).toContain("9:30am"); // Tuesday
    expect(slotsForDay("2026-12-06")).toEqual([]); // Sunday
  });
});

describe("bookingDayProblem", () => {
  const now = new Date("2026-11-27T10:00:00Z"); // a Friday

  it("accepts the next few working days", () => {
    expect(bookingDayProblem("2026-11-28", now)).toBeNull(); // Saturday
    expect(bookingDayProblem("2026-12-08", now)).toBeNull();
  });

  it("rejects Sundays, past days, today, far-future days and junk", () => {
    expect(bookingDayProblem("2026-11-29", now)).toMatch(/Sunday/);
    expect(bookingDayProblem("2026-11-26", now)).toMatch(/past/);
    expect(bookingDayProblem("2026-11-27", now)).toMatch(/past/);
    expect(bookingDayProblem("2027-02-01", now)).toMatch(/far/);
    expect(bookingDayProblem("not-a-date", now)).toMatch(/valid/);
  });
});
