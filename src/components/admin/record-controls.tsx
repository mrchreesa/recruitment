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
import { cx } from "@/components/ui";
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

/** "2026-12-01T09:30" in the viewer's local time, for a datetime-local input. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function tomorrowAt10(): string {
  const d = new Date();
  d.setDate(d.getDate() + (d.getDay() === 6 ? 2 : 1)); // skip Sunday
  d.setHours(10, 0, 0, 0);
  return d.toISOString();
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
    <div className="grid gap-3 sm:grid-cols-3">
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

      <Field label="Follow up">
        <input
          id="record-follow-up"
          type="datetime-local"
          defaultValue={toLocalInput(followUpAt)}
          key={followUpAt ?? "none"}
          disabled={pending}
          onBlur={(e) => {
            const value = e.target.value ? new Date(e.target.value).toISOString() : null;
            if (value !== followUpAt) run(() => setFollowUpAction(id, value), value ? "Follow-up set" : "Follow-up cleared");
          }}
          className={control}
        />
      </Field>

      {closing && (
        <div className="flex flex-wrap items-end gap-2 sm:col-span-3">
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

      <div className="flex flex-wrap gap-2 sm:col-span-3">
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

export function EditableNote({ noteId, body, canEdit }: { noteId: string; body: string; canEdit: boolean }) {
  const [pending, run] = useAction();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(body);
  if (!editing) {
    return (
      <div className="group/note">
        <p className="text-[0.88rem] leading-relaxed whitespace-pre-wrap">{body}</p>
        {canEdit && (
          <button type="button" onClick={() => setEditing(true)} className="mt-1 text-[0.72rem] font-semibold text-grape opacity-70 hover:opacity-100">
            Edit
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <textarea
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

export function CvPreview({ fileId }: { fileId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} className={cx(quick, open && "border-ink text-ink")}>
        {open ? "Hide preview" : "Preview"}
      </button>
      {open && (
        <iframe
          title="CV preview"
          src={`/admin/files/${fileId}`}
          className="mt-3 h-[70vh] w-full basis-full rounded-xl border border-line bg-white"
        />
      )}
    </>
  );
}
