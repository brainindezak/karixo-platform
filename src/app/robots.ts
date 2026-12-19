import { robotsDisallow } from "@/services/seo/crawlPolicy";
import type { MetadataRoute } from "next";
import { siteOrigin as baseUrl } from "@/services/seo/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent: "*",
      // Public noindex pages (search, login) remain crawlable. Authenticated
      // specialist marketplace paths are disallowed and independently guarded.
      disallow: robotsDisallow,
    }],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
