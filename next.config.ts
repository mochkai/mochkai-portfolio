import type { NextConfig } from "next";
import { FRAME_SRC_ORIGINS } from "./src/lib/embed-origins";

/**
 * Content-Security-Policy. `frame-ancestors 'none'` forbids embedding this site in frames.
 * `frame-src` lists the only origins this site may frame (Lucid's embedded viewer, loaded behind a
 * click-to-load facade on project pages). There is deliberately no `default-src`: `frame-src` is
 * self-standing (it is only consulted for frames), so every other resource type stays unrestricted,
 * as before.
 */
const contentSecurityPolicy = [
  "frame-ancestors 'none'",
  `frame-src ${FRAME_SRC_ORIGINS.join(" ")}`,
].join("; ");

/**
 * Security headers sent on every response (pages, API routes and static files).
 * They do not overlap with the `Access-Control-*` / `Vary` headers the API sets for CORS.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Both forbid embedding the site in frames: X-Frame-Options for older browsers,
  // CSP frame-ancestors for current ones.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
];

const nextConfig: NextConfig = {
  // Self-contained server bundle (`.next/standalone/server.js`) for the Docker image.
  output: "standalone",
  // Do not advertise the framework in an `X-Powered-By` header.
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  /** Applies {@link securityHeaders} to all routes. */
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  /**
   * Permanent redirects for retired project URLs. They run before Proxy, so a retired slug
   * reaches its new page instead of the 404 Proxy gives unknown slugs.
   */
  async redirects() {
    return [
      // The configuration framework is now the second chapter of the platform's page (#87).
      {
        source: "/projects/integration-config-framework",
        destination: "/projects/serverless-integration-platform",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
