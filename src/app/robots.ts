import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin/", "/api/", "/client/", "/specialist/", "/chat"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
