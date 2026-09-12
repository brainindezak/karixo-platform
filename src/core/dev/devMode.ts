// ─── KARIXO DEVELOPMENT MODE FLAG ─────────────────────────────────────────
// Single source of truth for gating developer-only UI, auth bypasses and
// endpoints.
//
// Security rules (fail closed):
//   1. A PRODUCTION RUNTIME is never allowed dev tools. `NODE_ENV=production`
//      with an explicit production host marker (VERCEL_ENV=production or
//      CONTEXT=production) is ALWAYS production, even if a preview flag is
//      accidentally present.
//   2. `NEXT_PUBLIC_*` variables are bundled into the browser and MUST NEVER
//      activate an auth bypass. Production-mode preview deployments require a
//      SERVER-ONLY opt-in (`ALLOW_TEST_AUTH` or `E2E_ALLOW_TEST_AUTH`).
//   3. Non-production local/development runtimes may use dev tools freely.

export function isProductionRuntime(): boolean {
  if (process.env.NODE_ENV !== "production") return false;

  // Explicit production host markers win over any stale preview marker.
  if (process.env.VERCEL_ENV === "production") return true;
  if (process.env.CONTEXT === "production") return true;

  // Recognized preview / branch contexts are the only non-production
  // exceptions to NODE_ENV=production.
  if (
    process.env.CONTEXT === "deploy-preview" ||
    process.env.CONTEXT === "branch-deploy" ||
    process.env.VERCEL_ENV === "preview" ||
    process.env.VERCEL_ENV === "development"
  ) {
    return false;
  }

  // NODE_ENV=production with no explicit preview marker: fail closed as
  // production. Misconfigured deploys must not silently become "dev".
  return true;
}

export function isDevToolsEnabled(): boolean {
  if (isProductionRuntime()) return false;
  // Non-production local/staging runtimes are fine to unlock.
  if (process.env.NODE_ENV !== "production") return true;
  // Production-mode preview/branch build: dev/auth tools require an explicit
  // SERVER-ONLY operator decision. A client-visible NEXT_PUBLIC_* flag is
  // never sufficient.
  return process.env.ALLOW_TEST_AUTH === "true" || process.env.E2E_ALLOW_TEST_AUTH === "true";
}

export const DEV_TOOLS_ENABLED: boolean = isDevToolsEnabled();
