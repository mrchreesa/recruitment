import type { Metadata } from "next";
import type { ReactNode } from "react";
import { preconnect } from "react-dom";
import { Bricolage_Grotesque, Plus_Jakarta_Sans } from "next/font/google";
import { BRAND } from "@/lib/content";
import { shareImage } from "@/lib/seo";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  display: "swap",
});

const sans = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  display: "swap",
});

const title = `${BRAND} — Volunteer Parachute Positions`;
const description =
  "Volunteer Parachute Positions in Croydon & South London. Work 9 hours a week with £100 weekly expenses. Register as a job seeker or employer.";

export const metadata: Metadata = {
  metadataBase: siteUrl,
  applicationName: BRAND,
  title: {
    default: title,
    template: `%s · ${BRAND}`,
  },
  description,
  openGraph: {
    title,
    description,
    url: "/",
    siteName: BRAND,
    type: "website",
    locale: "en_GB",
    images: [shareImage],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [shareImage],
  },
};

/** Fonts and document shell only — the public site and the admin panel each bring their own chrome. */
export default function RootLayout({ children }: { children: ReactNode }) {
  // Open the Unsplash connection early — most page photography is served from there.
  preconnect("https://images.unsplash.com");

  return (
    <html lang="en-GB" className={`${display.variable} ${sans.variable} h-full`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
