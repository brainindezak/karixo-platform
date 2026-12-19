import { test, expect } from "@playwright/test";

// ─── ORGANIZATIONAL LOGIN ENTRIES (username + password) ────────────────────
// The staff audiences authenticate with a username + password on their own
// address. These assertions are the browser-level half of the separation
// contract enforced by `src/core/auth/entries.ts` + the API routes:
//
//   • a staff entry NEVER accepts a phone number or an SMS code;
//   • the public entry never offers a passkey;
//   • a failed login is indistinguishable from an unknown username.
//
// Entry rendering and the account-oracle check use the real application API;
// the initial-TOTP request test intercepts only its response so it can inspect
// the exact payload without depending on a real staff account.

test.describe("staff login entries", () => {
  test("guest opening the admin area lands on the ADMIN entry", async ({ page }) => {
    await page.goto("/admin/dashboard");
    await expect(page).toHaveURL(/\/admin\/login\?next=/);
    await expect(page.getByRole("heading", { name: /ورود مدیران/ })).toBeVisible();
  });

  test("the admin entry renders the authenticator field immediately, alongside username and password", async ({ page }) => {
    await page.goto("/admin/login");

    await expect(page.getByLabel("نام کاربری سازمانی")).toBeVisible();
    const password = page.locator('input[autocomplete="current-password"]');
    await expect(password).toBeVisible();
    await expect(password).toHaveAccessibleName("رمز عبور");
    const totp = page.getByRole("group", { name: "کد احراز دومرحله‌ای ۶ رقمی" });
    await expect(totp).toBeVisible();
    await expect(totp.locator("input").first()).not.toBeFocused();

    // Staff still never use the public phone/SMS flow or a passkey login.
    await expect(page.getByPlaceholder("۰۹۱۲۳۴۵۶۷۸۹")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /کلید عبور/ })).toHaveCount(0);
  });

  test("initial staff login copy hydrates without a server/client text mismatch", async ({ page }) => {
    const hydrationErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && /Hydration failed|server rendered text didn't match/i.test(message.text())) {
        hydrationErrors.push(message.text());
      }
    });
    page.on("pageerror", (error) => {
      if (/Hydration failed|server rendered text didn't match/i.test(error.message)) hydrationErrors.push(error.message);
    });

    for (const [path, subtitle] of [
      ["/admin/login", "این ورودی مخصوص مدیران و کارکنان کاریکسو است"],
      ["/super-admin/login", "این ورودی فقط برای مدیر ارشد سامانه است"],
    ]) {
      await page.goto(path);
      await expect(page.getByText(subtitle, { exact: true })).toBeVisible();
      await expect(page.getByLabel("نام کاربری سازمانی")).toBeEnabled();
      await expect(page.getByRole("group", { name: "کد احراز دومرحله‌ای ۶ رقمی" })).toBeVisible();
    }

    expect(hydrationErrors).toEqual([]);
  });

  test("the eNamad seal has DOM-valid referrer policy attributes without React warnings", async ({ page }) => {
    const invalidPropertyWarnings: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && /Invalid DOM property `referrerpolicy`/i.test(message.text())) {
        invalidPropertyWarnings.push(message.text());
      }
    });

    await page.goto("/");
    const seal = page.getByRole("link", { name: /نماد اعتماد الکترونیکی/ });
    await expect(seal).toHaveAttribute("referrerpolicy", "origin");
    await expect(seal.locator("img")).toHaveAttribute("referrerpolicy", "origin");
    expect(invalidPropertyWarnings).toEqual([]);
  });

  test("the super-admin entry also renders TOTP before the first-factor request", async ({ page }) => {
    await page.goto("/super-admin/login");
    await expect(page.getByRole("group", { name: "کد احراز دومرحله‌ای ۶ رقمی" })).toBeVisible();
    await expect(page.getByLabel("نام کاربری سازمانی")).toBeVisible();
    await expect(page.locator('input[autocomplete="current-password"]')).toBeVisible();
  });

  test("the initial TOTP value is usable and sent with the first-factor request", async ({ page }) => {
    await page.route("**/api/auth/staff/login", async (route) => {
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({
          error: "TOTP_REQUIRED",
          reason: "totp_invalid",
          message: "کد احراز دومرحله‌ای نامعتبر است",
        }),
      });
    });
    await page.goto("/admin/login");

    const username = page.getByLabel("نام کاربری سازمانی");
    const password = page.locator('input[autocomplete="current-password"]');
    const totp = page.getByRole("group", { name: "کد احراز دومرحله‌ای ۶ رقمی" });
    const digits = totp.locator("input");
    await expect(username).toBeEnabled();
    await expect(digits.first()).toBeEnabled();

    await username.fill("admin-regression-user");
    await password.fill("Regression-Password-123!");
    for (const [index, digit] of ["1", "2", "3", "4", "5", "6"].entries()) {
      await digits.nth(index).fill(digit);
    }

    const [request] = await Promise.all([
      page.waitForRequest((item) =>
        new URL(item.url()).pathname === "/api/auth/staff/login" && item.method() === "POST"
      ),
      page.getByRole("button", { name: /ورود امن/ }).click(),
    ]);
    expect(request.postDataJSON()).toMatchObject({
      entry: "admin",
      username: "admin-regression-user",
      password: "Regression-Password-123!",
      totp: "123456",
    });

    // TOTP_REQUIRED activates the challenge flow and restores focus for correction.
    await expect(digits.first()).toBeFocused();
    await expect(totp).toBeVisible();
  });

  test("a wrong credential returns the same generic answer (no account oracle)", async ({ page }) => {
    await page.goto("/admin/login");

    const username = page.getByLabel("نام کاربری سازمانی");
    const password = page.locator('input[autocomplete="current-password"]');
    const submit = page.getByRole("button", { name: /ورود امن/ });
    // Disabled until React is hydrated; a fast engine can otherwise submit
    // the raw SSR form before client-side credential handling is installed.
    await expect(username).toBeEnabled();
    await username.fill("definitely-not-a-real-user");
    await password.fill("Wrong-Password-123!");
    const [response] = await Promise.all([
      page.waitForResponse((res) => new URL(res.url()).pathname === "/api/auth/staff/login" && res.request().method() === "POST"),
      submit.click(),
    ]);
    expect(response.status()).toBe(401);
    expect(await response.json()).toMatchObject({ error: "INVALID_CREDENTIALS" });
    await expect(page.locator('form p[role="alert"]')).toContainText("نام کاربری یا رمز عبور نادرست است");
    // Still on the entry — no session, no redirect into the panel.
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test("the public entry keeps phone + OTP and offers no passkey", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByPlaceholder("۰۹۱۲۳۴۵۶۷۸۹")).toBeVisible();
    await expect(page.getByRole("button", { name: /کلید عبور/ })).toHaveCount(0);
    await expect(page.getByLabel("نام کاربری سازمانی")).toHaveCount(0);
  });
});
