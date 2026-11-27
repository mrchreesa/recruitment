"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Keyboard shortcuts for the inbox: j / k move to the next / previous person, "/" jumps to search,
 * Esc closes the open record. Ignored while typing in a field.
 */
export function InboxKeys({ hrefs, openIndex, closeHref }: { hrefs: string[]; openIndex: number; closeHref: string }) {
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || target.closest("input, textarea, select, [contenteditable]")) return;

      if (e.key === "/") {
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
  }, [hrefs, openIndex, closeHref, router]);

  return null;
}
