// ─── KARIXO CLIENT SESSION HELPERS ─────────────────────────────────────────
// The session credential is an HttpOnly cookie — same-origin fetch() sends it
// automatically, so most call sites need no headers at all.
//
// `authHeaders()` remains for legacy sessions: before M10, the raw token was
// stored in localStorage; those tokens still validate against the sessions
// table when passed as `Authorization: Bearer …` (only hashes are stored, and
// a forged token fails validation → 401).

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("karixo_token");
}

/** Legacy fallback headers; empty for cookie-based sessions. */
export function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
