"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import {
  addNoteAction,
  assignAction,
  editNoteAction,
  markPaidAction,
  setFollowUpAction,
  setStatusAction,
  type ActionResult,
} from "@/app/admin/actions";
import type { SubmissionStatus } from "@/lib/forms/definitions";
import { CLOSE_REASONS, MANUAL_STATUSES, type CloseReason } from "@/lib/admin/constants";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import { CLOSE_REASON_LABEL, STATUS_LABEL } from "./labels";

const MANUAL: readonly SubmissionStatus[] = MANUAL_STATUSES;

const control =
  "w-full rounded-xl border border-line bg-white px-3 py-2 text-[0.86rem] font-semibold text-ink hover:border-ink/40 focus:border-grape focus:outline-none focus:ring-2 focus:ring-grape/15 disabled:opacity-60";

function useAction() {
  const [pending, start] = useTransition();
  /** Runs a change; on success shows `success`, with an Undo button when `undo` is given. */
  const run = (fn: () => Promise<ActionResult>, success?: string, undo?: () => Promise<ActionResult>) =>
    start(async () => {
      const result = await fn();
      if (!result.ok) return void toast.error(result.error);
      if (!success) return;
      toast.success(success, undo ? { action: { label: "Undo", onClick: () => run(undo, "Undone") } } : undefined);
    });
  return [pending, run] as const;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[0.68rem] font-bold tracking-[0.1em] text-ink-3 uppercase">{label}</span>
      {children}
    </label>
  );
}

const UK = "Europe/London";

function tomorrowAt10(): string {
  const d = toZonedTime(new Date(), UK);
  d.setDate(d.getDate() + (d.getDay() === 6 ? 2 : 1));
  d.setHours(10, 0, 0, 0);
  return fromZonedTime(d, UK).toISOString();
}

function FollowUp({ id, at }: { id: string; at: string | null }) {
  const [pending, run] = useAction();
  const initial = at ? formatInTimeZone(at, UK, "yyyy-MM-dd'T'HH:mm") : "";
  const [time, setTime] = useState(initial);
  return (
    <form className="flex flex-wrap items-end gap-2 sm:col-span-2" onSubmit={(event) => {
      event.preventDefault();
      if (initial === time || pending) return;
      const date = time ? fromZonedTime(time, UK) : null;
      if (date && formatInTimeZone(date, UK, "yyyy-MM-dd'T'HH:mm") !== time) {
        return void toast.error("Choose a valid UK time.");
      }
      run(() => setFollowUpAction(id, date?.toISOString() ?? null), time ? "Follow-up saved" : "Follow-up cleared");
    }}>
      <Field label="Follow up (UK time)">
        <input id="record-follow-up" type="datetime-local" className={control} value={time}
          onChange={(e) => setTime(e.target.value)} disabled={pending} />
      </Field>
      <button type="submit" disabled={initial === time || pending}
        className="rounded-full bg-ink px-4 py-2 text-xs font-bold text-white disabled:opacity-40">
        {pending ? "Saving…" : "Save follow-up"}
      </button>
    </form>
  );
}

