import Link from "next/link";
import { serializeInbox, type InboxFilters } from "@/lib/admin/search-params";
import { candidateCategories, categoryNames, waitingTime } from "@/lib/work-categories";
import { OPEN_STATUSES } from "@/lib/admin/constants";
import { isCandidateType } from "@/lib/admin/record-notes";
import { candidateReadiness } from "@/lib/admin/readiness";
import type { InboxRow } from "@/server/admin/queries";
import { cx } from "@/components/ui";
import { RowCheck } from "./bulk";
import { ago, exact, initials, when } from "./format";
import { STATUS_LABEL, STATUS_STYLE, TYPE_SHORT } from "./labels";

export function StatusPill({ status }: { status: InboxRow["status"] }) {
  return (
    <span className={cx("inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[0.7rem] font-bold whitespace-nowrap", STATUS_STYLE[status])}>
      {STATUS_LABEL[status]}
    </span>
  );
}

/** The one or two facts that matter most for this kind of submission. */
function keyFacts(row: InboxRow): string[] {
  switch (row.type) {
    case "job_seeker":
    case "candidate_registration": {
      const facts = [row.location, row.availability].filter(Boolean) as string[];
      return facts.length ? facts : [row.email];
    }
    case "employer_brief":
      return [row.company, row.sector, row.staffCount && `${row.staffCount} staff`, row.urgency].filter(Boolean) as string[];
    case "booking":
      return [row.scheduledFor ? when(row.scheduledFor) : "No time picked", row.meetingType, row.topic].filter(Boolean) as string[];
    case "contact":
      return [row.reason, row.message].filter(Boolean) as string[];
    default:
      return [row.company, row.email].filter(Boolean) as string[];
  }
}

const DAY = 86_400_000;

export function InboxList({ rows, filters, now }: { rows: InboxRow[]; filters: InboxFilters; now: Date }) {
  if (rows.length === 0) {
    const filtered = filters.categories.length || filters.ready || filters.sort === "waiting" || filters.q || filters.status.length || filters.assignee || filters.cv || filters.due;
    return (
      <div className="grid flex-1 place-items-center px-6 py-20 text-center">
        <div>
          <p className="font-display text-xl font-extrabold">{filtered ? "Nothing matches those filters." : "All clear — nothing here yet."}</p>
          <p className="mt-2 text-[0.88rem] text-ink-3">
            {filtered ? "Try fewer filters, or a different search." : "New submissions from the website will appear here."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <ul role="list" className="divide-y divide-line" data-inbox-list>
      {rows.map((row) => {
        const candidate = isCandidateType(row.type);
        const categories = candidate ? categoryNames(candidateCategories(row)) : [];
        const onList = candidate && OPEN_STATUSES.some((s) => s === row.status);
        const open = filters.id === row.id;
        const waiting = row.status === "new" && now.getTime() - row.createdAt.getTime() > DAY;
        const overdue = row.followUpAt && row.followUpAt.getTime() < now.getTime() && !["closed", "archived", "placed"].includes(row.status);
        return (
          <li key={row.id} className={cx("flex", open ? "bg-grape-soft/70" : "hover:bg-cream/60")}>
            <RowCheck id={row.id} name={row.name} />
            <Link
              prefetch={false}
              href={serializeInbox("/admin/submissions", { ...filters, id: row.id })}
              scroll={false}
              data-row-id={row.id}
              aria-current={open ? "true" : undefined}
              className="group flex min-w-0 flex-1 gap-3 py-3 pr-4 pl-3 md:pr-6"
            >
              <span
                className={cx(
                  "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                  row.status === "new" ? (waiting ? "bg-coral" : "bg-zest-deep") : "bg-transparent",
                )}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className={cx("truncate text-[0.92rem]", row.status === "new" ? "font-extrabold" : "font-semibold")}>{row.name}</span>
                  <span className="shrink-0 text-[0.72rem] text-ink-3">{TYPE_SHORT[row.type]}</span>
                  <time dateTime={row.createdAt.toISOString()} title={exact(row.createdAt)} className={cx("ml-auto shrink-0 text-[0.74rem] tabular-nums", waiting ? "font-bold text-coral" : "text-ink-3")}>
                    {ago(row.createdAt, now)}
                  </time>
                </span>
                <span className="mt-0.5 block truncate text-[0.8rem] text-ink-2">{keyFacts(row).join(" · ") || row.email}</span>
                {candidate && (
                  <span className="mt-1.5 flex flex-wrap items-center gap-1 text-[0.7rem] font-semibold">
                    {categories.length ? categories.map((name) => (
                      <span key={name} className="rounded-md bg-grape-soft px-1.5 py-0.5 text-grape-mid">{name}</span>
                    )) : <span className="text-ink-3">No category yet</span>}
                    {onList && <span title={exact(row.paidAt ?? row.createdAt)} className="text-ink-2">{waitingTime(row.paidAt ?? row.createdAt, now)}</span>}
                  </span>
                )}
                <span className="mt-1.5 flex flex-wrap items-center gap-2">
                  <StatusPill status={row.status} />
                  {row.hasCv && <span className="rounded-full border border-line px-2 py-0.5 text-[0.68rem] font-semibold text-ink-3">CV</span>}
                  {(row.type === "candidate_registration" || row.type === "job_seeker") &&
                    row.status !== "awaiting_payment" &&
                    (() => {
                      const r = candidateReadiness(row);
                      return (
                        <span
                          className={cx(
                            "rounded-full border px-2 py-0.5 text-[0.68rem] font-semibold whitespace-nowrap",
                            r.ready
                              ? "border-zest-deep bg-zest-soft text-ink"
                              : "border-line bg-cream text-ink-3",
                          )}
                        >
                          {r.ready ? "Cleared" : `${r.completed}/3 checks`}
                        </span>
                      );
                    })()}
                  {row.followUpAt && (
                    <span className={cx("text-[0.72rem]", overdue ? "font-bold text-coral" : "text-ink-3")} title={exact(row.followUpAt)}>
                      Follow up {when(row.followUpAt)}
                    </span>
                  )}
                  <span className="ml-auto text-[0.7rem] text-ink-3">{row.ref}</span>
                  {row.assigneeName ? (
                    <span title={`Assigned to ${row.assigneeName}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-grape-soft text-[0.62rem] font-bold text-grape-mid">
                      {initials(row.assigneeName)}
                    </span>
                  ) : (
                    <span title="Unassigned" className="h-6 w-6 shrink-0 rounded-full border border-dashed border-ink/20" />
                  )}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function Pagination({ filters, total, pageSize }: { filters: InboxFilters; total: number; pageSize: number }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(filters.page, pages);
  if (pages <= 1) return null;
  const link = (p: number) => serializeInbox("/admin/submissions", { ...filters, page: p === 1 ? null : p });
  const btn = "rounded-full border border-line px-3 py-1 text-[0.78rem] font-semibold hover:border-ink";
  return (
    <nav aria-label="Pages" className="flex items-center justify-between border-t border-line px-4 py-3 text-[0.8rem] text-ink-3 md:px-6">
      <span>
        Page {page} of {pages} · {total} total
      </span>
      <span className="flex gap-2">
        {page > 1 && (
          <Link prefetch={false} href={link(page - 1)} className={btn}>
            Previous
          </Link>
        )}
        {page < pages && (
          <Link prefetch={false} href={link(page + 1)} className={btn}>
            Next
          </Link>
        )}
      </span>
    </nav>
  );
}
