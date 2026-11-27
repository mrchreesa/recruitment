import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { emailOTP, magicLink } from "better-auth/plugins";
import { count, eq } from "drizzle-orm";
import { siteUrl } from "@/lib/site";
import { getDb, type Db } from "@/server/db/client";
import { accounts, authRateLimits, sessions, users, verifications } from "@/server/db/schema";
import { sendMail, simpleHtml } from "@/server/notify/mailer";

function authSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET is not set — the admin panel can't sign anyone in until it is.");
  }
  return "dev-only-better-auth-secret-change-me-0000";
}

/**
 * First run: if nobody is on the team yet and ADMIN_BOOTSTRAP_EMAIL is set, add that person as an
 * admin so someone can sign in and invite the rest. Does nothing once any user exists.
 */
export async function ensureBootstrapAdmin(db: Db, email = process.env.ADMIN_BOOTSTRAP_EMAIL): Promise<void> {
  if (!email) return;
  const [{ n }] = await db.select({ n: count() }).from(users);
  if (n > 0) return;
  const address = email.trim().toLowerCase();
  await db
    .insert(users)
    .values({
      id: crypto.randomUUID(),
      email: address,
      name: process.env.ADMIN_BOOTSTRAP_NAME ?? address.split("@")[0],
      role: "admin",
      emailVerified: true,
    })
    .onConflictDoNothing();
}

/**
 * Better Auth only refuses unknown emails when a link or code is *used*. Check before sending
 * too, so the sign-in form can't be used to send our emails to arbitrary addresses.
 */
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
    secret: authSecret(),
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: { user: users, session: sessions, account: accounts, verification: verifications, rateLimit: authRateLimits },
    }),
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
          // Removed team members can't start a session, whichever sign-in method they try.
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
      magicLink({
        disableSignUp: true, // invite-only: only existing team members get links
        expiresIn: 15 * 60,
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          if (!(await isActiveTeamMember(db, email))) return;
          await sendMail({
            kind: "sign-in link",
            to: email,
            subject: "Your sign-in link — The JobFather admin",
            text: `Use this link to sign in to The JobFather admin. It works once and expires in 15 minutes.\n\n${url}\n\nIf you didn't ask for this, you can ignore this email.`,
            html: simpleHtml(
              [
                "Use the button below to sign in to The JobFather admin. It works once and expires in 15 minutes.",
                "If you didn't ask for this, you can ignore this email.",
              ],
              { href: url, label: "Sign in" },
            ),
          });
        },
      }),
      emailOTP({
        disableSignUp: true,
        expiresIn: 10 * 60,
        storeOTP: "hashed",
        sendVerificationOTP: async ({ email, otp, type }) => {
          if (type !== "sign-in" || !(await isActiveTeamMember(db, email))) return;
          await sendMail({
            kind: "sign-in code",
            to: email,
            subject: "Your sign-in code — The JobFather admin",
            text: `Your sign-in code is ${otp}. It expires in 10 minutes.\n\nIf you didn't ask for this, you can ignore this email.`,
            html: simpleHtml([`Your sign-in code is ${otp}. It expires in 10 minutes.`, "If you didn't ask for this, you can ignore this email."]),
          });
        },
      }),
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
