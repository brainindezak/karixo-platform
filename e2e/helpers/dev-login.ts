import type { APIRequestContext } from "@playwright/test";

// ─── KARIXO E2E TEST USERS (dev-only, allowlisted in devMode/testAccounts) ──
// These identities exist after `npm run seed` (src/db/seed-db.ts). The OTP
// challenge for allowlisted phones is fixed (E2E_OTP, default 603770) and is
// only issued when DEV_TOOLS_ENABLED — real production never returns it.

export const E2E_OTP: string = process.env.E2E_OTP || "603770";

// Must match playwright.config.ts. WebKit uses the isolated HTTPS fixture.
export const E2E_BASE_URL: string = process.env.E2E_BASE_URL || "http://localhost:3100";

export const E2E_LOOPBACK_TLS = process.env.KARIXO_E2E_ISOLATED === "1" && !!process.env.KARIXO_E2E_TLS_DIR && E2E_BASE_URL === "https://localhost:3443";

export const TEST_USERS = {
  admin: { phone: "09137347258", role: "super_admin", id: "usr_superadmin_dev" },
  specialist: { phone: "09012346778", role: "specialist", id: "usr_verified_specialist_dev" },
  client: { phone: "09135901481", role: "client", id: "usr_customer_dev" },
  support: { phone: "09939538941", role: "support_agent", id: "usr_support_dev" },
} as const;

export type TestUserKey = keyof typeof TEST_USERS;

/**
 * Authenticate through the REAL OTP flow (request + verify) and return the
 * cookie-bearing API context.
 *
 * Used by the auth spec (UI) and by seed helpers to obtain per-role API
 * contexts. dev-login is intentionally NOT used here so the OTP journey is
 * exercised end-to-end; helpers that need many fast logins use dev-login
 * directly (not rate-limited, still dev-gated).
 */
export async function loginViaOtp(
  request: APIRequestContext,
  phone: string,
  /** The login entry the account belongs to — see `@/core/auth/entries`. */
  entry: "public" | "admin" | "super-admin" | "moderator" | "finance" | "support" = "public"
): Promise<APIRequestContext> {
  const requestRes = await request.post("/api/auth/otp/request", { data: { phone } });
  if (!requestRes.ok()) {
    throw new Error(`OTP request failed for ${phone}: ${requestRes.status()} ${await requestRes.text()}`);
  }
  const verifyRes = await request.post("/api/auth/otp/verify", {
    data: { phone, code: E2E_OTP, entry },
  });
  if (!verifyRes.ok()) {
    throw new Error(`OTP verify failed for ${phone}: ${verifyRes.status()} ${await verifyRes.text()}`);
  }
  return request;
}

/**
 * Fast dev-only login (single request, no OTP rate-limit pressure). Gated by
 * DEV_TOOLS_ENABLED on the server; returns the cookie-bearing API context.
 */
export async function loginViaDevLogin(request: APIRequestContext, phone: string): Promise<APIRequestContext> {
  const res = await request.post("/api/auth/dev-login", { data: { phone } });
  if (!res.ok()) {
    throw new Error(`dev-login failed for ${phone}: ${res.status()} ${await res.text()}`);
  }
  return request;
}

/**
 * Isolated dev-login for multi-role specs. `loginViaDevLogin` reuses the
 * shared `request` fixture cookie jar, so a second login OVERWRITES the first
 * role's cookie and every later "client" call actually runs as the specialist.
 * Use this for every role after the first so each role keeps its own session.
 * `playwright` is the Playwright test fixture (structurally typed to avoid a
 * hard dependency on playwright-core's type namespace).
 */
export async function loginViaDevLoginFresh(
  playwright: {
    request: {
      newContext(options?: { baseURL?: string; ignoreHTTPSErrors?: boolean }): Promise<APIRequestContext>;
    };
  },
  phone: string
): Promise<APIRequestContext> {
  const fresh = await playwright.request.newContext({ baseURL: E2E_BASE_URL, ignoreHTTPSErrors: E2E_LOOPBACK_TLS });
  return loginViaDevLogin(fresh, phone);
}

/** Attach the cookies of an authenticated API context to a browser context. */
export async function applyCookiesToBrowser(
  api: APIRequestContext,
  page: import("@playwright/test").Page
): Promise<void> {
  const state = await api.storageState();
  await page.context().addCookies(state.cookies);
}
