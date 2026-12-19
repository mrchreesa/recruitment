import Link from "next/link";
import type { ReactNode } from "react";
import { FIELD_LABELS, TYPE_LABEL } from "@/lib/forms/definitions";
import type { SubmissionDetail } from "@/server/admin/queries";
import type { PlacementRow } from "@/server/admin/views";
import type { MatchRow } from "@/server/admin/matching";
import { cx } from "@/components/ui";
import { ago, exact, fileSize, when } from "./format";
import { CategoryEditor } from "./work-categories";
import { candidateCategories } from "@/lib/work-categories";
import { StatusPill } from "./inbox-list";
import { CLOSE_REASON_LABEL, MATCH_STAGE_LABEL, STATUS_LABEL } from "./labels";
import { HiredNudge, MatchPicker, MatchStageSelect, RemoveMatch } from "./matching-controls";
import type { CandidateCheck, CloseReason, MatchStage } from "@/lib/admin/constants";
import { CHECK_LABEL, candidateReadiness } from "@/lib/admin/readiness";
import { AddDocument, OriginalFile, SectionNote } from "./record-sections";
import { noteSections } from "@/lib/admin/record-notes";
import { EditableNote, NoteComposer, RecordControls } from "./record-controls";
import { CandidateChecklist, EraseDialog, PlacementForm, RemovePlacement } from "./workflow-controls";
import type { SubmissionStatus } from "@/lib/forms/definitions";

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-t border-line px-5 py-5 md:px-7">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-[0.7rem] font-bold tracking-[0.12em] text-ink-3 uppercase">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function answerText(value: unknown, field: string): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "—";
  if (field === "day" && typeof value === "string") return when(new Date(`${value}T12:00:00Z`)).split(",")[0];
  return value == null || value === "" ? "—" : String(value);
}

type Event = SubmissionDetail["events"][number];

function describe(event: Event, people: Map<string, string>, records: Map<string, string>): string {
  const who = event.actorName ?? "Someone";
  const d = event.data as Record<string, unknown>;
  switch (event.kind) {
    case "created":
      return "Submitted on the website";
    case "status_changed": {
      if (d.from === "awaiting_payment" && d.to === "new") return d.via === "stripe" ? "Payment confirmed by Stripe" : `${who} marked it as paid`;
      const reason = d.reason ? ` (${CLOSE_REASON_LABEL[d.reason as CloseReason]})` : "";
      return `${who} changed the status from ${STATUS_LABEL[d.from as SubmissionStatus]} to ${STATUS_LABEL[d.to as SubmissionStatus]}${reason}`;
    }
    case "assigned":
      return d.to ? `${who} assigned it to ${people.get(d.to as string) ?? "a former team member"}` : `${who} unassigned it`;
    case "follow_up_set":
      return d.at ? `${who} set a follow-up for ${when(new Date(d.at as string))}` : `${who} cleared the follow-up`;
    case "note_edited":
      return `${who} edited a note`;
    case "section_updated":
      return `${who} updated ${noteSections[d.section as keyof typeof noteSections].title.toLowerCase()}`;
    case "document_added":
      return `${who} added a ${d.isCv ? "CV" : "document"}`;
    case "cv_viewed":
      return `${who} ${d.download ? "requested a download of" : "opened"} the ${d.isCv === false ? "document" : "CV"}`;
    case "placement_added":
      return `${who} added a placement starting ${when(new Date(`${d.startDate as string}T12:00:00Z`)).split(",")[0]}`;
    case "placement_removed":
      return `${who} removed a placement`;
    case "match_added":
      return d.candidateId
        ? `${who} put ${records.get(d.candidateId as string) ?? "a candidate"} forward`
        : `${who} put them forward to ${records.get(d.employerId as string) ?? "an employer"}`;
    case "match_stage_changed": {
      const other = records.get((d.candidateId ?? d.employerId) as string);
      const stage = MATCH_STAGE_LABEL[d.to as MatchStage].toLowerCase();
      return d.candidateId
        ? `${who} moved ${other ?? "a candidate"} to ${stage}`
        : `${who} moved them to ${stage} with ${other ?? "an employer"}`;
    }
    case "match_removed":
      return d.candidateId
        ? `${who} took ${records.get(d.candidateId as string) ?? "a candidate"} off the shortlist`
        : `${who} took them off ${records.get(d.employerId as string) ?? "an employer"}'s shortlist`;
    case "categories_updated":
      return `${who} updated work categories`;
    case "check_updated": {
      const label = CHECK_LABEL[d.check as CandidateCheck] ?? String(d.check ?? "check");
      return `${who} ${d.checked ? "ticked" : "unticked"} "${label}"`;
    }
    default:
      return `${who}: ${event.kind.replace(/_/g, " ")}`;
  }
}

