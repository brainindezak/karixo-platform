import { test, expect } from "@playwright/test";
import { TEST_USERS, E2E_OTP, loginViaDevLogin } from "./helpers/dev-login";

// ─── AUTH FLOW (P4) ────────────────────────────────────────────────────────
// The OTP login journey is the single most incident-prone flow in this app
// (a production deploy once echoed OTPs in a way that bypassed verification).
// This spec drives the REAL login UI: phone → OTP request → code entry
// (wrong code rejected, correct code accepted) → role-based landing.
//
// Only chromium runs this spec: the OTP endpoints are rate-limited (3
// requests / 2 min per phone) and the flow is browser-agnostic — running it
// once keeps the matrix deterministic. It must NOT run in real production
// (the dev OTP path 403s there by design — that is the fail-closed gate).

test.describe("auth flow", () => {
  // OTP challenges are single-active per phone (a new request consumes the
  // previous one), and both tests below use the client phone — with
  // fullyParallel the two tests would invalidate each other's challenge.
  // Run them serially so request→verify completes before the next test.
  test.describe.configure({ mode: "serial" });

  test.skip(({ browserName }) => browserName !== "chromium", "OTP flow runs once (chromium) to respect OTP rate limits");

  test("guest is redirected to login, then logs in via OTP and lands on the client dashboard", async ({ page }) => {
    // 1. Guest → protected client page → /login?next=...
    await page.goto("/client/dashboard");
    await expect(page).toHaveURL(/\/login\?next=/);
    await expect(page.getByRole("heading", { name: /ورود به حساب|تأیید کد/ })).toBeVisible();

    // 2. Enter the allowlisted dev phone and request the code.
    await page.getByPlaceholder("۰۹۱۲۳۴۵۶۷۸۹").fill(TEST_USERS.client.phone);
    await page.getByRole("button", { name: "دریافت کد تأیید" }).click();

    // 3. Wrong code first → visible inline error, still on the OTP step.
    //    (OtpInput auto-submits via onComplete once all six digits are set.)
    await expect(page.getByRole("group", { name: "کد تایید شش رقمی" })).toBeVisible();
    // The login page PRE-FILLS the fields with the dev OTP (_dev_otp) on a
    // successful request; without clearing first, each fill() re-triggers
    // onComplete with a partial code (e.g. "003770") and burns challenge
    // attempts. Clear all six before typing a code.
    const fillCode = async (code: string) => {
      for (let i = 0; i < 6; i++) {
        await page.getByLabel(`رقم ${i + 1} کد تأیید`).fill("");
      }
      for (let i = 0; i < 6; i++) {
        await page.getByLabel(`رقم ${i + 1} کد تأیید`).fill(code[i]);
      }
    };
    await fillCode("000000");
    // Next.js injects a framework route-announcer <div role="alert"> on every
    // page, so scope the assertion to the real inline error element.
    await expect(page.locator('p[role="alert"]')).toContainText("کد وارد شده نامعتبر است");

    // 4. Correct dev OTP (auto-offered for allowlisted phones in dev) → dashboard.
    await fillCode(E2E_OTP);
    await expect(page).toHaveURL(/\/client\/dashboard/, { timeout: 20_000 });
    await expect(page).toHaveTitle(/پنل مشتری|کاریکسو/);
  });

  test("client visiting the admin area is blocked from it", async ({ request, page }) => {
    // Login via the API (same session cookie), then hit /admin/dashboard.
    const req = await request.post("/api/auth/otp/request", { data: { phone: TEST_USERS.client.phone } });
    expect(req.ok()).toBeTruthy();
    const verify = await request.post("/api/auth/otp/verify", {
      data: { phone: TEST_USERS.client.phone, code: E2E_OTP },
    });
    expect(verify.ok()).toBeTruthy();
    const user = ((await verify.json()).data as { user: Record<string, unknown> }).user;

    const cookies = (await request.storageState()).cookies;
    await page.context().addCookies(cookies);
    // The session cookie is httpOnly; the client RouteGuard additionally reads
    // the UI identity from localStorage ("karixo_user") and bounces guests
    // without it — seed it before navigating, exactly like the login page does
    // after a successful OTP verify.
    await page.addInitScript((u) => {
      window.localStorage.setItem("karixo_user", JSON.stringify({ ...u, avatarUrl: null }));
    }, user);
    await page.goto("/admin/dashboard");
    // A logged-in client is NOT allowed in the admin area. The SERVER page
    // guard (requireServerPageRole) redirects wrong-role users to their own
    // dashboard — no client-only guard, no in-place panel, no admin bundle.
    await expect(page).toHaveURL(/\/client\/dashboard/);
    await expect(page).toHaveTitle(/پنل مشتری|کاریکسو/);
    await expect(page.locator("body")).not.toContainText("مرکز فرماندهی مدیریت");
  });
});

// Browser networking is disabled only for the first attempt; the second goes through the
// real built route and a fresh session database row.
test("logout stays on the account after a failed revocation and succeeds on retry", async ({ page, request }) => {
  const client = await loginViaDevLogin(request, TEST_USERS.client.phone);
  await page.context().addCookies((await client.storageState()).cookies);
  await page.goto("/");
  await page.evaluate(({ id, role }) => {
    localStorage.setItem("karixo_user", JSON.stringify({ id, role }));
    window.dispatchEvent(new Event("karixo:auth-change"));
  }, TEST_USERS.client);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/profile$/);
  const profileLogout = page.getByRole("button", { name: "خروج از حساب", exact: true }).last();
  await page.context().setOffline(true);
  try {
    await profileLogout.click();
    await expect(page.getByText("خروج از حساب تأیید نشد؛ دوباره تلاش کنید", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/profile$/);
  } finally { await page.context().setOffline(false); }
  expect((await page.request.get("/api/auth/session")).status()).toBe(200);
  await profileLogout.click();
  await expect(page).toHaveURL(/\/$/);
  expect((await page.request.get("/api/auth/session")).status()).toBe(401);
  expect((await client.get("/api/auth/session")).status(), "the original token is also revoked in the database").toBe(401);
});
