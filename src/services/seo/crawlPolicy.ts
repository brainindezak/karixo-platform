/** These paths get an HTTP directive even when the response is a redirect,
 * file, or API error. This is not authorization. Keep exact segment matching. */
export const privateCrawlPrefixes = [
  "api", "identity-verification", "admin", "client", "specialist", "specialists", "chat", "finance", "moderator", "super-admin",
  "support", "notifications", "profile", "requests", "payment-gateway",
] as const;

// Auth tools and public search pages can expose their removal directive.
// The specialist marketplace is authenticated and disallowed above.
export const noindexReadPrefixes = ["login", "register", "search"] as const;
export const privateRobotsHeader = { key: "X-Robots-Tag", value: "noindex, nofollow, nosnippet, noimageindex" };
export const robotsDisallow = [...privateCrawlPrefixes.filter((p) => p !== "support"), "support/desk"].flatMap((p) => [`/${p}$`, `/${p}/`]);
