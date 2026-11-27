import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The local dev database (PGlite) ships WASM files Next shouldn't try to bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  async headers() {
    // The admin panel and its CV downloads must never be indexed or cached by browsers or CDNs.
    const privateHeaders = [
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "Cache-Control", value: "private, no-store" },
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
    ];
    return [
      { source: "/admin", headers: privateHeaders },
      { source: "/admin/:path*", headers: privateHeaders },
    ];
  },
  async redirects() {
    return [
      // The About page was removed at the client's request — keep old links working.
      { source: "/about", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
