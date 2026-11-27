import { del, list } from "@vercel/blob";
import { inArray } from "drizzle-orm";
import { findOrphans } from "@/lib/forms/cv";
import { getDb } from "@/server/db/client";
import { files } from "@/server/db/schema";
import { blobConfigured } from "@/server/files/blob";

/**
 * Daily (see vercel.json): deletes CVs that were uploaded but never attached to a submission —
 * someone picked a file, then abandoned the form. Never touches CVs that belong to a submission.
 */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!blobConfigured()) return Response.json({ deleted: 0, skipped: "blob not configured" });

  const db = await getDb();
  let cursor: string | undefined;
  let deleted = 0;

  do {
    const page = await list({ prefix: "cv/", cursor, limit: 1000 });
    const pathnames = page.blobs.map((b) => b.pathname);
    const referenced = pathnames.length
      ? new Set(
          (await db.select({ p: files.blobPathname }).from(files).where(inArray(files.blobPathname, pathnames))).map((r) => r.p),
        )
      : new Set<string>();

    const orphans = findOrphans(page.blobs, referenced);
    if (orphans.length) {
      await del(orphans);
      deleted += orphans.length;
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  return Response.json({ deleted });
}
