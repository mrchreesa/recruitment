"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

type Step = "email" | "sent" | "code";

const input =
  "w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[0.95rem] text-ink placeholder:text-ink-3/60 " +
  "focus:border-grape focus:outline-none focus:ring-2 focus:ring-grape/15";
const primary =
  "w-full rounded-full border-2 border-ink bg-zest px-5 py-2.5 text-[0.92rem] font-bold text-ink transition " +
  "hover:-translate-y-px disabled:translate-y-0 disabled:opacity-60";

/**
 * Email → sign-in link. If links get mangled by a mail scanner (it happens), the person can
 * ask for a 6-digit code instead. Messages never reveal whether an email is on the team.
 */
export function LoginForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.magicLink({
      email: email.trim(),
      callbackURL: "/admin/submissions",
      errorCallbackURL: "/admin/login?error=link",
    });
    setBusy(false);
    // Unknown emails are refused server-side; show the same message either way.
    if (error?.status === 429) setError("Too many attempts — please wait a minute and try again.");
    else setStep("sent");
  };

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: "sign-in" });
    setBusy(false);
    if (error?.status === 429) setError("Too many attempts — please wait a minute and try again.");
    else setStep("code");
  };

  const verifyCode = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.emailOtp({ email: email.trim(), otp: code.trim() });
    if (error) {
      setBusy(false);
      setError("That code didn't work. Check it, or ask for a new one.");
      return;
    }
    router.replace("/admin/submissions");
    router.refresh();
  };

  return (
    <div className="mt-6">
      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-coral-soft px-4 py-3 text-[0.84rem] text-ink">
          {error}
        </p>
      )}

      {step === "email" && (
        <form onSubmit={sendLink} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[0.8rem] font-bold">Work email</span>
            <input
              type="email"
              required
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@thejobfather-partnership.co.uk"
              className={input}
            />
          </label>
          <button type="submit" disabled={busy} className={primary}>
            {busy ? "Sending…" : "Email me a sign-in link"}
          </button>
        </form>
      )}

      {step === "sent" && (
        <div className="flex flex-col gap-4" aria-live="polite">
          <p className="rounded-xl bg-zest-soft px-4 py-3 text-[0.88rem] leading-relaxed">
            If <strong>{email.trim()}</strong> is on the team, a sign-in link is on its way. It works once and expires in 15
            minutes.
          </p>
          <button type="button" onClick={sendCode} disabled={busy} className="text-[0.84rem] font-semibold text-grape underline underline-offset-2">
            Link not working? Get a 6-digit code instead
          </button>
          <button type="button" onClick={() => setStep("email")} className="text-[0.8rem] text-ink-3 hover:text-ink">
            Use a different email
          </button>
        </div>
      )}

      {step === "code" && (
        <form onSubmit={verifyCode} className="flex flex-col gap-4">
          <p className="text-[0.86rem] leading-relaxed text-ink-2">
            If <strong>{email.trim()}</strong> is on the team, we&rsquo;ve emailed a 6-digit code. It expires in 10 minutes.
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="text-[0.8rem] font-bold">Code</span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className={`${input} text-center font-display text-2xl tracking-[0.4em]`}
            />
          </label>
          <button type="submit" disabled={busy || code.length !== 6} className={primary}>
            {busy ? "Checking…" : "Sign in"}
          </button>
          <button type="button" onClick={sendCode} disabled={busy} className="text-[0.8rem] text-ink-3 hover:text-ink">
            Send a new code
          </button>
        </form>
      )}
    </div>
  );
}
