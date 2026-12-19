import "server-only";
import { cache } from "react";
import { and, asc, count, eq } from "drizzle-orm";
import { loadInboxParams, serializeInbox } from "@/lib/admin/search-params";
import type { Db } from "@/server/db/client";
import { savedViews } from "@/server/db/schema";
import { AdminError, type Actor } from "./mutations";

export const MAX_SAVED_VIEWS = 20;

/** Whether a normalised query is worth saving: plain form views ("view=…" alone) are already in the sidebar. */
export function isSaveableQuery(query: string): boolean {
  return query.split("&").some((part) => part && !part.startsWith("view="));
}

/** The inbox query string that identifies a view: filters only, no open record or page. "" = the default inbox. */
export function normaliseInboxQuery(query: string): string {
  const filters = loadInboxParams(new URLSearchParams(query.replace(/^\?/, "")));
  const q = filters.q.trim();
  return serializeInbox("", { ...filters, q: q || null, id: null, page: null }).replace(/^\?/, "");
}

// The sidebar and inbox share this read only within a single server render.
export const listSavedViews = cache(async (db: Db, userId: string) => {
  return db
    .select({ id: savedViews.id, name: savedViews.name, query: savedViews.query })
    .from(savedViews)
    .where(eq(savedViews.userId, userId))
    .orderBy(asc(savedViews.createdAt));
});

/** Saves the current filters under a name. Saving the same filters again just renames that view. */
export async function saveView(db: Db, actor: Pick<Actor, "id">, name: string, rawQuery: string, now: Date = new Date()): Promise<string> {
  const label = name.trim().replace(/\s+/g, " ");
  if (!label) throw new AdminError("Give the view a name.");
  if (label.length > 40) throw new AdminError("Keep the name under 40 characters.");
  const query = normaliseInboxQuery(rawQuery);
  if (!isSaveableQuery(query)) throw new AdminError("Pick some filters first — the plain lists are already in the sidebar.");

  return db.transaction(async (tx) => {
    const [same] = await tx
      .select({ id: savedViews.id })
      .from(savedViews)
      .where(and(eq(savedViews.userId, actor.id), eq(savedViews.query, query)));
    if (same) {
      await tx.update(savedViews).set({ name: label }).where(eq(savedViews.id, same.id));
      return same.id;
    }
    const [{ n }] = await tx.select({ n: count() }).from(savedViews).where(eq(savedViews.userId, actor.id));
    if (n >= MAX_SAVED_VIEWS) throw new AdminError(`You can keep up to ${MAX_SAVED_VIEWS} saved views — remove one first.`);
    const [row] = await tx.insert(savedViews).values({ userId: actor.id, name: label, query, createdAt: now }).returning({ id: savedViews.id });
    return row.id;
  });
}

export async function deleteView(db: Db, actor: Pick<Actor, "id">, id: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AdminError("That view no longer exists.");
  const deleted = await db
    .delete(savedViews)
    .where(and(eq(savedViews.id, id), eq(savedViews.userId, actor.id)))
    .returning({ id: savedViews.id });
  if (!deleted.length) throw new AdminError("That view no longer exists.");
}
