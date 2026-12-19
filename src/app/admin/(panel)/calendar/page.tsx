import { formatInTimeZone } from "date-fns-tz";
import type { Metadata } from "next";
import Link from "next/link";
import { StatusPill } from "@/components/admin/inbox-list";
import { initials } from "@/components/admin/format";
import { cx } from "@/components/ui";
import { bankHolidays } from "@/server/admin/bank-holidays";
import { calendarWeek, clashes, mondayOf, type CalendarBooking } from "@/server/admin/views";
import { requireUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const metadata: Metadata = { title: "Calendar" };

const UK = "Europe/London";
type Props = { searchParams: Promise<{ week?: string }> };

function shift(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const noon = (day: string) => new Date(`${day}T12:00:00Z`);

function BookingCard({ b, clash }: { b: CalendarBooking; clash: boolean }) {
  return (
    <Link
      prefetch={false}
      href={`/admin/submissions?view=booking&id=${b.id}`}
      className={cx(
        "block rounded-xl border px-3 py-2 transition-colors hover:border-ink/40",
        clash ? "border-coral bg-coral-soft" : b.status === "closed" ? "border-line bg-cream/60 opacity-70" : "border-line bg-white",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="font-display text-[0.95rem] font-extrabold tabular-nums">{b.scheduledFor ? formatInTimeZone(b.scheduledFor, UK, "h:mmaaa") : "Any time"}</span>
        {b.assigneeName && (
          <span title={`Assigned to ${b.assigneeName}`} className="grid h-5 w-5 place-items-center rounded-full bg-grape-soft text-[0.56rem] font-bold text-grape-mid">
            {initials(b.assigneeName)}
          </span>
        )}
      </span>
      <span className="block truncate text-[0.84rem] font-bold">{b.name}</span>
      <span className="block truncate text-[0.74rem] text-ink-2">{[b.meetingType, b.company ?? b.topic].filter(Boolean).join(" · ") || b.ref}</span>
      <span className="mt-1.5 flex items-center gap-1.5">
        <StatusPill status={b.status} />
        {clash && <span className="text-[0.68rem] font-bold text-coral">Same time as another</span>}
      </span>
    </Link>
  );
}

/** A week of bookings, Monday to Saturday. Bookings at the same time are flagged so clashes get sorted by hand. */
export default async function CalendarPage({ searchParams }: Props) {
  await requireUser();
  const { week: requested } = await searchParams;
  const now = new Date();
  const thisWeek = mondayOf(now);
  const week = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && noon(requested).getUTCDay() === 1 ? requested : thisWeek;

  const [{ scheduled, unscheduled, days }, holidays] = await Promise.all([calendarWeek(await getDb(), week), bankHolidays()]);
  const clashing = clashes(scheduled);
  const today = formatInTimeZone(now, UK, "yyyy-MM-dd");
  const openDays = days.slice(0, 6); // the office is closed on Sundays
  const range = `${formatInTimeZone(noon(days[0]), UK, "d MMM")} – ${formatInTimeZone(noon(days[5]), UK, "d MMM yyyy")}`;
  const nav = "rounded-full border border-line bg-white px-3 py-1 text-[0.8rem] font-semibold text-ink-2 hover:border-ink hover:text-ink";

  return (
    <div className="flex w-full flex-col gap-5 px-4 py-6 md:px-8 md:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Calendar</h1>
          <p className="text-[0.88rem] text-ink-3">
            {range} · {scheduled.length} booking{scheduled.length === 1 ? "" : "s"}
            {clashing.size > 0 && <span className="font-bold text-coral"> · {clashing.size} at clashing times</span>}
          </p>
        </div>
        <nav aria-label="Weeks" className="flex gap-2">
          <Link prefetch={false} href={`/admin/calendar?week=${shift(week, -7)}`} className={nav}>
            ← Previous
          </Link>
          {week !== thisWeek && (
            <Link prefetch={false} href="/admin/calendar" className={nav}>
              This week
            </Link>
          )}
          <Link prefetch={false} href={`/admin/calendar?week=${shift(week, 7)}`} className={nav}>
            Next →
          </Link>
        </nav>
      </header>

      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        {openDays.map((day) => {
          const items = scheduled.filter((b) => (b.scheduledFor ? formatInTimeZone(b.scheduledFor, UK, "yyyy-MM-dd") : b.day) === day);
          const holiday = holidays.has(day);
          return (
            <section
              key={day}
              aria-label={formatInTimeZone(noon(day), UK, "EEEE d MMMM")}
              className={cx("flex flex-col gap-2 rounded-2xl border p-3 xl:min-h-40", day === today ? "border-grape bg-grape-soft/40" : "border-line bg-white/70")}
            >
              <h2 className="flex items-baseline justify-between gap-2">
                <span className="text-[0.86rem] font-bold">{formatInTimeZone(noon(day), UK, "EEE d MMM")}</span>
                {day === today && <span className="text-[0.68rem] font-bold text-grape">Today</span>}
                {holiday && <span className="text-[0.68rem] font-bold text-coral">Bank holiday</span>}
              </h2>
              {items.length === 0 ? (
                <p className="text-[0.78rem] text-ink-3">No bookings</p>
              ) : (
                items.map((b) => <BookingCard key={b.id} b={b} clash={clashing.has(b.id)} />)
              )}
            </section>
          );
        })}
      </div>

      {unscheduled.length > 0 && (
        <section className="rounded-2xl border border-line bg-white p-4">
          <h2 className="mb-2 text-[0.86rem] font-bold">No day picked ({unscheduled.length})</h2>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {unscheduled.map((b) => (
              <BookingCard key={b.id} b={b} clash={false} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
