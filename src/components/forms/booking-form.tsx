"use client";

import { useState, useSyncExternalStore } from "react";
import { bookingTopics, callTypes, saturdaySlots, weekdaySlots } from "@/lib/forms/options";
import { Check, ChipGroup, Field, FormSection, FormShell, TextareaField } from "./form-kit";
import { cx } from "../ui";

type Day = { key: string; weekday: string; date: string; month: string; saturday: boolean };

function nextWorkingDays(count: number): Day[] {
  const out: Day[] = [];
  const cursor = new Date();
  cursor.setDate(cursor.getDate() + 1);
  while (out.length < count) {
    const day = cursor.getDay();
    if (day !== 0) {
      out.push({
        key: cursor.toISOString().slice(0, 10),
        weekday: cursor.toLocaleDateString("en-GB", { weekday: "short" }),
        date: String(cursor.getDate()),
        month: cursor.toLocaleDateString("en-GB", { month: "short" }),
        saturday: day === 6,
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

/**
 * The slots depend on today's date, so they can only be built in the browser —
 * a prerendered list would go stale and break hydration. `useSyncExternalStore`
 * reads them client-side only: `null` on the server and during hydration, the
 * cached list on every render after that.
 */
let dayCache: Day[] | null = null;
const readDays = () => (dayCache ??= nextWorkingDays(8));
const noServerDays = () => null;
const neverChanges = () => () => {};

export function BookingForm({ id = "booking" }: { id?: string }) {
  const days = useSyncExternalStore(neverChanges, readDays, noServerDays);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);

  const selected = days?.find((d) => d.key === pickedDay) ?? days?.[0] ?? null;
  const day = selected?.key ?? null;
  const slots = selected?.saturday ? saturdaySlots : weekdaySlots;

  return (
    <FormShell
      type="booking"
      id={id}
      submitLabel="Confirm my consultation"
      accent="grape"
      successTitle="Thanks, we've got your booking."
      successBody="One of the team will be in touch shortly to confirm your call."
      footnote="Free, no obligation, and normally about 20 minutes."
    >
      {day && <input type="hidden" name="day" value={day} />}
      {slot && <input type="hidden" name="slot" value={slot} />}

      <FormSection step="1" title="Pick a day">
        {!days ? (
          <div className="flex gap-2.5 overflow-hidden">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-[86px] w-[74px] shrink-0 animate-pulse rounded-2xl bg-cream" />
            ))}
          </div>
        ) : (
          <div className="no-scrollbar -mx-1 flex gap-2.5 overflow-x-auto px-1 pb-1">
            {days.map((d) => {
              const on = day === d.key;
              return (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => {
                    setPickedDay(d.key);
                    setSlot(null);
                  }}
                  className={cx(
                    "flex w-[74px] shrink-0 flex-col items-center gap-0.5 rounded-2xl border-2 py-3 transition-all duration-150",
                    on
                      ? "border-ink bg-grape text-white shadow-block"
                      : "border-line bg-white text-ink hover:border-ink/40",
                  )}
                >
                  <span className="text-[0.68rem] font-bold uppercase tracking-wider opacity-70">
                    {d.weekday}
                  </span>
                  <span className="font-display text-2xl font-extrabold leading-none">{d.date}</span>
                  <span className="text-[0.66rem] font-semibold opacity-70">
                    {d.month}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </FormSection>

      <FormSection step="2" title="Pick a time">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {slots.map((s) => {
            const on = slot === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => setSlot(s)}
                className={cx(
                  "rounded-2xl border-2 py-3 text-[0.85rem] font-bold tracking-tight transition-all duration-150",
                  on
                    ? "border-ink bg-zest text-ink shadow-block"
                    : "border-line bg-white text-ink hover:border-ink/40",
                )}
              >
                {s}
              </button>
            );
          })}
        </div>
        <p className="text-[0.78rem] text-ink-3">
          All times UK. Can&rsquo;t see one that works? Tell us below and we&rsquo;ll do our best to
          fit around you.
        </p>
      </FormSection>

      <FormSection step="3" title="Your details">
        <ChipGroup label="How should we meet?" name="meetingType" options={callTypes} single />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Full name" name="name" required autoComplete="name" placeholder="Sarah Whitfield" />
          <Field label="Company" name="company" autoComplete="organization" placeholder="Your company" hint="If applicable" />
          <Field label="Email address" name="email" type="email" required autoComplete="email" placeholder="you@company.co.uk" />
          <Field label="Phone number" name="phone" type="tel" required autoComplete="tel" placeholder="07700 900123" />
        </div>
        <ChipGroup label="What's it about?" name="topic" options={bookingTopics} single />
        <TextareaField
          label="Anything we should know first?"
          name="message"
          rows={3}
          hint="Optional"
          placeholder="A quick line about your situation means we can come prepared."
        />
        <Check
          name="consent"
          required
          label={
            <>
              I&rsquo;m happy for <span className="font-semibold text-ink">The JobFather</span> to contact me
              about this booking and hold my details in line with their privacy policy.
            </>
          }
        />
      </FormSection>
    </FormShell>
  );
}
