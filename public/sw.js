/* ─── KARIXO SERVICE WORKER ──────────────────────────────────────────────
 * Minimal service worker whose purpose is PWA installability (Chrome/Edge
 * require a registered service worker with a fetch handler before they will
 * fire `beforeinstallprompt`).
 *
 * Deliberately network-only: it does NOT precache or serve stale assets, so
 * there is zero risk of shipping outdated JS/CSS after a deploy. A fetch
 * handler that passes through to the network satisfies installability while
 * keeping cache-invalidation hazards out of the picture.
 */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  // Network passthrough — no caching, no offline claims.
  event.respondWith(fetch(event.request));
});
