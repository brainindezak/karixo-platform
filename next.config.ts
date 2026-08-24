import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

// ─── CONTENT SECURITY POLICY ───────────────────────────────────────────────
// Karixo serves its own assets from its own origin: fonts come from the
// bundled @fontsource/vazirmatn package. Outbound calls to payment/SMS/AI
// providers happen server-side, so the browser never needs to reach them. The
// single browser-side third party is Cloudflare Web Analytics (Insights),
// allowlisted in script-src and connect-src below.
//
// 'unsafe-inline' for styles is required by Tailwind/React inline style props
// and by Next.js critical-CSS injection. Script inline is required by the
// framework's bootstrap payload and the JSON-LD blocks in the root layout;
// a nonce would have to be threaded through a request-time middleware, which
// forces every route dynamic — the tradeoff is documented here deliberately.
//
// 'unsafe-eval' is only allowed in development (React Refresh needs it).
//
// Cloudflare Web Analytics ("Cloudflare Insights") is the one third-party
// script the browser is allowed to load: the beacon is served from
// static.cloudflareinsights.com and reports telemetry back to
// cloudflareinsights.com. Both origins are allowlisted here (script-src for
// the beacon, connect-src for its sendBeacon payload).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://cloudflareinsights.com https://static.cloudflareinsights.com",
  "frame-src 'self' https://app.netlify.com",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  ...(isProduction ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-XSS-Protection", value: "1; mode=block" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=(), payment=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // Isolate the origin from cross-window references and cross-origin popups.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
];

const nextConfig: NextConfig = {
  // Do not advertise the framework/version to attackers scanning for CVEs.
  poweredByHeader: false,

  // Emit modern image formats; the marketplace is image-heavy (portfolios,
  // avatars, category art) and AVIF/WebP cut payload substantially.
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        // API responses are user-specific and must never be cached by a CDN
        // or shared proxy — this is a marketplace with financial data.
        source: "/api/(.*)",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, private" },
          { key: "Vary", value: "Cookie" },
        ],
      },
      // NOTE: no rule for /_next/static — Next.js already serves content-hashed
      // build output as `public, max-age=31536000, immutable` in production, and
      // overriding it here breaks dev-server cache behaviour (Next warns about it).
      {
        source: "/brand/(.*)",
        headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
      },
    ];
  },
};

export default nextConfig;
