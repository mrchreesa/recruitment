import "server-only";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/** Any Drizzle Postgres database over our schema — Neon (node-postgres) in production, PGlite in dev and tests. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

let dbPromise: Promise<Db> | undefined;

/**
 * The app's database, created once per server instance.
 * - `DATABASE_URL` set → pooled node-postgres connection (Neon on Vercel).
 * - Not set, outside production → a local PGlite database in `.data/pglite`, migrated on first use,
 *   so `npm run dev` works with no setup.
 */
export function getDb(): Promise<Db> {
  dbPromise ??= createDb().catch((error) => {
    dbPromise = undefined; // let the next request retry instead of caching the failure
    throw error;
  });
  return dbPromise;
}

async function createDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const [{ Pool }, { drizzle }, { attachDatabasePool }] = await Promise.all([
      import("pg"),
      import("drizzle-orm/node-postgres"),
      import("@vercel/functions"),
    ]);
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 5_000 });
    // Lets Vercel Fluid compute close idle clients before an instance is suspended.
    attachDatabasePool(pool);
    return drizzle({ client: pool, schema }) as unknown as Db;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is not set — connect the Neon database in Vercel before going live.");
  }

  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const dataDir = path.join(process.cwd(), ".data", "pglite");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(dataDir, { recursive: true }); // PGlite won't create parent folders itself
  const client = new PGlite(dataDir);
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as Db;
}
