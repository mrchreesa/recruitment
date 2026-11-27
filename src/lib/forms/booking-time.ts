import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { saturdaySlots, weekdaySlots } from "./options";

const UK = "Europe/London";
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
/** How far ahead a booking may be — the form offers about two weeks; allow slack for slow submitters. */
const MAX_DAYS_AHEAD = 30;

/** 0 = Sunday … 6 = Saturday, for a YYYY-MM-DD calendar date. */
function weekday(day: string): number {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}

function isRealDate(day: string): boolean {
  if (!DAY_PATTERN.test(day)) return false;
  const d = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** The time slots offered on a given day (none on Sundays). */
export function slotsForDay(day: string): readonly string[] {
  const dow = weekday(day);
  if (dow === 0) return [];
  return dow === 6 ? saturdaySlots : weekdaySlots;
}

/** Why a booking day can't be accepted, or null if it's fine. `now` is injectable for tests. */
export function bookingDayProblem(day: string, now: Date = new Date()): string | null {
  if (!isRealDate(day)) return "Please pick a valid day.";
  const today = formatInTimeZone(now, UK, "yyyy-MM-dd");
  if (day <= today) return "That day is in the past — please pick another.";
  if (weekday(day) === 0) return "We're closed on Sundays — please pick another day.";
  const latest = new Date(`${today}T12:00:00Z`);
  latest.setUTCDate(latest.getUTCDate() + MAX_DAYS_AHEAD);
  if (day > latest.toISOString().slice(0, 10)) return "That day is too far ahead — please pick a sooner one.";
  return null;
}

/** "9:30am" on 2026-12-01 → the exact instant, reading the slot as UK local time (GMT or BST). */
export function toScheduledFor(day: string, slot: string): Date {
  const match = /^(\d{1,2}):(\d{2})(am|pm)$/.exec(slot);
  if (!match) throw new Error(`Unrecognised slot "${slot}"`);
  const [, h, m, meridiem] = match;
  const hour = (Number(h) % 12) + (meridiem === "pm" ? 12 : 0);
  return fromZonedTime(`${day}T${String(hour).padStart(2, "0")}:${m}:00`, UK);
}
