"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

const input =
  "w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[0.95rem] text-ink placeholder:text-ink-3/60 " +
  "focus:border-grape focus:outline-none focus:ring-2 focus:ring-grape/15";
const primary =
  "w-full rounded-full border-2 border-ink bg-zest px-5 py-2.5 text-[0.92rem] font-bold text-ink transition " +
  "hover:-translate-y-px disabled:translate-y-0 disabled:opacity-60";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.email({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) {
      setBusy(false);
      setError(
        error.status === 429
          ? "Too many attempts — please wait a minute and try again."
          : "That email or password didn't match. Please try again.",
      );
      return;
    }
    router.replace("/admin/today");
    router.refresh();
  };

  return (
    <div className="mt-6">
      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-coral-soft px-4 py-3 text-[0.84rem] text-ink">
          {error}
        </p>
      )}

      <form onSubmit={onSubmit} className="flex flex-col gap-4">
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
        <label className="flex flex-col gap-1.5">
          <span className="text-[0.8rem] font-bold">Password</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className={input}
          />
        </label>
        <button type="submit" disabled={busy} className={primary}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
