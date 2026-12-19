import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AdminNav, UserMenu } from "@/components/admin/admin-nav";
import { LogoMark } from "@/components/logo";
import { inboxCounts } from "@/server/admin/queries";
import { listSavedViews } from "@/server/admin/saved-views";
import { requireUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

/** Signed-in chrome: sidebar (or top strip on phones) with live counts, and the user menu. */
export default async function PanelLayout({ children }: { children: ReactNode }) {
  const me = await requireUser();
  const db = await getDb();
  const [counts, savedViews] = await Promise.all([inboxCounts(db, me.id), listSavedViews(db, me.id)]);

  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col gap-4 border-b border-line bg-white px-3 py-3 md:sticky md:top-0 md:h-dvh md:w-64 md:border-r md:border-b-0 md:px-4 md:py-5">
        <div className="flex items-center justify-between gap-3 md:block">
          <Link prefetch={false} href="/admin/submissions" className="flex items-center gap-2.5 px-1">
            <span className="grid h-9 w-9 place-items-center rounded-lg border-2 border-ink bg-zest">
              <LogoMark className="h-7 w-7" />
            </span>
            <span className="leading-tight">
              <span className="block font-display text-[0.98rem] font-extrabold">The JobFather</span>
              <span className="block text-[0.72rem] text-ink-3">Team admin</span>
            </span>
          </Link>
          <div className="md:hidden">
            <UserMenu name={me.name} email={me.email} />
          </div>
        </div>
        <Suspense>
          <AdminNav counts={counts} isAdmin={me.role === "admin"} savedViews={savedViews} />
        </Suspense>
        <div className="mt-auto hidden border-t border-line pt-4 md:block">
          <UserMenu name={me.name} email={me.email} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
