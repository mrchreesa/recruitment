"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { backupNowAction } from "@/app/admin/actions";

export function BackupNow() {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await backupNowAction();
          if (result.ok) toast.success("Backup saved");
          else toast.error(result.error);
        })
      }
      className="rounded-full border-2 border-ink bg-zest px-4 py-1.5 text-[0.82rem] font-bold disabled:opacity-60"
    >
      {pending ? "Backing up…" : "Back up now"}
    </button>
  );
}
