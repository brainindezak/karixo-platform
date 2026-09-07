// ─── KARIXO CLIENT SESSION HELPERS ─────────────────────────────────────────
// The session credential is an HttpOnly cookie — same-origin fetch() sends it
// automatically, so no call site needs any auth header.
//
// The legacy `karixo_token` localStorage / `Authorization: Bearer` channel has
// been removed. The server `getSessionToken()` no longer accepts a Bearer
// header; a raw token is never stored in the browser.

export function getStoredToken(): string | null {
  // Legacy channel removed. Callers must not rely on a client-side token.
  return null;
}

/** Cookie-based auth needs no explicit headers. Kept for call-site stability. */
export function authHeaders(): Record<string, string> {
  return {};
}
