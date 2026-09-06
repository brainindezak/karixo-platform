import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Disallow routes that must NEVER be indexed: dashboards, auth,
        // payment, internal search, and per-record private pages.
        // Trailing-slash pattern is sufficient and avoids duplicates.
        disallow: [
          "/admin/",
          "/api/",
          "/agent/",
          "/client/",
          "/specialist/",
          "/chat/",
          "/login/",
          "/register/",
          "/payment-gateway/",
          "/finance/",
          "/moderator/",
          "/super-admin/",
          "/support/",
          "/notifications/",
          "/profile/",
          "/requests/",
          "/search/",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