const PLACEABLE = new Set(["job_seeker", "candidate_registration"]);
const EMPLOYERS = new Set(["employer_brief", "employer_registration"]);

function day(iso: string): string {
  return when(new Date(`${iso}T12:00:00Z`)).split(",")[0];
}

export function DetailPanel({
  detail,
  people,
  me,
  closeHref,
  now,
  placements,
  employers,
  matches,
}: {
  detail: SubmissionDetail;
  people: { id: string; name: string }[];
  me: { id: string; role: "admin" | "staff" };
  closeHref: string;
  now: Date;
  placements: PlacementRow[];
  employers: { id: string; ref: string; company: string | null; name: string }[];
  matches: MatchRow[];
}) {
  const meId = me.id;
  const records = new Map<string, string>();
  for (const m of matches) {
    records.set(m.candidateId, m.candidateName);
    records.set(m.employerId, m.employerName ?? m.employerContact);
  }
  const { submission: s, files, notes, events, related, sectionNotes } = detail;
  const isCandidate = PLACEABLE.has(s.type);
  const readiness = isCandidate ? candidateReadiness(s) : null;
  const peopleById = new Map(people.map((p) => [p.id, p.name]));
  const notesById = new Map(notes.map((n) => [n.id, n]));
  // Postgres jsonb doesn't keep key order, so lay answers out in the form's question order,
  // using the question text saved with the submission, then any fields the form no longer has.
  const formOrder = Object.keys(FIELD_LABELS[s.type]);
  const savedFields = Object.keys(s.labels);
  const orderedFields = [...formOrder.filter((f) => f in s.labels), ...savedFields.filter((f) => !formOrder.includes(f))];
  const answers = orderedFields.map((field) => ({ field, label: s.labels[field], value: (s.payload as Record<string, unknown>)[field] }));

  return (
    <article key={s.id} aria-labelledby="detail-name" className="flex min-h-full flex-col bg-white">
      <header className="sticky top-0 z-10 border-b border-line bg-white/95 px-5 pt-4 pb-4 backdrop-blur md:px-7">
        <div className="flex items-start gap-3">
          <Link prefetch={false} href={closeHref} scroll={false} className="-ml-1 rounded-full p-1.5 text-ink-3 hover:bg-cream hover:text-ink" aria-label="Close">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </Link>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="detail-name" className="font-display text-2xl leading-tight font-extrabold tracking-tight">
                {s.name}
              </h2>
              <StatusPill status={s.status} />
              {s.status === "closed" && s.closeReason && <span className="text-[0.76rem] text-ink-3">{CLOSE_REASON_LABEL[s.closeReason]}</span>}
            </div>
            <p className="mt-1 text-[0.8rem] text-ink-3">
              {TYPE_LABEL[s.type]} · {s.ref} ·{" "}
              <time dateTime={s.createdAt.toISOString()} title={exact(s.createdAt)}>
                {ago(s.createdAt, now)}
              </time>
              {s.sourcePath && <> · from {s.sourcePath}</>}
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {s.phone && (
            <a href={`tel:${s.phoneNormalised ?? s.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-zest px-4 py-2 text-[0.86rem] font-bold">
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                <path d="M4 3h3l1.5 4-2 1.2a10 10 0 005.3 5.3l1.2-2 4 1.5v3a2 2 0 01-2 2A15 15 0 012 5a2 2 0 012-2z" />
              </svg>
              Call {s.phone}
            </a>
          )}
          <a href={`mailto:${s.email}?subject=${encodeURIComponent(`Your enquiry (${s.ref})`)}`} className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-white px-4 py-2 text-[0.86rem] font-bold">
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M3 5h14v10H3zM3 5l7 6 7-6" />
            </svg>
            <span className="max-w-56 truncate">{s.email}</span>
          </a>
        </div>
      </header>

      <div className="px-5 py-5 md:px-7">
        <RecordControls
          id={s.id}
          status={s.status}
          closeReason={s.closeReason}
          assigneeId={s.assigneeId}
          followUpAt={s.followUpAt ? s.followUpAt.toISOString() : null}
          people={people}
          meId={meId}
        />
      </div>

      {isCandidate && (
        <Section title="Work they would trial">
          <CategoryEditor key={s.id + ":" + candidateCategories(s).join()} id={s.id} saved={candidateCategories(s)} />
        </Section>
      )}

      {isCandidate && readiness && (
        <Section
          title="Before putting forward"
          aside={
            <span
              className={cx(
                "rounded-full border px-2.5 py-0.5 text-[0.7rem] font-bold",
                readiness.ready
                  ? "border-zest-deep bg-zest text-ink"
                  : "border-coral/40 bg-coral-soft text-ink",
              )}
            >
              {readiness.ready ? "All 3 checks complete" : `${readiness.completed} of 3 complete`}
            </span>
          }
        >
          <CandidateChecklist
            submissionId={s.id}
            type={s.type}
            status={s.status}
            hasCvFile={files.some((file) => file.isCv)}
            cvReceivedAt={s.cvReceivedAt ? s.cvReceivedAt.toISOString() : null}
            paidAt={s.paidAt ? s.paidAt.toISOString() : null}
            rightToWorkAt={s.rightToWorkAt ? s.rightToWorkAt.toISOString() : null}
          />
        </Section>
      )}

      {(isCandidate || EMPLOYERS.has(s.type)) && (
        <Section title={isCandidate ? "CV & documents" : "Documents"} aside={
          <div className="flex flex-wrap justify-end gap-1.5">
            {isCandidate && <AddDocument id={s.id} isCv />}
            <AddDocument id={s.id} isCv={false} />
          </div>
        }>
          {isCandidate && !files.some((file) => file.isCv) && (
            <p className="mb-2 text-sm text-ink-3">
              {s.payload.noCv ? "No CV on file. They asked for help building one." : "No CV on file yet."}
            </p>
          )}
          {files.length > 0 && (
            <ul className="mb-3 grid gap-2">
              {[...files].sort((a, b) => Number(b.isCv) - Number(a.isCv) || b.createdAt.getTime() - a.createdAt.getTime()).map((f) => (
                <OriginalFile
                  key={f.id} id={f.id} name={f.originalName} type={f.contentType}
                  description={[f.isCv ? "CV" : "Document", fileSize(f.sizeBytes), exact(f.createdAt)].filter(Boolean).join(" · ")}
                />
              ))}
            </ul>
          )}
          <p className="text-xs leading-relaxed text-ink-3">Private originals · PDF, Word, RTF, TXT, JPG or PNG · Up to 10 MB each</p>
        </Section>
      )}

      {isCandidate && (
        <Section title={noteSections.rightToWork.title}>
          <SectionNote id={s.id} section="rightToWork" value={sectionNotes.rightToWork} />
        </Section>
      )}
      {isCandidate && sectionNotes.support !== null && (
        <Section title={noteSections.support.title}>
          <SectionNote id={s.id} section="support" value={sectionNotes.support} />
        </Section>
      )}
      {EMPLOYERS.has(s.type) && (
        <Section title={noteSections.expectations.title}>
          <SectionNote id={s.id} section="expectations" value={sectionNotes.expectations} />
        </Section>
      )}

      {s.type === "booking" && (
        <Section title="Booking">
          <p className="text-[1.05rem] font-bold">{s.scheduledFor ? when(s.scheduledFor) : "No time picked — they asked us to suggest one"}</p>
          <p className="text-[0.86rem] text-ink-2">{s.meetingType ?? "Meeting type not chosen"}</p>
        </Section>
      )}

      <Section title="Their answers">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {answers.map(({ field, label, value }) => {
            const long = field === "message" || field === "experience";
            return (
              <div key={field} className={cx(long && "sm:col-span-2")}>
                <dt className="text-[0.76rem] text-ink-3">{label}</dt>
                <dd className={cx("text-[0.9rem]", long ? "leading-relaxed whitespace-pre-wrap" : "font-semibold")}>{answerText(value, field)}</dd>
              </div>
            );
          })}
        </dl>
        {s.consentAt && (
          <p className="mt-4 text-[0.74rem] text-ink-3" title={s.consentText ?? undefined}>
            Agreed to be contacted and to the privacy policy · {exact(s.consentAt)}
          </p>
        )}
      </Section>

      {(PLACEABLE.has(s.type) && s.status !== "awaiting_payment") || placements.length > 0 ? (
        <Section title={PLACEABLE.has(s.type) ? `Placements${placements.length ? ` (${placements.length})` : ""}` : `People placed here (${placements.length})`}>
          {placements.length > 0 && (
            <ul className="mb-4 flex flex-col gap-2">
              {placements.map((p) => {
                const asEmployer = p.submissionId !== s.id;
                return (
                  <li key={p.id} className="rounded-2xl border border-zest-deep/30 bg-zest-soft/50 px-4 py-3">
                    <p className="text-[0.9rem] font-bold">
                      {asEmployer ? (
                        <Link prefetch={false} href={`/admin/submissions?id=${p.submissionId}`} scroll={false} className="underline underline-offset-2">
                          {p.candidateName}
                        </Link>
                      ) : (
                        <>
                          With{" "}
                          {p.employerSubmissionId ? (
                            <Link prefetch={false} href={`/admin/submissions?id=${p.employerSubmissionId}`} scroll={false} className="underline underline-offset-2">
                              {p.employerName}
                            </Link>
                          ) : (
                            p.employerName
                          )}
                        </>
                      )}
                    </p>
                    <p className="text-[0.8rem] text-ink-2">
                      Starts {day(p.startDate)}
                      {p.endDate && <> · ends {day(p.endDate)}</>}
                      {p.rotation && <> · {p.rotation}</>}
                      {p.sector && <> · {p.sector}</>}
                    </p>
                    {p.note && <p className="mt-1 text-[0.84rem] whitespace-pre-wrap">{p.note}</p>}
                    <p className="mt-1 flex items-center gap-3 text-[0.72rem] text-ink-3">
                      Recorded by {p.createdByName ?? "a former team member"} · {ago(p.createdAt, now)}
                      {(p.createdBy === meId || me.role === "admin") && <RemovePlacement id={p.id} />}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {isCandidate && s.status !== "awaiting_payment" && (
            readiness?.ready ? (
              <PlacementForm
                submissionId={s.id}
                defaults={{
                  sector: s.sector,
                  rotation: Array.isArray((s.payload as Record<string, unknown>).rotation)
                    ? ((s.payload as Record<string, unknown>).rotation as string[]).join(", ")
                    : null,
                }}
                employers={employers}
              />
            ) : (
              <p className="text-[0.82rem] leading-relaxed text-ink-3">
                Tick all 3 checks above ({readiness?.missing.map((k) => CHECK_LABEL[k]).join(", ")}) before recording a placement.
              </p>
            )
          )}
        </Section>
      ) : null}

      {(EMPLOYERS.has(s.type) || isCandidate) && s.status !== "awaiting_payment" && (
        <Section title={EMPLOYERS.has(s.type) ? `Shortlist${matches.length ? ` (${matches.length})` : ""}` : `Put forward to${matches.length ? ` (${matches.length})` : ""}`}>
          {matches.length > 0 && (
            <ul className="mb-3 flex flex-col divide-y divide-line rounded-2xl border border-line">
              {matches.map((m) => {
                const employerSide = EMPLOYERS.has(s.type);
                const otherId = employerSide ? m.candidateId : m.employerId;
                const otherName = employerSide ? m.candidateName : (m.employerName ?? m.employerContact);
                const otherRef = employerSide ? m.candidateRef : m.employerRef;
                return (
                  <li key={m.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <Link prefetch={false} href={`/admin/submissions?id=${otherId}`} scroll={false} className="min-w-0 flex-1 truncate text-[0.86rem] font-bold underline-offset-2 hover:underline">
                      {otherName} <span className="font-normal text-ink-3">{otherRef}</span>
                    </Link>
                    {m.stage === "hired" && !placements.some((p) => p.submissionId === m.candidateId && p.employerSubmissionId === m.employerId) && (
                      <HiredNudge candidateId={m.candidateId} />
                    )}
                    <MatchStageSelect matchId={m.id} stage={m.stage} />
                    <RemoveMatch matchId={m.id} label={otherName} />
                  </li>
                );
              })}
            </ul>
          )}
          {EMPLOYERS.has(s.type) || readiness?.ready ? (
            <MatchPicker recordId={s.id} side={EMPLOYERS.has(s.type) ? "employer" : "candidate"} />
          ) : (
            <p className="text-[0.82rem] leading-relaxed text-ink-3">
              Tick all 3 checks above ({readiness?.missing.map((k) => CHECK_LABEL[k]).join(", ")}) before putting this candidate forward for a position.
            </p>
          )}
        </Section>
      )}

      {related.length > 0 && (
        <Section title={`Also from this person (${related.length})`}>
          <ul className="flex flex-col gap-1.5">
            {related.map((r) => (
              <li key={r.id}>
                <Link prefetch={false} href={`/admin/submissions?id=${r.id}`} scroll={false} className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-[0.86rem] hover:bg-cream">
                  <span className="font-semibold">{TYPE_LABEL[r.type]}</span>
                  <span className="text-ink-3">{r.ref}</span>
                  <span className="text-ink-3">{ago(r.createdAt, now)}</span>
                  <span className="ml-auto">
                    <StatusPill status={r.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Notes & history">
        <NoteComposer id={s.id} />
        <ol className="mt-5 flex flex-col">
          {events.map((event) => {
            const note = event.kind === "note_added" ? notesById.get((event.data as { noteId?: string }).noteId ?? "") : undefined;
            if (event.kind === "note_added" && !note) return null;
            return (
              <li key={event.id} className="relative border-l-2 border-line pb-4 pl-5 last:pb-0">
                <span className={cx("absolute top-1.5 -left-[5px] h-2 w-2 rounded-full", note ? "bg-grape" : "bg-ink-3/40")} aria-hidden="true" />
                {note ? (
                  <div className="rounded-2xl bg-grape-soft/60 px-4 py-3">
                    <p className="mb-1 text-[0.74rem] text-ink-3">
                      <strong className="text-ink-2">{note.authorName ?? "Former team member"}</strong> ·{" "}
                      <time title={exact(note.createdAt)}>{ago(note.createdAt, now)}</time>
                      {note.editedAt && " · edited"}
                    </p>
                    <EditableNote
                      noteId={note.id}
                      body={note.body}
                    />
                  </div>
                ) : (
                  <p className="text-[0.82rem] text-ink-2">
                    {describe(event, peopleById, records)}{" "}
                    <time className="text-ink-3" title={exact(event.createdAt)}>
                      · {ago(event.createdAt, now)}
                    </time>
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </Section>

      {me.role === "admin" && (
        <Section title="Data protection">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-sm text-[0.8rem] text-ink-3">If this person asks for their data to be deleted, erase them here. Admins only; it can&rsquo;t be undone.</p>
            <EraseDialog
              key={s.id}
              primary={{ id: s.id, ref: s.ref, type: s.type, name: s.name }}
              related={related.map((r) => ({ id: r.id, ref: r.ref, type: r.type }))}
              closeHref={closeHref}
            />
          </div>
        </Section>
      )}
    </article>
  );
}
