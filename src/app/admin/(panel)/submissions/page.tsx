import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BulkBar, SelectionProvider } from "@/components/admin/bulk";
import { DetailPanel } from "@/components/admin/detail-panel";
import { InboxFilters } from "@/components/admin/inbox-filters";
import { InboxKeys } from "@/components/admin/inbox-keys";
import { InboxList, Pagination } from "@/components/admin/inbox-list";
import { NAV_TYPES } from "@/components/admin/labels";
import { cx } from "@/components/ui";
import { loadInboxParams, serializeInbox } from "@/lib/admin/search-params";
import { getSubmissionDetail, listAssignees, listSubmissions } from "@/server/admin/queries";
import { employerOptions, placementsFor } from "@/server/admin/views";
import { matchesFor } from "@/server/admin/matching";
import { isSaveableQuery, listSavedViews, normaliseInboxQuery } from "@/server/admin/saved-views";
import { SavedViewControl } from "@/components/admin/saved-view-control";
import { requireUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const metadata: Metadata = { title: "Submissions" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** List and detail side by side on wide screens; one at a time on phones. All state is in the URL. */
export default async function SubmissionsPage({ searchParams }: Props) {
  const me = await requireUser();
  const filters = loadInboxParams(await searchParams);
  const db = await getDb();
  const now = new Date();

  const [list, people, detail, savedViews] = await Promise.all([
    listSubmissions(db, filters, me.id, now),
    listAssignees(db),
    filters.id ? getSubmissionDetail(db, filters.id, me) : Promise.resolve(null),
    listSavedViews(db, me.id),
  ]);
  const viewQuery = normaliseInboxQuery(serializeInbox("", filters));
  const savedView = savedViews.find((v) => v.query === viewQuery) ?? null;
  const placeable = detail && (detail.submission.type === "job_seeker" || detail.submission.type === "candidate_registration");
  const [placements, employers, matches] = detail
    ? await Promise.all([placementsFor(db, detail.submission.id), placeable ? employerOptions(db) : Promise.resolve([]), matchesFor(db, detail.submission.id)])
    : [[], [], []];

  const closeHref = serializeInbox("/admin/submissions", { ...filters, id: null });
  const hrefs = list.rows.map((r) => serializeInbox("/admin/submissions", { ...filters, id: r.id }));
  const openIndex = list.rows.findIndex((r) => r.id === filters.id);
  const title = filters.view === "all" ? "All submissions" : (NAV_TYPES.find((n) => n.type === filters.view)?.label ?? "Submissions");
  const registrations = filters.view === "candidate_registration" || filters.view === "employer_registration";

  return (
    <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(380px,1fr)_minmax(460px,600px)]">
      <section aria-label={title} className={cx("flex min-w-0 flex-col border-line lg:border-r", filters.id && "hidden lg:flex")}>
        <div className="flex items-baseline justify-between gap-3 px-4 pt-5 pb-3 md:px-6">
          <h1 className="font-display text-2xl font-extrabold tracking-tight">{title}</h1>
          <span className="flex items-center gap-3 text-[0.8rem] text-ink-3">
            <SavedViewControl query={isSaveableQuery(viewQuery) ? viewQuery : ""} saved={savedView} />
            <span className="shrink-0">{list.total} shown</span>
          </span>
        </div>
        <Suspense>
          <InboxFilters people={people} registrations={registrations} />
        </Suspense>
        <SelectionProvider pageIds={list.rows.map((r) => r.id)}>
          <BulkBar
            people={people}
            meId={me.id}
            view={filters.view}
            total={list.total}
            exportHref={serializeInbox("/admin/submissions/export", { ...filters, id: null, page: null })}
          />
          <div className="flex-1 overflow-y-auto">
            <InboxList rows={list.rows} filters={filters} now={now} />
          </div>
        </SelectionProvider>
        <Pagination filters={filters} total={list.total} pageSize={list.pageSize} />
        <p className="hidden border-t border-line px-6 py-2 text-[0.72rem] text-ink-3 lg:block">
          Shortcuts: <kbd className="font-bold">j</kbd>/<kbd className="font-bold">k</kbd> next/previous · <kbd className="font-bold">/</kbd> search ·{" "}
          <kbd className="font-bold">Esc</kbd> close · on a record: <kbd className="font-bold">a</kbd> assign to me · <kbd className="font-bold">s</kbd> status ·{" "}
          <kbd className="font-bold">f</kbd> follow-up · <kbd className="font-bold">n</kbd> note
        </p>
      </section>

      <section aria-label="Selected submission" className={cx("min-w-0 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto", !filters.id && "hidden lg:block")}>
        {detail ? (
          <DetailPanel detail={detail} people={people} me={me} closeHref={closeHref} now={now} placements={placements} employers={employers} matches={matches} />
        ) : filters.id ? (
          <div className="grid h-full place-items-center p-10 text-center">
            <div>
              <p className="font-display text-xl font-extrabold">That submission doesn&rsquo;t exist any more.</p>
              <Link prefetch={false} href={closeHref} className="mt-3 inline-block text-[0.86rem] font-semibold text-grape underline">
                Back to the list
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid h-full place-items-center p-10 text-center text-ink-3">
            <div>
              <p className="font-display text-lg font-extrabold text-ink-2">Pick someone from the list</p>
              <p className="mt-1 text-[0.86rem]">Their answers, CV, notes and history open here.</p>
            </div>
          </div>
        )}
      </section>

      <InboxKeys hrefs={hrefs} openIndex={openIndex} closeHref={closeHref} openId={detail ? detail.submission.id : null} meId={me.id} />
    </div>
  );
}
