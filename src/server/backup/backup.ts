import "server-only";
import { gzipSync } from "node:zlib";
import { del, list, put } from "@vercel/blob";
import { getTableColumns } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { activity, erasures, files, matches, notes, placements, recordNotes, savedViews, submissions, users } from "@/server/db/schema";
import { blobConfigured } from "@/server/files/blob";

export const BACKUP_PREFIX = "backups/";
export const BACKUPS_KEPT = 8;

/** Every column except the generated search index, which Postgres rebuilds on restore. */
const { search, ...submissionColumns } = getTableColumns(submissions);
void search;

/**
 * A full copy of the team's data as JSON: submissions, notes, placements, files (paths only — CVs
 * themselves stay in Blob), history, erasures and team members. Sessions and sign-in tokens are left out.
 */
export async function snapshot(db: Db, now: Date = new Date()) {
  const [u, s, f, n, p, a, e, m, v, sections] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, email: users.email, emailVerified: users.emailVerified, role: users.role, disabledAt: users.disabledAt, createdAt: users.createdAt, updatedAt: users.updatedAt })
      .from(users),
    db.select(submissionColumns).from(submissions),
    db.select().from(files),
    db.select().from(notes),
    db.select().from(placements),
    db.select().from(activity),
    db.select().from(erasures),
    db.select().from(matches),
    db.select().from(savedViews),
    db.select().from(recordNotes),
  ]);
  return {
    format: "jobfather-backup",
    version: 1,
    createdAt: now.toISOString(),
    tables: { users: u, submissions: s, files: f, notes: n, placements: p, activity: a, erasures: e, matches: m, savedViews: v, recordNotes: sections },
  };
}

/** Writes a compressed snapshot to the private Blob store and keeps only the newest BACKUPS_KEPT. */
export async function runBackup(db: Db, now: Date = new Date()): Promise<{ pathname: string; bytes: number; deleted: number }> {
  if (!blobConfigured()) throw new Error("Blob storage isn't configured (BLOB_READ_WRITE_TOKEN).");
  const body = gzipSync(JSON.stringify(await snapshot(db, now)));
  const pathname = `${BACKUP_PREFIX}${now.toISOString().replace(/[:.]/g, "-")}.json.gz`;
  await put(pathname, body, { access: "private", contentType: "application/gzip", addRandomSuffix: false });

  const all = await listBackups();
  const old = all.slice(BACKUPS_KEPT).map((b) => b.pathname);
  if (old.length) await del(old);
  return { pathname, bytes: body.length, deleted: old.length };
}

/** Newest first. */
export async function listBackups(): Promise<{ pathname: string; size: number; uploadedAt: Date }[]> {
  if (!blobConfigured()) return [];
  const out: { pathname: string; size: number; uploadedAt: Date }[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: BACKUP_PREFIX, cursor, limit: 1000 });
    out.push(...page.blobs.map((b) => ({ pathname: b.pathname, size: b.size, uploadedAt: new Date(b.uploadedAt) })));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
}
