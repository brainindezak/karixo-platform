// ─── KARIXO CLIENT SESSION HELPERS ─────────────────────────────────────────
// Thin helpers for attaching the stored session token to raw fetch() calls.
// Pages that use `apiService` (authService/paymentService) already attach the
// Authorization header automatically; pages using plain fetch() use these.

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("karixo_token");
}

/** Headers to spread into a fetch() call: `{ Authorization: "Bearer …" }` when signed in. */
export function authHeaders(): Record<string, string> {
  const token = getStoredToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}
