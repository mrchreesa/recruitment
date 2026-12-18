"use client";

import { uploadPresigned } from "@vercel/blob/client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveDocumentAction, saveRecordNoteAction } from "@/app/admin/actions";
import { DOCUMENT_ACCEPT, documentProblem } from "@/lib/admin/documents";
import { noteSections, type NoteSection } from "@/lib/admin/record-notes";

const action = "inline-flex items-center justify-center gap-1.5 rounded-full border border-line bg-white px-3 py-2 text-[0.8rem] font-bold hover:border-ink focus-visible:outline-grape disabled:opacity-50";

export function SectionNote({ id, section, value }: { id: string; section: NoteSection; value: string }) {
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState(value);
  const { title, hint } = noteSections[section];
  const dirty = draft.trim() !== value;
  return (
    <div className="flex flex-col gap-2">
      <textarea
        aria-label={title}
        placeholder={hint}
        className="w-full resize-y rounded-xl border border-line bg-white px-3 py-2.5 text-sm leading-relaxed placeholder:text-ink-3 focus:border-grape focus:outline-none focus:ring-2 focus:ring-grape/15"
        rows={section === "expectations" ? 5 : 3}
        value={draft}
        maxLength={5000}
        disabled={pending}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-ink-3">{section === "support" ? "Private to admins only" : "Internal notes"}</span>
        <div className="flex shrink-0 items-center gap-2">
          {dirty && <button type="button" disabled={pending} className="text-xs font-semibold" onClick={() => setDraft(value)}>Cancel</button>}
          <button
            type="button"
            disabled={pending || !dirty}
            aria-label={`Save ${title.toLowerCase()}`}
            className="rounded-full bg-ink px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40"
            onClick={() => start(async () => {
              const result = await saveRecordNoteAction(id, section, draft, value);
              if (!result.ok) return void toast.error(result.error);
              setDraft(draft.trim());
              toast.success("Notes saved");
            })}
          >{pending ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </div>
  );
}

export function AddDocument({ id, isCv }: { id: string; isCv: boolean }) {
  const [busy, setBusy] = useState(false);
  const label = isCv ? "Add CV" : "Add document";
  async function save(file: File) {
    const problem = documentProblem(file.name, file.size);
    if (problem) return void toast.error(problem);
    setBusy(true);
    try {
      const extension = file.name.split(".").pop()!.toLowerCase();
      const path = `cv/admin/${id}/${isCv ? "cv" : "document"}/${crypto.randomUUID()}.${extension}`;
      const blob = await uploadPresigned(path, file, {
        access: "private", handleUploadUrl: "/api/uploads/cv", contentType: file.type || undefined,
      });
      const result = await saveDocumentAction(id, blob.pathname, file.name);
      if (!result.ok) return void toast.error(result.error);
      toast.success(isCv ? "CV saved" : "Document saved");
    } catch {
      toast.error("Could not save that file. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <label className={action + " relative cursor-pointer focus-within:ring-2 focus-within:ring-grape"}>
      <input
        className="sr-only"
        type="file"
        accept={DOCUMENT_ACCEPT}
        disabled={busy}
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void save(file);
        }}
      />
      <span aria-hidden="true">+</span>{busy ? "Saving…" : label}
    </label>
  );
}

export function OriginalFile({ id, name, description, type }: { id: string; name: string; description: string; type: string | null }) {
  const [open, setOpen] = useState(false);
  const href = "/admin/files/" + id;
  const canPreview = ["application/pdf", "image/jpeg", "image/png", "text/plain"].includes(type ?? "");
  return (
    <li className="min-w-0 rounded-2xl border border-line bg-cream/40 p-3">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-grape-soft text-grape">
          <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
            <path d="M5 3h9l5 5v13H5zM14 3v6h5M8 13h8M8 17h5" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold [overflow-wrap:anywhere]">{name}</p>
          <p className="mt-0.5 text-xs text-ink-3">{description}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canPreview && <button type="button" className={action} aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide preview" : "Preview"}
        </button>}
        <a href={href + "?download=1"} download={name} className="rounded-full bg-ink px-4 py-2 text-[0.8rem] font-bold text-white hover:bg-grape">Download original</a>
      </div>
      {open && <iframe title={`Preview of ${name}`} src={href + "#view=FitH"} className="mt-3 h-[65vh] w-full rounded-xl border border-line bg-white" />}
    </li>
  );
}
