"use client";

import Link from "next/link";
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { addMatchAction, removeMatchAction, searchForMatchAction, setMatchStageAction } from "@/app/admin/actions";
import { MATCH_STAGES, type MatchStage } from "@/lib/admin/constants";
import { CHECK_LABEL } from "@/lib/admin/readiness";
import { cx } from "@/components/ui";
import { CategoryFilters } from "./work-categories";
import { categoryNames } from "@/lib/work-categories";
import { MATCH_STAGE_LABEL, MATCH_STAGE_STYLE } from "./labels";

type Result = Awaited<ReturnType<typeof searchForMatchAction>>[number];

/**
 * Type-to-search picker: on an employer it finds candidates to put forward; on a candidate it
 * finds employers to put them forward to.
 */
export function MatchPicker({ recordId, side }: { recordId: string; side: "employer" | "candidate" }) {
  const kind = side === "employer" ? "candidates" : "employers";
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [categories, setCategories] = useState<number[]>([]);
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState(0);
  const [results, setResults] = useState<{ key: string; rows: Result[]; failed?: boolean }>();
  const [pending, start] = useTransition();
  const listId = useId();
  const term = q.trim();
  const canSearch = open && (term.length >= 2 || categories.length > 0 || ready);
  const key = JSON.stringify([kind, term, categories, ready, page]);
  const current = canSearch && results?.key === key ? results : undefined;

  useEffect(() => {
    if (!canSearch) return;
    let live = true;
    const t = setTimeout(async () => {
      try {
        const rows = await searchForMatchAction(kind, term, categories, ready, page);
        if (live) setResults({ key, rows });
      } catch {
        if (live) setResults({ key, rows: [], failed: true });
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [canSearch, key, term, kind, categories, ready, page]);

  function close() {
    setOpen(false);
    setQ("");
    setCategories([]);
    setReady(false);
    setPage(0);
    setResults(undefined);
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-line bg-white px-3 py-1 text-[0.78rem] font-semibold text-ink-2 hover:border-ink hover:text-ink">
        {side === "employer" ? "+ Put a candidate forward" : "+ Put forward to an employer"}
      </button>
    );
  }

  const add = (other: Result) =>
    start(async () => {
      const [employerId, candidateId] = side === "employer" ? [recordId, other.id] : [other.id, recordId];
      const result = await addMatchAction(employerId, candidateId);
      if (!result.ok) return void toast.error(result.error);
      toast.success(side === "employer" ? `${other.name} added to the shortlist` : `Put forward to ${other.company ?? other.name}`);
      close();
    });

  const shown = current?.rows.slice(0, 8) ?? [];

  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-line bg-bone p-3">
      {side === "employer" && (
        <CategoryFilters value={categories} ready={ready}
          onChange={(numbers) => { setCategories(numbers); setPage(0); }}
          onReady={(checked) => { setReady(checked); setPage(0); }}
        />
      )}
      <label className="flex flex-col gap-1 text-[0.68rem] font-bold tracking-[0.1em] text-ink-3 uppercase">
        {side === "employer" ? "Find a candidate" : "Find an employer"}
        <input
          autoFocus
          type="search"
          role="combobox"
          aria-expanded={shown.length > 0}
          aria-controls={listId}
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(0); }}
          onKeyDown={(e) => e.key === "Escape" && close()}
          placeholder={side === "employer" ? "Name, ref, phone…" : "Company, ref, contact…"}
          className="rounded-xl border border-line bg-white px-3 py-2 text-[0.88rem] font-normal tracking-normal text-ink normal-case focus:border-grape focus:outline-none focus:ring-2 focus:ring-grape/15"
        />
      </label>
      <ul id={listId} role="listbox" className="flex flex-col gap-1">
        {shown.map((r) => (
          <li key={r.id} role="option" aria-selected={false}>
            {side === "employer" && (
              <div className="mt-1 px-2 text-xs text-ink-2">
                {categoryNames(r.categories).join(" / ")} {r.waiting && <strong>{r.waiting}</strong>}
              </div>
            )}
            {side === "employer" && !r.ready ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white/70 px-3 py-2 text-left text-[0.82rem] text-ink-3">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-bold text-ink-2">{r.name}</span>{" "}
                  <span>{[r.ref, `Missing: ${r.missing.map((k) => CHECK_LABEL[k]).join(", ")}`].join(" · ")}</span>
                </span>
                <Link prefetch={false} href={`/admin/submissions?id=${r.id}`} scroll={false} className="shrink-0 font-semibold text-grape underline underline-offset-2">
                  Check
                </Link>
              </div>
            ) : (
              <button
                type="button"
                disabled={pending}
                onClick={() => add(r)}
                className="flex w-full items-center gap-2 rounded-xl bg-white px-3 py-2 text-left text-[0.84rem] hover:bg-grape-soft/60 disabled:opacity-60"
              >
                <span className="font-bold">{side === "employer" ? r.name : (r.company ?? r.name)}</span>
                <span className="truncate text-ink-3">{[r.ref, r.location, side === "candidate" && r.sector].filter(Boolean).join(" · ")}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-[0.74rem] text-ink-3" aria-live="polite">
        {!canSearch ? (side === "employer" ? "Choose a category or type at least 2 letters." : "Type at least 2 letters.")
          : !current ? "Searching…" : current.failed ? "Search failed. Try again." : !shown.length ? "No matches." : side === "employer" ? "Longest waiting first" : ""}
        {page > 0 && <button type="button" className="ml-2 font-bold text-grape" onClick={() => setPage(page - 1)}>Previous</button>}
        {current && current.rows.length > 8 && <button type="button" className="ml-2 font-bold text-grape" onClick={() => setPage(page + 1)}>Next</button>}
        <button type="button" onClick={close} className="ml-2 font-semibold text-grape underline underline-offset-2">
          Cancel
        </button>
      </p>
    </div>
  );
}

export function MatchStageSelect({ matchId, stage }: { matchId: string; stage: MatchStage }) {
  const [pending, start] = useTransition();
  return (
    <label>
      <span className="sr-only">Stage</span>
      <select
        value={stage}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as MatchStage;
          start(async () => {
            const result = await setMatchStageAction(matchId, next);
            if (result.ok) toast.success(`Moved to ${MATCH_STAGE_LABEL[next].toLowerCase()}`);
            else toast.error(result.error);
          });
        }}
        className={cx("rounded-full border py-0.5 pr-6 pl-2.5 text-[0.74rem] font-bold disabled:opacity-60", MATCH_STAGE_STYLE[stage])}
      >
        {MATCH_STAGES.map((s) => (
          <option key={s} value={s}>
            {MATCH_STAGE_LABEL[s]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function RemoveMatch({ matchId, label }: { matchId: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`Remove ${label}`}
      onClick={() =>
        start(async () => {
          const result = await removeMatchAction(matchId);
          if (result.ok) toast.success("Removed");
          else toast.error(result.error);
        })
      }
      className="rounded-full p-1 text-ink-3 hover:bg-cream hover:text-coral"
    >
      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M5 5l10 10M15 5L5 15" />
      </svg>
    </button>
  );
}

/** Shown on a Hired match from the candidate's side: a nudge to record the placement. */
export function HiredNudge({ candidateId }: { candidateId: string }) {
  return (
    <Link prefetch={false} href={`/admin/submissions?id=${candidateId}`} scroll={false} className="text-[0.72rem] font-semibold text-grape underline underline-offset-2">
      Add the placement
    </Link>
  );
}
