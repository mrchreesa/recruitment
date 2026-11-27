"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteViewAction, saveViewAction } from "@/app/admin/actions";

/**
 * Beside the inbox title: save the current filters as a named view (it appears in the sidebar),
 * or, when they already are one, show its name with a way to remove it.
 */
export function SavedViewControl({ query, saved }: { query: string; saved: { id: string; name: string } | null }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();

  if (!query) return null;

  if (saved) {
    return (
      <span className="flex items-center gap-2 text-[0.76rem] text-ink-3">
        <span className="rounded-full bg-grape-soft px-2 py-0.5 font-bold text-grape-mid">★ {saved.name}</span>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await deleteViewAction(saved.id);
              if (r.ok) toast.success("View removed");
              else toast.error(r.error);
            })
          }
          className="font-semibold underline underline-offset-2 hover:text-coral"
        >
          Remove
        </button>
      </span>
    );
  }

  if (!naming) {
    return (
      <button type="button" onClick={() => setNaming(true)} className="text-[0.78rem] font-semibold text-grape underline underline-offset-2">
        Save this view
      </button>
    );
  }

  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveViewAction(name, query);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Saved — it's in your sidebar");
          setNaming(false);
          setName("");
        });
      }}
    >
      <label className="sr-only" htmlFor="view-name">
        View name
      </label>
      <input
        id="view-name"
        autoFocus
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setNaming(false)}
        placeholder="Name this view"
        className="w-36 rounded-full border border-line bg-white px-3 py-1 text-[0.78rem] focus:border-grape focus:outline-none"
      />
      <button type="submit" disabled={pending || !name.trim()} className="rounded-full border-2 border-ink bg-zest px-3 py-0.5 text-[0.76rem] font-bold disabled:opacity-50">
        Save
      </button>
    </form>
  );
}
