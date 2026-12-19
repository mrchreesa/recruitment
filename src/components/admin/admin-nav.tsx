"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import type { SubmissionType } from "@/lib/forms/definitions";
import { cx } from "@/components/ui";
import { initials } from "./format";
import { NAV_TYPES } from "./labels";

type Counts = { newByType: Record<SubmissionType, number>; totalNew: number; myDue: number };

const heading = "mt-4 mb-1 hidden px-3 text-[0.68rem] font-bold tracking-[0.12em] text-ink-3 uppercase md:block";

function NavLink({ href, active, label, count, tone = "zest" }: { href: string; active: boolean; label: string; count?: number; tone?: "zest" | "coral" }) {
  return (
    <Link
      prefetch={false}
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex shrink-0 items-center justify-between gap-3 rounded-xl px-3 py-2 text-[0.88rem] font-semibold transition-colors",
        active ? "bg-ink text-white" : "text-ink-2 hover:bg-cream hover:text-ink",
      )}
    >
      <span className="truncate">{label}</span>
      {count ? (
        <span
          className={cx(
            "min-w-6 rounded-full px-1.5 text-center text-[0.72rem] font-bold tabular-nums",
            tone === "coral" ? "bg-coral text-white" : active ? "bg-zest text-ink" : "bg-zest-soft text-ink",
          )}
        >
          {count}
        </span>
      ) : null}
    </Link>
  );
}

/** Query strings compared as sets of filters, ignoring order, the open record and the page. */
function filterKey(query: string): string {
  const p = new URLSearchParams(query);
  const isDefault = (k: string, v: string) =>
    !v.trim() || k === "id" || k === "page" || (k === "view" && v === "all") || (k === "sort" && v === "newest") || ((k === "due" || k === "cv" || k === "ready") && v === "false");
  return [...p.entries()]
    .filter(([k, v]) => !isDefault(k, v))
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("&");
}

/** Sidebar on desktop, a scrolling strip on phones. Highlights the current view from the URL. */
export function AdminNav({
  counts,
  isAdmin,
  savedViews,
}: {
  counts: Counts;
  isAdmin: boolean;
  savedViews: { id: string; name: string; query: string }[];
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const currentKey = filterKey(params.toString());
  const onSavedView = savedViews.some((v) => filterKey(v.query) === currentKey);
  const onInbox = pathname.startsWith("/admin/submissions");
  const view = params.get("view") ?? "all";
  const mine = params.get("assignee") === "me" && params.get("due") === "true";

  return (
    <nav aria-label="Admin" className="flex gap-1 overflow-x-auto md:min-h-0 md:flex-col md:overflow-y-auto">
      <NavLink href="/admin/today" active={pathname.startsWith("/admin/today")} label="Today" />
      <NavLink href="/admin/submissions" active={onInbox && view === "all" && !mine && !onSavedView} label="All submissions" count={counts.totalNew} />
      <NavLink
        href="/admin/submissions?assignee=me&due=true&sort=follow_up"
        active={onInbox && mine}
        label="My follow-ups"
        count={counts.myDue}
        tone="coral"
      />
      <p className={heading}>By form</p>
      {NAV_TYPES.map(({ type, label }) => (
        <NavLink
          key={type}
          href={`/admin/submissions?view=${type}`}
          active={onInbox && view === type && !onSavedView}
          label={label}
          count={counts.newByType[type]}
        />
      ))}
      {savedViews.length > 0 && (
        <>
          <p className={heading}>My views</p>
          {savedViews.map((v) => (
            <NavLink key={v.id} href={`/admin/submissions?${v.query}`} active={onInbox && filterKey(v.query) === currentKey} label={`★ ${v.name}`} />
          ))}
        </>
      )}
      <p className={heading}>Work</p>
      <NavLink href="/admin/placements" active={pathname.startsWith("/admin/placements")} label="Placements" />
      <NavLink href="/admin/calendar" active={pathname.startsWith("/admin/calendar")} label="Calendar" />
      {isAdmin && (
        <>
          <p className={heading}>Settings</p>
          <NavLink href="/admin/team" active={pathname.startsWith("/admin/team")} label="Team" />
          <NavLink href="/admin/backups" active={pathname.startsWith("/admin/backups")} label="Backups" />
        </>
      )}
    </nav>
  );
}

export function UserMenu({ name, email }: { name: string; email: string }) {
  const signOut = async () => {
    await authClient.signOut();
    // A single document navigation also discards the previous session’s router cache.
    window.location.replace("/admin/login");
  };
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-grape-soft text-[0.78rem] font-bold text-grape-mid" aria-hidden="true">
        {initials(name)}
      </span>
      <span className="hidden min-w-0 flex-1 md:block">
        <span className="block truncate text-[0.84rem] font-bold">{name}</span>
        <span className="block truncate text-[0.74rem] text-ink-3">{email}</span>
      </span>
      <button
        type="button"
        onClick={signOut}
        className="rounded-full border border-line px-3 py-1.5 text-[0.76rem] font-semibold text-ink-2 hover:border-ink hover:text-ink"
      >
        Sign out
      </button>
    </div>
  );
}
