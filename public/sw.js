/* ─── KARIXO SERVICE WORKER ──────────────────────────────────────────────
 * Minimal service worker whose purpose is PWA installability (Chrome/Edge
 * require a registered service worker with a fetch handler before they will
 * fire `beforeinstallprompt`).
 *
 * Deliberately network-only: it does NOT precache or serve stale assets, so
 * there is zero risk of shipping outdated JS/CSS after a deploy. API calls
 * and private pages are never intercepted or cached.
 *
 * Navigation requests are passed to the network with an explicit last-resort
 * response. Without it a transient network failure rejects the respondWith
 * promise and the browser surfaces "Failed to fetch" for the whole app.
 */

const OFFLINE_HTML = `<!doctype html>
<html lang="fa" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>اتصال برقرار نیست | کاریکسو</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0f;color:#f4f4f5;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:28rem;padding:2rem;text-align:center}
h1{font-size:1.25rem;margin:0 0 .75rem}
p{color:#a1a1aa;line-height:1.8;margin:0 0 1.5rem}
button{background:#f59e0b;color:#111;border:0;border-radius:.75rem;padding:.75rem 1.25rem;font:inherit;cursor:pointer}
</style></head>
<body><main><h1>اتصال به اینترنت برقرار نیست</h1>
<p>صفحه را دوباره بارگذاری کنید. اطلاعات حساب و فایل‌های شما روی سرور کاریکسو محفوظ است.</p>
<button type="button" onclick="location.reload()">تلاش دوباره</button>
</main></body></html>`;

function offlineResponse() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    statusText: "Service Unavailable",
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  // Keep the PWA navigation handler. Mutations and API/asset requests go
  // straight through the browser, without a second fetch or worker lifetime
  // dependency (notably for logout and its Set-Cookie response).
  if (event.request.mode !== "navigate" || event.request.method !== "GET" ||
      new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).catch(() => offlineResponse()));
});
