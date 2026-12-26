import type { NextConfig } from "next";

// The browser only talks to this Next.js app. Requests to /api/* are proxied to
// the FastAPI service, so the session cookie stays same-site (see the plan).
const apiUrl = process.env.API_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/:path*` }];
  },
};

export default nextConfig;
