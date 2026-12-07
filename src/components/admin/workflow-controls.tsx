"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { addPlacementAction, eraseAction, removePlacementAction, setCandidateCheckAction } from "@/app/admin/actions";
import type { CandidateCheck } from "@/lib/admin/constants";
import { CHECK_LABEL } from "@/lib/admin/readiness";
import type { SubmissionStatus, SubmissionType } from "@/lib/forms/definitions";
import { cx } from "@/components/ui";
import { when } from "./format";
import { TYPE_SHORT } from "./labels";

const input =
  "w-full rounded-xl border border-line bg-white px-3 py-2 text-[0.86rem] text-ink hover:border-ink/40 focus:border-grape focus:outline-none focus:ring-2 focus:ring-grape/15";
const label = "flex min-w-0 flex-col gap-1 text-[0.68rem] font-bold tracking-[0.1em] text-ink-3 uppercase";
const primary = "rounded-full border-2 border-ink bg-zest px-4 py-1.5 text-[0.82rem] font-bold disabled:opacity-60";
const quiet = "rounded-full border border-line bg-white px-3 py-1 text-[0.76rem] font-semibold text-ink-2 hover:border-ink hover:text-ink disabled:opacity-60";

type Employer = { id: string; ref: string; company: string | null; name: string };

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Three-box compliance gate on a candidate record: CV received, £30 fee paid, UK right to work
 * verified. All three must be ticked before the candidate can be put forward or placed.
 */
