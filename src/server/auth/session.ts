import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/server/db/client";
import type { UserRole } from "@/lib/admin/constants";
import { users } from "@/server/db/schema";
import { getAuth } from "./auth";

export type CurrentUser = { id: string; name: string; email: string; role: UserRole };

/**
 * The signed-in team member for this request, or null. Re-reads the user row every time so a
 * removed or demoted team member loses access immediately, not when their session expires.
 * Memoised per request with React `cache`.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Read the request first: it marks every admin page as per-request, so nothing here
  // (or the database behind it) is touched at build time.
  const requestHeaders = await headers();
  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return null;

  const db = await getDb();
  const [user] = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, disabledAt: users.disabledAt })
    .from(users)
    .where(eq(users.id, session.user.id));
  if (!user || user.disabledAt) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
});

/** For pages and Server Actions: the current team member, or off to the sign-in page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  return user;
}

/** Admin-only pages and actions; staff are sent back to the inbox. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/admin/submissions");
  return user;
}
