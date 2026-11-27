import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { SubmissionType } from "@/lib/forms/definitions";

const UK = "Europe/London";
const HOUR = 3_600_000;

/**
 * How quickly each kind of submission should get its first call, in working hours.
 * The clock runs in UK time and stops on Sundays and England & Wales bank holidays,
 * matching what the site promises ("within 24 hours (Mon–Sat)", "within one working day").
 * Change the numbers here to change the targets everywhere.
 */
export const RESPONSE_TARGET_HOURS: Partial<Record<SubmissionType, number>> = {
  job_seeker: 24,
  contact: 24,
  employer_brief: 24,
  candidate_registration: 24,
  employer_registration: 24,
};

/** Amber from this share of the target, red once it has passed. */
export const AMBER_AT = 0.8;

function nextDay(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function isClosed(day: string, closedDays: ReadonlySet<string>): boolean {
  return new Date(`${day}T12:00:00Z`).getUTCDay() === 0 || closedDays.has(day);
}

/** Milliseconds between two instants that fall on open days (not Sundays or bank holidays), UK time. */
export function workingMsBetween(from: Date, to: Date, closedDays: ReadonlySet<string>): number {
  if (to <= from) return 0;
  let total = 0;
  let day = formatInTimeZone(from, UK, "yyyy-MM-dd");
  const lastDay = formatInTimeZone(to, UK, "yyyy-MM-dd");
  for (let i = 0; i < 400; i++) {
    const following = nextDay(day);
    if (!isClosed(day, closedDays)) {
      const start = Math.max(from.getTime(), fromZonedTime(`${day}T00:00:00`, UK).getTime());
      const end = Math.min(to.getTime(), fromZonedTime(`${following}T00:00:00`, UK).getTime());
      if (end > start) total += end - start;
    }
    if (day === lastDay) break;
    day = following;
  }
  return total;
}

export type ClockLevel = "ok" | "amber" | "red";
export type ResponseClock = { level: ClockLevel; label: string; elapsedHours: number; targetHours: number };

function hm(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(mins / 60);
  return h >= 1 ? `${h}h ${mins % 60}m` : `${mins}m`;
}

/** Where a waiting submission is against its first-call target, or null if the type has none. */
export function responseClock(
  type: SubmissionType,
  waitingSince: Date,
  now: Date,
  closedDays: ReadonlySet<string>,
): ResponseClock | null {
  const targetHours = RESPONSE_TARGET_HOURS[type];
  if (!targetHours) return null;
  const elapsed = workingMsBetween(waitingSince, now, closedDays);
  const target = targetHours * HOUR;
  const level: ClockLevel = elapsed >= target ? "red" : elapsed >= target * AMBER_AT ? "amber" : "ok";
  const label = level === "red" ? `${hm(elapsed - target)} over` : `${hm(target - elapsed)} left`;
  return { level, label, elapsedHours: elapsed / HOUR, targetHours };
}
