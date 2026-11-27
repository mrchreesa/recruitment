import type { Metadata } from "next";
import { exact, fileSize } from "@/components/admin/format";
import { BackupNow } from "@/components/admin/backup-now";
import { BACKUP_PREFIX, BACKUPS_KEPT, listBackups } from "@/server/backup/backup";
import { requireAdmin } from "@/server/auth/session";
import { blobConfigured } from "@/server/files/blob";

export const metadata: Metadata = { title: "Backups" };

/** Admins: the weekly data backups, with a download for each and a button to take one now. */
export default async function BackupsPage() {
  await requireAdmin();
  const configured = blobConfigured();
  const backups = configured ? await listBackups().catch(() => null) : [];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 md:px-8 md:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Backups</h1>
          <p className="mt-1 max-w-xl text-[0.88rem] text-ink-3">
            A full copy of submissions, notes, placements and history is saved every Sunday at 2am, and the last {BACKUPS_KEPT} are kept. CVs stay in file
            storage and aren&rsquo;t copied. Restoring uses <code className="text-[0.8rem]">scripts/restore-backup.mjs</code>, which leaves out anyone who
            has been erased.
          </p>
        </div>
        {configured && <BackupNow />}
      </header>

      {!configured ? (
        <p className="rounded-2xl border border-butter bg-butter-soft px-4 py-3 text-[0.86rem]">
          Backups need the private Blob store. Connect it in Vercel (it sets <code>BLOB_READ_WRITE_TOKEN</code>) and they&rsquo;ll start on the next Sunday.
        </p>
      ) : backups === null ? (
        <p className="rounded-2xl border border-coral/40 bg-coral-soft px-4 py-3 text-[0.86rem]">Couldn&rsquo;t reach file storage just now. Try again in a minute.</p>
      ) : backups.length === 0 ? (
        <p className="rounded-2xl border border-line bg-white px-4 py-10 text-center text-[0.88rem] text-ink-3">No backups yet — the first runs this Sunday, or take one now.</p>
      ) : (
        <ul className="divide-y divide-line rounded-3xl border border-line bg-white">
          {backups.map((b, i) => (
            <li key={b.pathname} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <span className="min-w-0 flex-1">
                <span className="block text-[0.9rem] font-bold">
                  {exact(b.uploadedAt)}
                  {i === 0 && <span className="ml-2 rounded-full bg-zest-soft px-2 py-0.5 text-[0.68rem] font-bold">Latest</span>}
                </span>
                <span className="text-[0.74rem] text-ink-3">
                  {b.pathname.slice(BACKUP_PREFIX.length)} · {fileSize(b.size)}
                </span>
              </span>
              <a
                href={`/admin/backups/download?path=${encodeURIComponent(b.pathname)}`}
                className="rounded-full border border-line bg-white px-3 py-1 text-[0.76rem] font-semibold text-ink-2 hover:border-ink hover:text-ink"
              >
                Download
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
