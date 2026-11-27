import type { Metadata } from "next";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReactNode } from "react";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin · The JobFather" },
  robots: { index: false, follow: false, nocache: true },
};

/** Everything under /admin: private, URL-driven state, and toasts for saved changes. */
export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return (
    <NuqsAdapter>
      <div className="flex min-h-full flex-1 flex-col bg-bone text-ink">{children}</div>
      <Toaster position="bottom-right" richColors closeButton />
    </NuqsAdapter>
  );
}
