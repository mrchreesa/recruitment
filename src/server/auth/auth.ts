import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { hashPassword } from "better-auth/crypto";
import { nextCookies } from "better-auth/next-js";
import { and, count, eq } from "drizzle-orm";
import { siteUrl } from "@/lib/site";
import { getDb, type Db } from "@/server/db/client";
import { accounts, authRateLimits, sessions, users, verifications } from "@/server/db/schema";

function authSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET is not set — the admin panel can't sign anyone in until it is.");
  }
  return "dev-only-better-auth-secret-change-me-0000";
}

function trustedOrigins(): string[] {
  const origins = new Set<string>([siteUrl.origin]);
  for (const host of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    if (host) origins.add(`https://${host}`);
  }
  return [...origins];
}

/**
 * First run: if nobody is on the team yet and ADMIN_BOOTSTRAP_EMAIL + ADMIN_BOOTSTRAP_PASSWORD
 * are set, create that admin with a password so someone can sign in and add the rest.
 * If the bootstrap user already exists without a password (e.g. upgraded from magic-link auth),
 * attach the bootstrap password so they aren't locked out.
 */
export async function ensureBootstrapAdmin(
  db: Db,
  email = process.env.ADMIN_BOOTSTRAP_EMAIL,
  password = process.env.ADMIN_BOOTSTRAP_PASSWORD,
): Promise<void> {
  if (!email) return;
  const address = email.trim().toLowerCase();
  const [{ n }] = await db.select({ n: count() }).from(users);

  let userId: string | undefined;
  if (n === 0) {
    userId = crypto.randomUUID();
    await db
      .insert(users)
      .values({
        id: userId,
        email: address,
        name: process.env.ADMIN_BOOTSTRAP_NAME ?? address.split("@")[0],
        role: "admin",
        emailVerified: true,
      })
      .onConflictDoNothing();
  } else if (password) {
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, address));
    userId = existing?.id;
  }

  if (!userId || !password) return;

  const [cred] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));
  if (cred) return;

  await db.insert(accounts).values({
    id: crypto.randomUUID(),
    accountId: userId,
    providerId: "credential",
    userId,
    password: await hashPassword(password),
  });
}

/** Whether this email belongs to a current (non-removed) team member. */
export async function isActiveTeamMember(db: Db, email: string): Promise<boolean> {
  const [user] = await db
    .select({ disabledAt: users.disabledAt })
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()));
  return Boolean(user && !user.disabledAt);
}

async function createAuth() {
  const db = await getDb();
  await ensureBootstrapAdmin(db);

  return betterAuth({
    appName: "The JobFather admin",
    baseURL: siteUrl.origin,
    trustedOrigins: trustedOrigins(),
    secret: authSecret(),
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: users, session: sessions, account: accounts, verification: verifications, rateLimit: authRateLimits },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    user: {
      additionalFields: {
        role: { type: "string", input: false, defaultValue: "staff" },
        disabledAt: { type: "date", required: false, input: false },
      },
    },
    // Signed out after 12 hours without use; activity refreshes the session at most hourly.
    session: { expiresIn: 60 * 60 * 12, updateAge: 60 * 60 },
    rateLimit: { enabled: true, storage: "database", modelName: "rateLimit" },
    databaseHooks: {
      session: {
        create: {
          // Removed team members can't start a session.
          before: async (session) => {
            const [user] = await db
              .select({ disabledAt: users.disabledAt })
              .from(users)
              .where(eq(users.id, session.userId));
            if (!user || user.disabledAt) return false;
          },
        },
      },
    },
    plugins: [
      nextCookies(), // must stay last: lets Server Actions set the session cookie
    ],
  });
}

export type Auth = Awaited<ReturnType<typeof createAuth>>;

let authPromise: Promise<Auth> | undefined;

/** The Better Auth instance, created once the database is ready. */
export function getAuth(): Promise<Auth> {
  authPromise ??= createAuth().catch((error) => {
    authPromise = undefined;
    throw error;
  });
  return authPromise;
}
