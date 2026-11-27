/**
 * Applies pending migrations from ./drizzle to DATABASE_URL. Runs before `next build`,
 * so every Vercel deployment (and its Neon preview branch) is migrated first.
 * Without DATABASE_URL it skips quietly — local dev uses PGlite, migrated on first request.
 */
import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.log("[migrate] DATABASE_URL not set — skipping database migrations.");
  process.exit(0);
}

const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
  console.log("[migrate] Database is up to date.");
} finally {
  await pool.end();
}
