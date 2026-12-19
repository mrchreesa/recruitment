/**
 * Restores a backup made by /api/cron/backup into DATABASE_URL.
 *
 *   node scripts/restore-backup.mjs path/to/backup.json.gz [--erasures later-erasures.json] [--force]
 *
 * Before anything is written it leaves out everyone who was erased: refs and email/phone hashes from
 * the backup's own erasures table, from the target database's erasures table (if it has rows), and
 * from an optional JSON file of later erasures ([{ "refs": [...], "identity_hashes": [...] }]).
 * Hashes use ERASURE_HASH_KEY, else BETTER_AUTH_SECRET — set the same value the site uses.
 * Refuses to write into a database that already has submissions unless --force is given.
 */
import "dotenv/config";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const args = process.argv.slice(2);
const extraIdx = args.indexOf("--erasures");
const extraFile = extraIdx >= 0 ? args[extraIdx + 1] : undefined;
const file = args.find((a, i) => !a.startsWith("--") && i !== extraIdx + 1);
const force = args.includes("--force");
const url = process.env.DATABASE_URL;
const key = process.env.ERASURE_HASH_KEY ?? process.env.BETTER_AUTH_SECRET;

if (!file || !url || !key) {
  console.error("Usage: DATABASE_URL=… BETTER_AUTH_SECRET=… node scripts/restore-backup.mjs <backup.json.gz> [--erasures file.json] [--force]");
  process.exit(1);
}

const backup = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8"));
if (backup.format !== "jobfather-backup" || backup.version !== 1) throw new Error("Not a JobFather backup (or an unknown version).");
const t = backup.tables;

const pool = new pg.Pool({ connectionString: url, max: 1 });
await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
const client = await pool.connect();
try {
  const { rows: [{ n }] } = await client.query("select count(*)::int as n from submissions");
  if (n > 0 && !force) throw new Error(`The target database already has ${n} submissions. Restore into an empty database, or pass --force.`);

  // Everyone erased, from every source we have.
  const erased = [...t.erasures, ...(await client.query("select refs, identity_hashes from erasures")).rows];
  if (extraFile) erased.push(...JSON.parse(readFileSync(extraFile, "utf8")));
  const refs = new Set(erased.flatMap((e) => e.refs ?? []));
  const hashes = new Set(erased.flatMap((e) => e.identityHashes ?? e.identity_hashes ?? []));
  const hash = (kind, value) => createHmac("sha256", key).update(`${kind}:${value}`).digest("hex");
  const isErased = (s) =>
    refs.has(s.ref) ||
    hashes.has(hash("email", String(s.email).trim().toLowerCase())) ||
    (s.phoneNormalised && hashes.has(hash("phone", s.phoneNormalised)));

  const keep = t.submissions.filter((s) => !isErased(s));
  const keepIds = new Set(keep.map((s) => s.id));
  console.log(`[restore] ${t.submissions.length - keep.length} erased submission(s) left out; restoring ${keep.length}.`);

  const snake = (k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  async function insert(table, rows) {
    for (const row of rows) {
      const cols = Object.keys(row);
      const values = cols.map((c) => {
        if (table === "submissions" && c === "categories") return row[c]; // native Postgres array
        return row[c] !== null && typeof row[c] === "object" ? JSON.stringify(row[c]) : row[c];
      });
      await client.query(
        `insert into ${table} (${cols.map(snake).join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) on conflict do nothing`,
        values,
      );
    }
    console.log(`[restore] ${table}: ${rows.length}`);
  }

  await client.query("begin");
  await insert("users", t.users);
  await insert("submissions", keep);
  await insert("files", t.files.filter((f) => keepIds.has(f.submissionId)));
  await insert("record_notes", (t.recordNotes ?? []).filter((r) => keepIds.has(r.submissionId)));
  await insert("notes", t.notes.filter((r) => keepIds.has(r.submissionId)));
  await insert(
    "placements",
    t.placements
      .filter((p) => keepIds.has(p.submissionId))
      .map((p) => ({ ...p, employerSubmissionId: keepIds.has(p.employerSubmissionId) ? p.employerSubmissionId : null })),
  );
  await insert(
    "matches",
    (t.matches ?? []).filter((m) => keepIds.has(m.employerSubmissionId) && keepIds.has(m.candidateSubmissionId)),
  );
  await insert("saved_views", t.savedViews ?? []);
  await insert("activity", t.activity.filter((a) => !a.submissionId || keepIds.has(a.submissionId)));
  await insert("erasures", t.erasures);
  await client.query("commit");
  console.log("[restore] Done. CVs aren't in the backup; they stay in Blob storage unless they were deleted.");
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error("[restore] Failed:", error.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
