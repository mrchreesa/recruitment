import { formatInTimeZone } from "date-fns-tz";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ago, exact, initials } from "@/components/admin/format";
import { StatusPill } from "@/components/admin/inbox-list";
import { TYPE_SHORT } from "@/components/admin/labels";
import { cx } from "@/components/ui";
import { responseClock, type ClockLevel } from "@/lib/admin/response-time";
import { bankHolidays } from "@/server/admin/bank-holidays";
import { todayData, type TodayRow } from "@/server/admin/views";
import { requireUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const metadata: Metadata = { title: "Today" };

const UK = "Europe/London";
const CLOCK_STYLE: Record<ClockLevel, string> = {
  ok: "bg-zest-soft text-ink border-zest-deep/40",
  amber: "bg-butter-soft text-ink border-butter",
  red: "bg-coral text-white border-coral",
};

function open(id: string) {
  return `/admin/submissions?id=${id}`;
}

function facts(r: TodayRow): string {
  return [r.company, r.location, r.sector].filter(Boolean).join(" · ");
}

function Panel({ title, count, children, empty, action }: { title: string; count: number; children: ReactNode; empty: string; action?: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col rounded-3xl border border-line bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="font-display text-lg font-extrabold tracking-tight">
          {title} <span className="ml-1 text-[0.9rem] font-bold text-ink-3 tabular-nums">{count}</span>
        </h2>
        {action}
      </header>
      {count === 0 ? <p className="px-5 py-10 text-center text-[0.9rem] text-ink-3">{empty}</p> : <ul className="divide-y divide-line">{children}</ul>}
    </section>
  );
}

function Who({ name }: { name: string | null }) {
  return name ? (
    <span title={`Assigned to ${name}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-grape-soft text-[0.62rem] font-bold text-grape-mid">
      {initials(name)}
    </span>
  ) : (
    <span title="Unassigned" className="h-6 w-6 shrink-0 rounded-full border border-dashed border-ink/20" />
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white px-5 py-4">
      <p className="text-[0.72rem] font-bold tracking-[0.1em] text-ink-3 uppercase">{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-[0.74rem] text-ink-3">{hint}</p>}
    </div>
  );
}

/** Home screen: who needs a first call, whose follow-up is due, and today's bookings. */
export default async function TodayPage() {
  const me = await requireUser();
  const now = new Date();
  const [data, holidays] = await Promise.all([todayData(await getDb(), me.id, now), bankHolidays()]);
  const { firstCalls, followUps, bookings, stats } = data;
  const overdue = firstCalls.filter((r) => responseClock(r.type, r.paidAt ?? r.createdAt, now, holidays)?.level === "red").length;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
      <header>
        <p className="text-[0.8rem] font-semibold text-ink-3">{formatInTimeZone(now, UK, "EEEE d MMMM")}</p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Today</h1>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="New this week" value={String(stats.newThisWeek)} hint="Since Monday" />
        <Stat
          label="Picked up"
          value={stats.pickedUpRate == null ? "—" : `${stats.pickedUpRate}%`}
          hint={stats.pickedUpBase ? `Of ${stats.pickedUpBase} from the last 30 days, no longer New` : "Nothing in the last 30 days"}
        />
        <Stat label="Placements this month" value={String(stats.placementsThisMonth)} hint="Recorded since the 1st" />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel
          title="Needs a first call"
          count={firstCalls.length}
          empty="No one's waiting for a call. Nice."
          action={overdue ? <span className="rounded-full bg-coral px-2.5 py-0.5 text-[0.74rem] font-bold text-white">{overdue} over target</span> : undefined}
        >
          {firstCalls.map((r) => {
            const since = r.paidAt ?? r.createdAt;
            const clock = responseClock(r.type, since, now, holidays);
            return (
              <li key={r.id}>
                <Link prefetch={false} href={open(r.id)} className="flex items-center gap-3 px-5 py-3 hover:bg-cream/60">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-[0.92rem] font-extrabold">{r.name}</span>
                      <span className="shrink-0 text-[0.72rem] text-ink-3">{TYPE_SHORT[r.type]}</span>
                    </span>
                    <span className="block truncate text-[0.8rem] text-ink-2">
                      {facts(r) || r.phone || r.ref} ·{" "}
                      <time dateTime={since.toISOString()} title={exact(since)} className="text-ink-3">
                        {r.paidAt ? "paid " : ""}
                        {ago(since, now)}
                      </time>
                    </span>
                  </span>
                  {clock && (
                    <span
                      className={cx("shrink-0 rounded-full border px-2 py-0.5 text-[0.72rem] font-bold tabular-nums", CLOCK_STYLE[clock.level])}
                      title={`Target: first call within ${clock.targetHours} working hours (Sundays and bank holidays don't count)`}
                    >
                      {clock.label}
                    </span>
                  )}
                  <Who name={r.assigneeName} />
                </Link>
              </li>
            );
          })}
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel title="Today's bookings" count={bookings.length} empty="No bookings today." action={<Link prefetch={false} href="/admin/calendar" className="text-[0.8rem] font-semibold text-grape underline underline-offset-2">Calendar</Link>}>
            {bookings.map((r) => (
              <li key={r.id}>
                <Link prefetch={false} href={open(r.id)} className="flex items-center gap-3 px-5 py-3 hover:bg-cream/60">
                  <span className="w-16 shrink-0 font-display text-[1.05rem] font-extrabold tabular-nums">
                    {r.scheduledFor ? formatInTimeZone(r.scheduledFor, UK, "h:mmaaa") : "—"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.92rem] font-bold">{r.name}</span>
                    <span className="block truncate text-[0.8rem] text-ink-2">{[r.meetingType, r.company].filter(Boolean).join(" · ") || r.ref}</span>
                  </span>
                  <StatusPill status={r.status} />
                  <Who name={r.assigneeName} />
                </Link>
              </li>
            ))}
          </Panel>

          <Panel title="Follow-ups due" count={followUps.length} empty="No follow-ups due today.">
            {followUps.map((r) => {
              const late = r.followUpAt! < now;
              return (
                <li key={r.id}>
                  <Link prefetch={false} href={open(r.id)} className="flex items-center gap-3 px-5 py-3 hover:bg-cream/60">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="truncate text-[0.92rem] font-bold">{r.name}</span>
                        {r.assigneeId === me.id && <span className="shrink-0 rounded-full bg-grape-soft px-1.5 text-[0.66rem] font-bold text-grape-mid">Yours</span>}
                      </span>
                      <span className={cx("block text-[0.8rem]", late ? "font-bold text-coral" : "text-ink-2")} title={exact(r.followUpAt!)}>
                        {late ? "Overdue · " : "Due "}
                        {formatInTimeZone(r.followUpAt!, UK, late && r.followUpAt! < new Date(now.getTime() - 86_400_000) ? "EEE d MMM, h:mmaaa" : "h:mmaaa")}
                      </span>
                    </span>
                    <StatusPill status={r.status} />
                    <Who name={r.assigneeName} />
                  </Link>
                </li>
              );
            })}
          </Panel>
        </div>
      </div>
    </div>
  );
}
