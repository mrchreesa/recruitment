"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveCategoriesAction } from "@/app/admin/actions";
import { workCategories } from "@/lib/work-categories";
import { cx } from "@/components/ui";

type Choices = {
  value: number[];
  onChange: (numbers: number[]) => void;
};

function CategoryChoices({ value, onChange, edit = false }: Choices & { edit?: boolean }) {
  return (
    <div role="group" aria-label={edit ? "Work they would trial" : "Filter by category"} className={edit ? "grid gap-1.5 sm:grid-cols-2" : "flex flex-wrap gap-1.5"}>
      {workCategories.map(({ number, name, short }) => {
        const selected = value.includes(number);
        return (
          <button
            key={number}
            type="button"
            title={name}
            aria-label={`Category ${number} · ${name}`}
            aria-pressed={selected}
            onClick={() => onChange(selected ? value.filter((n) => n !== number) : [...value, number].sort((a, b) => a - b))}
            className={cx(
              "flex items-center gap-1.5 rounded-xl border py-1 pr-2.5 pl-1 text-left text-xs font-semibold hover:border-grape",
              selected ? "border-grape bg-grape text-white" : "border-line bg-white text-ink-2",
            )}
          >
            <span className={cx("grid size-6 shrink-0 place-items-center rounded-lg font-bold", selected ? "bg-white text-grape" : "bg-grape-soft text-grape-mid")}>{number}</span>
            {edit ? name : short}
          </button>
        );
      })}
    </div>
  );
}

export function CategoryFilters({ value, onChange, ready, onReady }: Choices & { ready: boolean; onReady: (ready: boolean) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
        <span>{value.length ? "Any selected category" : "All categories"}</span>
        {!!value.length && <button type="button" className="text-grape underline" onClick={() => onChange([])}>Show all</button>}
        <label className="ml-auto flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" className="size-4 accent-grape" checked={ready} onChange={(e) => onReady(e.target.checked)} />
          Ready for placement
        </label>
      </div>
      <CategoryChoices value={value} onChange={onChange} />
    </div>
  );
}

export function CategoryEditor({ id, saved }: { id: string; saved: number[] }) {
  const [draft, setDraft] = useState(saved);
  const [pending, start] = useTransition();
  const dirty = draft.join() !== saved.join();
  return (
    <fieldset disabled={pending}>
      <CategoryChoices value={draft} onChange={setDraft} edit />
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <span className="mr-auto text-ink-3">{draft.length ? "Select all that apply" : "No categories selected"}</span>
        {dirty && <button type="button" onClick={() => setDraft(saved)}>Cancel</button>}
        <button
          type="button"
          disabled={!dirty || pending}
          className="rounded-full bg-ink px-4 py-2 font-bold text-white disabled:opacity-40"
          onClick={() => start(async () => {
            const result = await saveCategoriesAction(id, draft, saved);
            if (result.ok) toast.success("Categories saved");
            else toast.error(result.error);
          })}
        >
          {pending ? "Saving…" : "Save categories"}
        </button>
      </div>
    </fieldset>
  );
}
