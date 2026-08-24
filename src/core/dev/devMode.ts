// ─── KARIXO DEVELOPMENT MODE FLAG ─────────────────────────────────────────
// Single source of truth for gating developer-only UI and endpoints.
//
// Production (NODE_ENV=production on a real/production deploy) is ALWAYS
// closed, even if NEXT_PUBLIC_USE_MOCK_API is accidentally set to "true".
// Preview / branch deploys may enable tools only when they are not the
// production context.

export function isProductionRuntime(): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  if (process.env.CONTEXT === "deploy-preview" || process.env.CONTEXT === "branch-deploy") {
    return false;
  }
  if (process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "development") {
    return false;
  }
  return true;
}

export function isDevToolsEnabled(): boolean {
  if (isProductionRuntime()) return false;
  return process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_USE_MOCK_API === "true";
}

export const DEV_TOOLS_ENABLED: boolean = isDevToolsEnabled();
