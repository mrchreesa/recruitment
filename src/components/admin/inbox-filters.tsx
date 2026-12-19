"use client";

import { useQueryStates } from "nuqs";
import { useEffect, useRef, useState, useTransition } from "react";
import { MANUAL_STATUSES, OPEN_STATUSES } from "@/lib/admin/constants";
import { inboxParams } from "@/lib/admin/search-params";
import type { SubmissionStatus } from "@/lib/forms/definitions";
import { cx } from "@/components/ui";
import { CategoryFilters } from "./work-categories";
import { STATUS_LABEL } from "./labels";

const activeStatuses: SubmissionStatus[] = [...OPEN_STATUSES];

const chip = (on: boolean) =>
  cx(
    "shrink-0 rounded-full border px-3 py-1 text-[0.78rem] font-semibold transition-colors",
    on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:border-ink/40 hover:text-ink",
  );

const select =
  "rounded-full border border-line bg-white py-1 pr-7 pl-3 text-[0.78rem] font-semibold text-ink-2 hover:border-ink/40 focus:border-grape focus:outline-none";

/**
 * Search and filters. Every change goes into the URL (server re-renders the list), resets to page 1,
 * and keeps the open record. Search waits for a pause in typing.
 */
export function InboxFilters({ people, registrations }: { people: { id: string; name: string }[]; registrations: boolean }) {
  const [pending, startTransition] = useTransition();
  const [f, setF] = useQueryStates(inboxParams, { shallow: false, history: "replace", startTransition });
  const [q, setQ] = useState(f.q);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (q === f.q) return;
    const t = setTimeout(() => void setF({ q: q || null, page: null }), 300);
    return () => clearTimeout(t);
  }, [q, f.q, setF]);

  const toggleStatus = (s: SubmissionStatus) =>
    setF({ status: f.status.includes(s) ? f.status.filter((x) => x !== s) : [...f.status, s], page: null });

  const candidates = f.view === "candidate_registration" || f.view === "job_seeker";
  const waiting = f.categories.length > 0 || f.ready || f.sort === "waiting";
  const statuses: readonly SubmissionStatus[] = waiting ? activeStatuses : registrations ? ["awaiting_payment", ...MANUAL_STATUSES] : MANUAL_STATUSES;
  const activeSelection = f.status.filter((s) => activeStatuses.includes(s));
  function filterCandidates(categories: number[], ready: boolean) {
    const enabled = categories.length > 0 || ready;
    const sort = enabled && !waiting ? "waiting" : !enabled && f.sort === "waiting" ? null : f.sort;
    void setF({
      categories: categories.length ? categories : null, ready: ready || null, page: null, sort,
      status: enabled ? activeSelection : f.status,
    });
  }
  const active = waiting || f.status.length > 0 || f.assignee || f.cv || f.due || f.q || f.sort !== "newest";

  return (
    <div className="flex flex-col gap-3 border-b border-line bg-white px-4 py-3 md:px-6">
      <div className="flex items-center gap-3">
        <label className="relative flex-1">
          <span className="sr-only">Search</span>
          <svg aria-hidden="true" viewBox="0 0 20 20" className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-3" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="9" cy="9" r="6" />
            <path d="M14 14l4 4" strokeLinecap="round" />
          </svg>
          <input
            id="inbox-search"
            ref={searchRef}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, email, phone, ref, message…"
            className="w-full rounded-full border border-line bg-bone py-2 pr-4 pl-9 text-[0.88rem] placeholder:text-ink-3/70 focus:border-grape focus:bg-white focus:outline-none focus:ring-2 focus:ring-grape/15"
          />
        </label>
        <span aria-live="polite" className={cx("h-4 w-4 shrink-0 rounded-full border-2 border-ink/20 border-t-ink", pending ? "animate-spin" : "invisible")}>
          <span className="sr-only">{pending ? "Updating" : ""}</span>
        </span>
      </div>

      {candidates && (
        <CategoryFilters value={f.categories} ready={f.ready}
          onChange={(numbers) => filterCandidates(numbers, f.ready)}
          onReady={(ready) => filterCandidates(f.categories, ready)}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        {statuses.map((s) => (
          <button key={s} type="button" aria-pressed={f.status.includes(s)} onClick={() => toggleStatus(s)} className={chip(f.status.includes(s))}>
            {STATUS_LABEL[s]}
          </button>
        ))}
        <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
        <label>
          <span className="sr-only">Assigned to</span>
          <select value={f.assignee ?? ""} onChange={(e) => setF({ assignee: e.target.value || null, page: null })} className={select}>
            <option value="">Anyone</option>
            <option value="me">Assigned to me</option>
            <option value="unassigned">Unassigned</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" aria-pressed={f.due} onClick={() => setF({ due: !f.due || null, page: null })} className={chip(f.due)}>
          Follow-up due
        </button>
        <button type="button" aria-pressed={f.cv} onClick={() => setF({ cv: !f.cv || null, page: null })} className={chip(f.cv)}>
          Has CV
        </button>
        <label className="ml-auto">
          <span className="sr-only">Sort</span>
          <select value={f.sort} className={select} onChange={(e) => {
            const sort = e.target.value as typeof f.sort;
            void setF({ sort, page: null, status: sort === "waiting" ? activeSelection : f.status });
          }}>
            <option value="newest">Newest first</option>
            {candidates && <option value="waiting">Longest waiting first</option>}
            <option value="oldest">Oldest first</option>
            <option value="follow_up">Follow-up date</option>
          </select>
        </label>
        {active && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              void setF({ status: null, assignee: null, cv: null, due: null, q: null, sort: null, page: null, from: null, to: null, location: null, sector: null, categories: null, ready: null });
            }}
            className="text-[0.78rem] font-semibold text-grape underline underline-offset-2"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
