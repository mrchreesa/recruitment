"use client";

import { useState, useTransition, type FormEvent } from "react";
import { toast } from "sonner";
import { inviteUserAction, setDisabledAction, setRoleAction, type ActionResult } from "@/app/admin/actions";
import type { UserRole } from "@/lib/admin/constants";
import { cx } from "@/components/ui";
import { initials } from "./format";

type Person = { id: string; name: string; email: string; role: UserRole; disabledAt: string | null };

const field =
  "w-full rounded-xl border border-line bg-white px-3 py-2 text-[0.88rem] focus:border-grape focus:outline-none focus:ring-2 focus:ring-grape/15";

export function TeamManager({ people, meId }: { people: Person[]; meId: string }) {
  const [pending, start] = useTransition();
  const [form, setForm] = useState({ email: "", name: "", role: "staff" as UserRole });

  const run = (fn: () => Promise<ActionResult>, success: string, after?: () => void) =>
    start(async () => {
      const result = await fn();
      if (!result.ok) toast.error(result.error);
      else {
        toast.success(success);
        after?.();
      }
    });

  const invite = (e: FormEvent) => {
    e.preventDefault();
    run(() => inviteUserAction(form), `Added ${form.name.trim()} — they've been emailed how to sign in`, () =>
      setForm({ email: "", name: "", role: "staff" }),
    );
  };

  return (
    <div className="flex flex-col gap-8">
      <form onSubmit={invite} className="rounded-3xl border border-line bg-white p-5 md:p-6">
        <h2 className="font-display text-lg font-extrabold">Add a team member</h2>
        <p className="mt-1 text-[0.84rem] text-ink-3">They&rsquo;ll get an email explaining how to sign in. There&rsquo;s no password to set up.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <label className="flex flex-col gap-1">
            <span className="text-[0.76rem] font-bold">Name</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[0.76rem] font-bold">Email</span>
            <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[0.76rem] font-bold">Role</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })} className={field}>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </label>
          <button type="submit" disabled={pending} className="rounded-full border-2 border-ink bg-zest px-5 py-2 text-[0.86rem] font-bold disabled:opacity-60">
            Add
          </button>
        </div>
        <p className="mt-3 text-[0.76rem] text-ink-3">
          <strong>Staff</strong> can do everything with submissions. <strong>Admins</strong> can also manage the team.
        </p>
      </form>

      <ul role="list" className="divide-y divide-line rounded-3xl border border-line bg-white">
        {people.map((p) => {
          const removed = Boolean(p.disabledAt);
          return (
            <li key={p.id} className={cx("flex flex-wrap items-center gap-3 px-5 py-4", removed && "opacity-60")}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-grape-soft text-[0.8rem] font-bold text-grape-mid">{initials(p.name)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">
                  {p.name}
                  {p.id === meId && <span className="ml-2 text-[0.76rem] font-normal text-ink-3">(you)</span>}
                  {removed && <span className="ml-2 rounded-full bg-line px-2 py-0.5 text-[0.7rem] font-bold text-ink-3">Removed</span>}
                </span>
                <span className="block truncate text-[0.8rem] text-ink-3">{p.email}</span>
              </span>
              {!removed && (
                <label>
                  <span className="sr-only">Role for {p.name}</span>
                  <select
                    value={p.role}
                    disabled={pending}
                    onChange={(e) => run(() => setRoleAction(p.id, e.target.value as UserRole), "Role updated")}
                    className="rounded-full border border-line bg-white py-1 pr-7 pl-3 text-[0.8rem] font-semibold"
                  >
                    <option value="staff">Staff</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
              )}
              {p.id !== meId && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (!removed && !window.confirm(`Remove ${p.name}? They'll be signed out and their open work will be unassigned.`)) return;
                    run(() => setDisabledAction(p.id, !removed), removed ? `Restored ${p.name}` : `Removed ${p.name}`);
                  }}
                  className={cx(
                    "rounded-full border px-3 py-1 text-[0.78rem] font-semibold disabled:opacity-60",
                    removed ? "border-line text-ink-2 hover:border-ink" : "border-coral/50 text-coral hover:bg-coral-soft",
                  )}
                >
                  {removed ? "Restore access" : "Remove"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