export function RecordControls({
  id,
  status,
  closeReason,
  assigneeId,
  followUpAt,
  people,
  meId,
}: {
  id: string;
  status: SubmissionStatus;
  closeReason: CloseReason | null;
  assigneeId: string | null;
  followUpAt: string | null;
  people: { id: string; name: string }[];
  meId: string;
}) {
  const [pending, run] = useAction();
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState<CloseReason>(closeReason ?? "not_suitable");

  if (status === "awaiting_payment") {
    return (
      <div className="flex flex-col gap-2 rounded-2xl border border-coral/40 bg-coral-soft px-4 py-3">
        <p className="text-[0.84rem] leading-relaxed">
          <strong>Awaiting payment.</strong> This person started registering but we haven&rsquo;t seen their payment yet. Check
          Stripe, then mark it as paid to move it into the inbox.
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => markPaidAction(id), "Marked as paid — the team alert is on its way")}
          className="self-start rounded-full border-2 border-ink bg-zest px-4 py-1.5 text-[0.82rem] font-bold disabled:opacity-60"
        >
          Mark as paid
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Status">
        <select id="record-status"
          value={closing ? "closed" : status}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.value as SubmissionStatus;
            if (next === "closed") return setClosing(true);
            setClosing(false);
            const undo = MANUAL.includes(status) ? () => setStatusAction(id, status, closeReason) : undefined;
            run(() => setStatusAction(id, next), `Marked as ${STATUS_LABEL[next].toLowerCase()}`, undo);
          }}
          className={control}
        >
          {!MANUAL.includes(status) && <option value={status}>{STATUS_LABEL[status]}</option>}
          {MANUAL.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Assigned to">
        <select
          value={assigneeId ?? ""}
          disabled={pending}
          onChange={(e) => run(() => assignAction(id, e.target.value || null), "Assignment updated", () => assignAction(id, assigneeId))}
          className={control}
        >
          <option value="">Unassigned</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id === meId ? `${p.name} (me)` : p.name}
            </option>
          ))}
        </select>
      </Field>

      <FollowUp key={followUpAt ?? "none"} id={id} at={followUpAt} />

      {closing && (
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
          <Field label="Why is it closed?">
            <select value={reason} onChange={(e) => setReason(e.target.value as CloseReason)} className={control}>
              {CLOSE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {CLOSE_REASON_LABEL[r]}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setClosing(false);
              run(() => setStatusAction(id, "closed", reason), "Closed", MANUAL.includes(status) ? () => setStatusAction(id, status, closeReason) : undefined);
            }}
            className="rounded-full border-2 border-ink bg-ink px-4 py-2 text-[0.82rem] font-bold text-white disabled:opacity-60"
          >
            Close it
          </button>
          <button type="button" onClick={() => setClosing(false)} className="px-2 py-2 text-[0.8rem] text-ink-3 hover:text-ink">
            Cancel
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 sm:col-span-2">
        {assigneeId !== meId && (
          <button type="button" disabled={pending} onClick={() => run(() => assignAction(id, meId), "Assigned to you", () => assignAction(id, assigneeId))} className={quick}>
            Assign to me
          </button>
        )}
        <button type="button" disabled={pending} onClick={() => run(() => setFollowUpAction(id, tomorrowAt10()), "Follow-up set for tomorrow 10am")} className={quick}>
          Follow up tomorrow 10am
        </button>
        {followUpAt && (
          <button type="button" disabled={pending} onClick={() => run(() => setFollowUpAction(id, null), "Follow-up cleared")} className={quick}>
            Clear follow-up
          </button>
        )}
        {status === "new" && (
          <button type="button" disabled={pending} onClick={() => run(() => setStatusAction(id, "tried_calling"), "Marked as tried calling", () => setStatusAction(id, "new"))} className={quick}>
            Tried calling — no answer
          </button>
        )}
      </div>
    </div>
  );
}

const quick =
  "rounded-full border border-line bg-white px-3 py-1 text-[0.76rem] font-semibold text-ink-2 hover:border-ink hover:text-ink disabled:opacity-60";

export function NoteComposer({ id }: { id: string }) {
  const [pending, run] = useAction();
  const [body, setBody] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const submit = () => {
    if (!body.trim()) return;
    run(async () => {
      const result = await addNoteAction(id, body);
      if (result.ok) setBody("");
      return result;
    }, "Note added");
  };
  return (
    <div className="rounded-2xl border border-line bg-white p-3 focus-within:border-grape focus-within:ring-2 focus-within:ring-grape/15">
      <label htmlFor={`note-${id}`} className="sr-only">
        Add a note
      </label>
      <textarea
        id={`note-${id}`}
        ref={ref}
        rows={2}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="Add a note — what happened on the call, what's next…"
        className="w-full resize-y bg-transparent text-[0.88rem] leading-relaxed placeholder:text-ink-3/70 focus:outline-none"
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-[0.72rem] text-ink-3">⌘/Ctrl + Enter to save</span>
        <button
          type="button"
          disabled={pending || !body.trim()}
          onClick={submit}
          className="rounded-full border-2 border-ink bg-zest px-4 py-1.5 text-[0.8rem] font-bold disabled:opacity-50"
        >
          {pending ? "Saving…" : "Add note"}
        </button>
      </div>
    </div>
  );
}

export function EditableNote({ noteId, body }: { noteId: string; body: string }) {
  const [pending, run] = useAction();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(body);
  if (!editing) {
    return (
      <div className="group/note">
        <p className="text-[0.88rem] leading-relaxed whitespace-pre-wrap">{body}</p>
        <button type="button" onClick={() => { setDraft(body); setEditing(true); }} className="mt-2 text-xs font-bold text-grape underline underline-offset-2">
          Edit note
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <textarea
        aria-label="Edit note"
        disabled={pending}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={3}
        className="w-full rounded-xl border border-line px-3 py-2 text-[0.88rem] focus:border-grape focus:outline-none"
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const result = await editNoteAction(noteId, draft);
              if (result.ok) setEditing(false);
              return result;
            }, "Note updated")
          }
          className="rounded-full border-2 border-ink bg-zest px-3 py-1 text-[0.76rem] font-bold disabled:opacity-60"
        >
          Save
        </button>
        <button type="button" onClick={() => setEditing(false)} className="px-2 text-[0.76rem] text-ink-3">
          Cancel
        </button>
      </div>
    </div>
  );
}
