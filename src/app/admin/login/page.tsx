import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogoMark } from "@/components/logo";
import { getSessionCookie } from "better-auth/cookies";
import { headers } from "next/headers";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  // Match the admin proxy. A cookie only triggers verification, never grants access.
  if (getSessionCookie(await headers())) {
    const { getCurrentUser } = await import("@/server/auth/session");
    if (await getCurrentUser()) redirect("/admin/today");
  }

  return (
    <main className="grid flex-1 place-items-center px-5 py-16">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl border-2 border-ink bg-zest">
            <LogoMark className="h-9 w-9" />
          </span>
          <div>
            <p className="font-display text-lg leading-tight font-extrabold">The JobFather</p>
            <p className="text-[0.8rem] text-ink-3">Team admin</p>
          </div>
        </div>
        <div className="rounded-3xl border border-line bg-white p-7 shadow-[0_1px_0_rgba(20,18,26,0.04)]">
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Sign in</h1>
          <p className="mt-1.5 text-[0.88rem] leading-relaxed text-ink-3">
            Enter your team email and password.
          </p>
          <LoginForm />
        </div>
        <p className="mt-6 text-center text-[0.76rem] text-ink-3">
          Only invited team members can sign in. Ask an admin if you need access or a password reset.
        </p>
      </div>
    </main>
  );
}
