import "server-only";
import { sql } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { rateLimits } from "@/server/db/schema";

export type RateLimitOptions = { limit: number; windowMs: number };

/** Default for public form submissions: 5 per visitor per 10 minutes. */
export const SUBMIT_LIMIT: RateLimitOptions = { limit: 5, windowMs: 10 * 60_000 };
/** CV upload tokens are cheaper to hand out but still capped. */
export const UPLOAD_LIMIT: RateLimitOptions = { limit: 10, windowMs: 10 * 60_000 };

/**
 * Fixed-window counter in Postgres, done in one atomic upsert.
 * Returns true if this hit is allowed.
 */
export async function checkRateLimit(db: Db, key: string, opts: RateLimitOptions, now: Date = new Date()): Promise<boolean> {
  const windowStartCutoff = new Date(now.getTime() - opts.windowMs);
  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowStart: now, count: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.windowStart} <= ${windowStartCutoff} then 1 else ${rateLimits.count} + 1 end`,
        windowStart: sql`case when ${rateLimits.windowStart} <= ${windowStartCutoff} then ${now} else ${rateLimits.windowStart} end`,
      },
    })
    .returning({ count: rateLimits.count });
  return row.count <= opts.limit;
}
