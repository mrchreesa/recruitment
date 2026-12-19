import { formatInTimeZone } from "date-fns-tz";
import type { Metadata } from "next";
import Link from "next/link";
import { ago } from "@/components/admin/format";
import { listPlacements } from "@/server/admin/views";
import { requireUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const metadata: Metadata = { title: "Placements" };

type Props = { searchParams: Promise<{ month?: string; employer?: string }> };

const day = (iso: string | null) => (iso ? formatInTimeZone(new Date(`${iso}T12:00:00Z`), "Europe/London", "d MMM yyyy") : "—");

/** Every placement, filterable by start month and employer, exportable to CSV. */
export default async function PlacementsPage({ searchParams }: Props) {
  await requireUser();
  const { month: rawMonth, employer: rawEmployer } = await searchParams;
  const month = rawMonth && /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : null;
  const employer = rawEmployer?.trim().slice(0, 100) || null;
  const now = new Date();
  const rows = await listPlacements(await getDb(), { month, employer });

  const query = new URLSearchParams();
  if (month) query.set("month", month);
  if (employer) query.set("employer", employer);
  const field = "rounded-full border border-line bg-white px-3 py-1.5 text-[0.84rem] focus:border-grape focus:outline-none focus:ring-2 focus:ring-grape/15";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 md:px-8 md:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">Placements</h1>
          <p className="text-[0.88rem] text-ink-3">
            {rows.length} placement{rows.length === 1 ? "" : "s"}
            {month && <> starting in {formatInTimeZone(new Date(`${month}-15T12:00:00Z`), "Europe/London", "MMMM yyyy")}</>}
            {employer && <> with “{employer}”</>}. Add one from a job seeker&rsquo;s record.
          </p>
        </div>
        <a href={`/admin/placements/export${query.size ? `?${query}` : ""}`} className="rounded-full border border-line bg-white px-3 py-1.5 text-[0.8rem] font-semibold text-ink-2 hover:border-ink hover:text-ink">
          Export to CSV
        </a>
      </header>

      <form className="flex flex-wrap items-end gap-2" role="search">
        <label className="flex flex-col gap-1 text-[0.7rem] font-bold tracking-[0.1em] text-ink-3 uppercase">
          Start month
          <input type="month" name="month" defaultValue={month ?? ""} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-[0.7rem] font-bold tracking-[0.1em] text-ink-3 uppercase">
          Employer
          <input type="search" name="employer" defaultValue={employer ?? ""} placeholder="Any employer" className={field} />
        </label>
        <button type="submit" className="rounded-full border-2 border-ink bg-zest px-4 py-1.5 text-[0.82rem] font-bold">
          Filter
        </button>
        {(month || employer) && (
          <Link prefetch={false} href="/admin/placements" className="px-2 py-1.5 text-[0.8rem] font-semibold text-grape underline underline-offset-2">
            Clear
          </Link>
        )}
      </form>

      {rows.length === 0 ? (
        <div className="rounded-3xl border border-line bg-white px-6 py-16 text-center">
          <p className="font-display text-xl font-extrabold">{month || employer ? "No placements match." : "No placements yet."}</p>
          <p className="mt-1 text-[0.88rem] text-ink-3">Open a job seeker and use “Add placement” once they start work.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl border border-line bg-white">
          <table className="w-full min-w-[720px] text-left text-[0.86rem]">
            <thead className="border-b border-line text-[0.7rem] font-bold tracking-[0.1em] text-ink-3 uppercase">
              <tr>
                <th className="px-4 py-3">Person</th>
                <th className="px-4 py-3">Employer</th>
                <th className="px-4 py-3">Sector</th>
                <th className="px-4 py-3">Starts</th>
                <th className="px-4 py-3">Ends</th>
                <th className="px-4 py-3">Pattern</th>
                <th className="px-4 py-3">Recorded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((p) => (
                <tr key={p.id} className="hover:bg-cream/50">
                  <td className="px-4 py-3">
                    <Link prefetch={false} href={`/admin/submissions?id=${p.submissionId}`} className="font-bold underline-offset-2 hover:underline">
                      {p.candidateName}
                    </Link>
                    <span className="block text-[0.72rem] text-ink-3">{p.candidateRef}</span>
                  </td>
                  <td className="px-4 py-3">
                    {p.employerSubmissionId ? (
                      <Link prefetch={false} href={`/admin/submissions?id=${p.employerSubmissionId}`} className="font-semibold underline-offset-2 hover:underline">
                        {p.employerName}
                      </Link>
                    ) : (
                      <span className="font-semibold">{p.employerName}</span>
                    )}
                    {p.employerRef && <span className="block text-[0.72rem] text-ink-3">{p.employerRef}</span>}
                  </td>
                  <td className="px-4 py-3 text-ink-2">{p.sector ?? "—"}</td>
                  <td className="px-4 py-3 font-semibold whitespace-nowrap tabular-nums">{day(p.startDate)}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-2 tabular-nums">{day(p.endDate)}</td>
                  <td className="px-4 py-3 text-ink-2">{p.rotation ?? "—"}</td>
                  <td className="px-4 py-3 text-[0.78rem] text-ink-3">
                    {p.createdByName ?? "Former team member"}
                    <span className="block">{ago(p.createdAt, now)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
