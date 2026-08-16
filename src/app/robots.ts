import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin/",
          "/api/",
          "/client/",
          "/specialist/",
          "/chat",
          "/chat/",
          "/login",
          "/login/",
          "/register",
          "/register/",
          "/payment-gateway",
          "/payment-gateway/",
          "/finance/",
          "/moderator/",
          "/super-admin/",
          "/support/",
          "/notifications",
          "/notifications/",
          "/profile",
          "/profile/",
          "/requests/",
          "/client/",
          "/specialist/",
          "/admin/",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
