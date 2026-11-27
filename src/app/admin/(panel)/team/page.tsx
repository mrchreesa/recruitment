import type { Metadata } from "next";
import { TeamManager } from "@/components/admin/team-manager";
import { listTeam } from "@/server/admin/queries";
import { requireAdmin } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const me = await requireAdmin();
  const team = await listTeam(await getDb());

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 md:px-8 md:py-8">
      <h1 className="font-display text-2xl font-extrabold tracking-tight">Team</h1>
      <p className="mt-1 mb-6 text-[0.88rem] text-ink-3">Who can sign in to the admin panel.</p>
      <TeamManager
        meId={me.id}
        people={team.map((p) => ({ ...p, disabledAt: p.disabledAt ? p.disabledAt.toISOString() : null }))}
      />
    </div>
  );
}
