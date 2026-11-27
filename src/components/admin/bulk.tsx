"use client";

import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { bulkAssignAction, bulkStatusAction } from "@/app/admin/actions";
import { CLOSE_REASONS, MANUAL_STATUSES, type CloseReason } from "@/lib/admin/constants";
import type { SubmissionStatus } from "@/lib/forms/definitions";
import { cx } from "@/components/ui";
import { CLOSE_REASON_LABEL, STATUS_LABEL } from "./labels";

type Selection = { selected: Set<string>; toggle: (id: string) => void; setAll: (on: boolean) => void; clear: () => void; pageIds: string[] };

const SelectionContext = createContext<Selection | null>(null);

function useSelection(): Selection {
  const ctx = useContext(SelectionContext);
  if (!ctx) throw new Error("Bulk controls must sit inside <SelectionProvider>");
  return ctx;
}

/** Holds which rows on this page are ticked. Clears whenever the page's rows change (new filter, new page). */
export function SelectionProvider({ pageIds, children }: { pageIds: string[]; children: ReactNode }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const key = pageIds.join(",");
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setSelected(new Set([...selected].filter((id) => pageIds.includes(id))));
  }
  const value: Selection = {
    selected,
    pageIds,
    toggle: (id) =>
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    setAll: (on) => setSelected(on ? new Set(pageIds) : new Set()),
    clear: () => setSelected(new Set()),
  };
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function RowCheck({ id, name }: { id: string; name: string }) {
  const { selected, toggle } = useSelection();
  return (
    <label className="flex shrink-0 cursor-pointer items-start py-3.5 pl-4 md:pl-5">
      <span className="sr-only">Select {name}</span>
      <input type="checkbox" checked={selected.has(id)} onChange={() => toggle(id)} className="h-4 w-4 cursor-pointer accent-grape" />
    </label>
  );
}

const select =
  "rounded-full border border-line bg-white py-1 pr-7 pl-3 text-[0.78rem] font-semibold text-ink-2 hover:border-ink/40 focus:border-grape focus:outline-none disabled:opacity-60";
const btn = "rounded-full border border-line bg-white px-3 py-1 text-[0.78rem] font-semibold text-ink-2 hover:border-ink hover:text-ink disabled:opacity-60";

/** Above the list: select-all and export; once rows are ticked, the bulk actions. */
export function BulkBar({ people, meId, view, exportHref, total }: { people: { id: string; name: string }[]; meId: string; view: string; exportHref: string; total: number }) {
  const { selected, setAll, clear, pageIds } = useSelection();
  const [pending, start] = useTransition();
  const all = useRef<HTMLInputElement>(null);
  const count = selected.size;
  const allOn = count > 0 && count === pageIds.length;

  useEffect(() => {
    if (all.current) all.current.indeterminate = count > 0 && !allOn;
  }, [count, allOn]);

  const report = (r: Awaited<ReturnType<typeof bulkStatusAction>>, verb: string) => {
    if (!r.ok) return void toast.error(r.error);
    const { updated = 0, skipped = 0 } = r.value ?? {};
    toast.success(`${verb} ${updated}${skipped ? ` · ${skipped} skipped (unpaid registrations can only be marked as paid)` : ""}`);
    clear();
  };

  return (
    <div className={cx("flex min-h-12 flex-wrap items-center gap-2 border-b border-line px-4 py-2 md:px-5", count > 0 ? "bg-grape-soft/60" : "bg-white")}>
      <label className="flex items-center gap-2 text-[0.78rem] font-semibold text-ink-2">
        <input ref={all} type="checkbox" checked={allOn} disabled={pageIds.length === 0} onChange={(e) => setAll(e.target.checked)} className="h-4 w-4 accent-grape" />
        {count > 0 ? `${count} selected` : <span className="sr-only">Select all on this page</span>}
      </label>

      {count > 0 ? (
        <>
          <label>
            <span className="sr-only">Set status</span>
            <select
              value=""
              disabled={pending}
              className={select}
              onChange={(e) => {
                const [status, reason] = e.target.value.split(":") as [SubmissionStatus, CloseReason | undefined];
                if (!status) return;
                start(async () => report(await bulkStatusAction([...selected], status, reason ?? null), "Updated"));
              }}
            >
              <option value="">Set status…</option>
              {MANUAL_STATUSES.filter((s) => s !== "closed").map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
              {CLOSE_REASONS.map((r) => (
                <option key={r} value={`closed:${r}`}>
                  Closed — {CLOSE_REASON_LABEL[r].toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="sr-only">Assign to</span>
            <select
              value=""
              disabled={pending}
              className={select}
              onChange={(e) => {
                const value = e.target.value;
                if (!value) return;
                start(async () => report(await bulkAssignAction([...selected], value === "none" ? null : value), "Reassigned"));
              }}
            >
              <option value="">Assign to…</option>
              <option value={meId}>Me</option>
              {people
                .filter((p) => p.id !== meId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              <option value="none">Unassign</option>
            </select>
          </label>
          <form method="post" action="/admin/submissions/export">
            {[...selected].map((id) => (
              <input key={id} type="hidden" name="ids" value={id} />
            ))}
            <input type="hidden" name="view" value={view} />
            <button type="submit" className={btn}>
              Export {count} to CSV
            </button>
          </form>
          <button type="button" onClick={clear} className="ml-auto text-[0.78rem] font-semibold text-grape underline underline-offset-2">
            Clear
          </button>
        </>
      ) : (
        <a href={exportHref} className={cx(btn, "ml-auto", total === 0 && "pointer-events-none opacity-50")} aria-disabled={total === 0}>
          Export {total > 5000 ? "first 5,000" : `all ${total}`} to CSV
        </a>
      )}
    </div>
  );
}