export function CandidateChecklist({
  submissionId,
  type,
  status,
  hasCvFile,
  cvReceivedAt,
  paidAt,
  rightToWorkAt,
}: {
  submissionId: string;
  type: SubmissionType;
  status: SubmissionStatus;
  hasCvFile: boolean;
  cvReceivedAt: string | null;
  paidAt: string | null;
  rightToWorkAt: string | null;
}) {
  const [pending, start] = useTransition();

  const toggle = (check: CandidateCheck, checked: boolean) => {
    start(async () => {
      const result = await setCandidateCheckAction(submissionId, check, checked);
      if (!result.ok) return void toast.error(result.error);
      toast.success(checked ? `${CHECK_LABEL[check]} — ticked` : `${CHECK_LABEL[check]} — unticked`);
    });
  };

  const paidChecked = Boolean(paidAt) && status !== "awaiting_payment";
  const paidLocked = status === "awaiting_payment" || (type === "candidate_registration" && paidChecked);

  const items: {
    key: CandidateCheck;
    label: string;
    detail: string;
    checked: boolean;
    disabled: boolean;
  }[] = [
    {
      key: "cv",
      label: CHECK_LABEL.cv,
      detail: cvReceivedAt
        ? `${hasCvFile ? "Uploaded" : "Checked"} · ${when(new Date(cvReceivedAt))}`
        : hasCvFile
          ? "CV file attached — tick to confirm"
          : "No CV uploaded yet — tick once received or built",
      checked: Boolean(cvReceivedAt),
      disabled: pending,
    },
    {
      key: "paid",
      label: CHECK_LABEL.paid,
      detail:
        status === "awaiting_payment"
          ? "Awaiting payment — confirmed automatically by Stripe, or use Mark as paid above"
          : paidAt
            ? `Confirmed · ${when(new Date(paidAt))}`
            : "Tick once the £30 registration fee has been received",
      checked: paidChecked,
      disabled: pending || paidLocked,
    },
    {
      key: "right_to_work",
      label: CHECK_LABEL.right_to_work,
      detail: rightToWorkAt
        ? `Verified · ${when(new Date(rightToWorkAt))}`
        : "Check passport, share code, or valid certificate before putting them forward",
      checked: Boolean(rightToWorkAt),
      disabled: pending,
    },
  ];

  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item.key}>
          <label
            className={cx(
              "flex items-start gap-3 rounded-2xl border px-3.5 py-2.5 transition-colors",
              item.checked ? "border-zest-deep/40 bg-zest-soft/50" : "border-line bg-white",
              item.disabled ? "cursor-default" : "cursor-pointer hover:border-ink/40",
            )}
          >
            <input
              type="checkbox"
              checked={item.checked}
              disabled={item.disabled}
              onChange={(e) => toggle(item.key, e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-ink disabled:cursor-default"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-[0.86rem] font-bold text-ink">{item.label}</span>
              <span className="block text-[0.74rem] leading-snug text-ink-3">{item.detail}</span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
}

/** "Add placement": records who they're working for and from when, then marks them Placed. */
export function PlacementForm({
  submissionId,
  defaults,
  employers,
}: {
  submissionId: string;
  defaults: { sector: string | null; rotation: string | null };
  employers: Employer[];
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [employerName, setEmployerName] = useState("");
  const [employerId, setEmployerId] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const listId = useId();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={primary}>
        + Add placement
      </button>
    );
  }

  const companies = [...new Set(employers.map((e) => e.company).filter(Boolean) as string[])];

  return (
    <form
      ref={form}
      className="grid gap-3 rounded-2xl border border-line bg-bone p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const value = (k: string) => (fd.get(k) as string | null) || null;
        start(async () => {
          const result = await addPlacementAction(submissionId, {
            employerName,
            employerSubmissionId: employerId || null,
            sector: value("sector"),
            startDate: value("startDate") ?? "",
            endDate: value("endDate"),
            rotation: value("rotation"),
            note: value("note"),
          });
          if (!result.ok) return void toast.error(result.error);
          toast.success("Placement added — marked as Placed");
          setOpen(false);
          setEmployerName("");
          setEmployerId("");
        });
      }}
    >
      <label className={cx(label, "sm:col-span-2")}>
        Employer
        <input
          required
          list={listId}
          value={employerName}
          onChange={(e) => setEmployerName(e.target.value)}
          placeholder="Company name"
          className={cx(input, "font-semibold normal-case tracking-normal")}
          autoFocus
        />
        <datalist id={listId}>
          {companies.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      {employers.length > 0 && (
        <label className={cx(label, "sm:col-span-2")}>
          Link to their employer record (optional)
          <select
            value={employerId}
            onChange={(e) => {
              setEmployerId(e.target.value);
              const picked = employers.find((x) => x.id === e.target.value);
              if (picked && !employerName.trim()) setEmployerName(picked.company ?? picked.name);
            }}
            className={cx(input, "normal-case tracking-normal")}
          >
            <option value="">Not linked</option>
            {employers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.company ?? x.name} · {x.ref}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={label}>
        Start date
        <input required type="date" name="startDate" defaultValue={todayIso()} className={cx(input, "normal-case tracking-normal")} />
      </label>
      <label className={label}>
        End date (optional)
        <input type="date" name="endDate" className={cx(input, "normal-case tracking-normal")} />
      </label>
      <label className={label}>
        Sector
        <input name="sector" defaultValue={defaults.sector ?? ""} className={cx(input, "normal-case tracking-normal")} />
      </label>
      <label className={label}>
        Weekly pattern
        <input name="rotation" defaultValue={defaults.rotation ?? ""} placeholder="e.g. 3 hrs × 3 days" className={cx(input, "normal-case tracking-normal")} />
      </label>
      <label className={cx(label, "sm:col-span-2")}>
        Note (optional)
        <textarea name="note" rows={2} className={cx(input, "resize-y normal-case tracking-normal")} />
      </label>
      <div className="flex items-center gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={primary}>
          {pending ? "Saving…" : "Save placement"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="px-2 text-[0.8rem] text-ink-3 hover:text-ink">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function RemovePlacement({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!window.confirm("Remove this placement? Use this for mistakes — it's taken out of the placement counts.")) return;
        start(async () => {
          const result = await removePlacementAction(id);
          if (result.ok) toast.success("Placement removed");
          else toast.error(result.error);
        });
      }}
      className="text-[0.72rem] font-semibold text-ink-3 underline underline-offset-2 hover:text-coral"
    >
      Remove
    </button>
  );
}

type EraseCandidate = { id: string; ref: string; type: SubmissionType };

/**
 * Admin only. Lists this record and the others matched by email/phone, all ticked; the admin unticks
 * any that aren't the same person and types the name to confirm. Can't be undone.
 */
export function EraseDialog({ primary: main, related, closeHref }: { primary: EraseCandidate & { name: string }; related: EraseCandidate[]; closeHref: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<Set<string>>(() => new Set([main.id, ...related.map((r) => r.id)]));
  const [typed, setTyped] = useState("");
  const all = [main, ...related];
  const matches = typed.trim().replace(/\s+/g, " ").toLowerCase() === main.name.trim().replace(/\s+/g, " ").toLowerCase();

  return (
    <>
      <button type="button" onClick={() => dialog.current?.showModal()} className="rounded-full border border-coral/50 bg-white px-3 py-1 text-[0.76rem] font-semibold text-coral hover:bg-coral hover:text-white">
        Erase this person…
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="erase-title"
        className="m-auto w-[min(92vw,30rem)] rounded-3xl border border-line bg-white p-0 text-ink shadow-2xl backdrop:bg-ink/40"
      >
        <form
          method="dialog"
          className="flex flex-col gap-4 p-6"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const result = await eraseAction({ primaryId: main.id, ids: [...picked], confirmName: typed });
              if (!result.ok) return void toast.error(result.error);
              dialog.current?.close();
              toast.success(`Erased ${result.value} submission${result.value === 1 ? "" : "s"}`);
              router.replace(closeHref, { scroll: false });
            });
          }}
        >
          <h2 id="erase-title" className="font-display text-xl font-extrabold">
            Erase {main.name}?
          </h2>
          <p className="text-[0.86rem] leading-relaxed text-ink-2">
            This permanently deletes the ticked submissions with their answers, CVs, notes, placements and history. Use it when someone asks for their
            data to be deleted. <strong>It can&rsquo;t be undone.</strong> Only the references are kept, as a record that the erasure happened.
          </p>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-[0.72rem] font-bold tracking-[0.1em] text-ink-3 uppercase">Submissions to erase</legend>
            {all.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-[0.86rem]">
                <input
                  type="checkbox"
                  checked={picked.has(r.id)}
                  disabled={r.id === main.id}
                  onChange={(e) => {
                    const next = new Set(picked);
                    if (e.target.checked) next.add(r.id);
                    else next.delete(r.id);
                    setPicked(next);
                  }}
                  className="h-4 w-4 accent-coral"
                />
                <span className="font-semibold">{r.ref}</span>
                <span className="text-ink-3">{TYPE_SHORT[r.type]}</span>
                {r.id === main.id && <span className="text-[0.74rem] text-ink-3">(this one)</span>}
              </label>
            ))}
            {related.length > 0 && <p className="text-[0.74rem] text-ink-3">Untick any that belong to someone else with the same email or phone.</p>}
          </fieldset>
          <label className="flex flex-col gap-1 text-[0.8rem] font-semibold">
            <span>
              Type <span className="font-extrabold">{main.name}</span> to confirm
            </span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className={input} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => dialog.current?.close()} className={quiet}>
              Cancel
            </button>
            <button type="submit" disabled={!matches || pending} className="rounded-full border-2 border-coral bg-coral px-4 py-1.5 text-[0.82rem] font-bold text-white disabled:opacity-50">
              {pending ? "Erasing…" : `Erase ${picked.size}`}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
