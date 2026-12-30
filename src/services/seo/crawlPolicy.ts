/** These paths get an HTTP directive even when the response is a redirect,
 * file, or API error. This is not authorization. Keep exact segment matching.
 *
 * `specialists` is deliberately NOT a private crawl prefix: individual
 * profiles (`/specialists/{id}`) are public pages whose indexability is
 * decided per-profile by the shared quality gate in the page metadata
 * (see `src/app/specialists/[id]/page.tsx`). Blanket-blocking the prefix
 * would cut every public specialist profile off from crawlers. The
 * authenticated directory and the compare tool stay out via
 * `robotsDisallow` below plus their own page-level guards/noindex. */
export const privateCrawlPrefixes = [
  "api", "identity-verification", "admin", "client", "specialist", "chat", "finance", "moderator", "super-admin",
  "support", "notifications", "profile", "requests", "payment-gateway",
] as const;

// Auth tools and public search pages can expose their removal directive.
export const noindexReadPrefixes = ["login", "register", "search"] as const;
export const privateRobotsHeader = { key: "X-Robots-Tag", value: "noindex, nofollow, nosnippet, noimageindex" };
export const robotsDisallow = [
  ...[...privateCrawlPrefixes.filter((p) => p !== "support"), "support/desk"].flatMap((p) => [`/${p}$`, `/${p}/`]),
  // Authenticated customer directory and compare tool: never crawl. Exact
  // `$`-anchored directory rule only — `/specialists/{id}` public profiles
  // must remain crawlable.
  "/specialists$",
  "/specialists/compare$",
  "/specialists/compare/",
];
