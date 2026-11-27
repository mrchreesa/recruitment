import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The local dev database (PGlite) ships WASM files Next shouldn't try to bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  async redirects() {
    return [
      // The About page was removed at the client's request — keep old links working.
      { source: "/about", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
