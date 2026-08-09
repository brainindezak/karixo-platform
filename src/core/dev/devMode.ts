// ─── KARIXO DEVELOPMENT MODE FLAG ─────────────────────────────────────────
// Single source of truth for gating developer-only UI and endpoints.
//
// Rules (per product spec):
//   - Visible/enabled when NODE_ENV !== "production"  (i.e. `next dev`)
//   - OR when NEXT_PUBLIC_USE_MOCK_API === "true"      (explicit mock/staging mode)
//   - MUST remain hidden for real end-users in a real production deployment.
//
// This constant is safe to import from BOTH client and server code:
//   - In server route handlers, process.env is read live at request time.
//   - In client components, Next.js inlines NODE_ENV / NEXT_PUBLIC_* at build
//     time, so the check still resolves correctly in the browser bundle.
export const DEV_TOOLS_ENABLED: boolean =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_USE_MOCK_API === "true";
