"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";
import { assignAction } from "@/app/admin/actions";

/**
 * Keyboard shortcuts for the inbox: j / k move to the next / previous person, "/" jumps to search,
 * Esc closes the open record. With a record open: a assigns it to me, s / f / n jump to its status,
 * follow-up and note fields. Ignored while typing in a field.
 */
export function InboxKeys({
  hrefs,
  openIndex,
  closeHref,
  openId,
  meId,
}: {
  hrefs: string[];
  openIndex: number;
  closeHref: string;
  openId: string | null;
  meId: string;
}) {
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || target.closest("input, textarea, select, [contenteditable]")) return;

      const focus = (id: string) => {
        e.preventDefault();
        const el = document.getElementById(id);
        el?.scrollIntoView({ block: "center" });
        el?.focus();
      };
      if (openId && e.key === "a") {
        void assignAction(openId, meId).then((r) => (r.ok ? toast.success("Assigned to you") : toast.error(r.error)));
      } else if (openId && e.key === "s") {
        focus("record-status");
      } else if (openId && e.key === "f") {
        focus("record-follow-up");
      } else if (openId && e.key === "n") {
        focus(`note-${openId}`);
      } else if (e.key === "/") {
        e.preventDefault();
        document.getElementById("inbox-search")?.focus();
      } else if (e.key === "Escape" && openIndex !== -1) {
        router.push(closeHref, { scroll: false });
      } else if ((e.key === "j" || e.key === "k") && hrefs.length) {
        const next = openIndex === -1 ? 0 : Math.min(hrefs.length - 1, Math.max(0, openIndex + (e.key === "j" ? 1 : -1)));
        if (next !== openIndex) {
          router.push(hrefs[next], { scroll: false });
          document.querySelectorAll("[data-row-id]")[next]?.scrollIntoView({ block: "nearest" });
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hrefs, openIndex, closeHref, router, openId, meId]);

  return null;
}
