import { test, expect } from "@playwright/test";
import { E2E_BASE_URL, fixtureIdentity, loginViaFixtureFresh } from "./helpers/isolated-auth";
import { stepUpAsStaff } from "./helpers/seed";

function localDateTimeAfter(minutes: number): string {
  const date = new Date(Date.now() + minutes * 60_000);
  date.setSeconds(0, 0);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

test("commission benefit policy UI enforces session-bound step-up before append-only publication", async ({ page, playwright }) => {
  test.setTimeout(180_000); // TOTP is single-use per time step across parallel browser specs.
  test.skip(process.env.KARIXO_E2E_ISOLATED !== "1", "requires the disposable isolated database and TOTP fixture");
  test.skip(new URL(E2E_BASE_URL).hostname !== "localhost", "uses only the local isolated browser fixture");

  const admin = await loginViaFixtureFresh(playwright, "admin");
  const identity = fixtureIdentity("admin");
  await page.context().addCookies((await admin.storageState()).cookies);
  await page.addInitScript((user) => {
    window.localStorage.setItem("karixo_user", JSON.stringify({ ...user, avatarUrl: null }));
  }, identity);

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/admin/finance/first-contract-benefit");
  await expect(page.getByRole("heading", { name: "سهمیهٔ اولین قرارداد رایگان" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /تاریخچهٔ نسخه‌ها/ })).toBeVisible();

  const versionName = `isolated-e2e-${Date.now()}`;
  const reason = "Isolated browser regression for supervised policy publication";
  const effectiveFrom = localDateTimeAfter(60);
  await page.getByLabel("نام نسخه").fill(versionName);
  await page.getByLabel("فعال‌بودن کمپین از زمان مؤثر").uncheck();
  await page.getByLabel(/شروع اعتبار/).fill(effectiveFrom);
  await page.getByLabel(/دلیل تغییر/).fill(reason);

  const deniedRequest = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/admin/finance/first-contract-benefit" &&
    response.request().method() === "POST");
  await page.getByRole("button", { name: "ثبت append-only نسخه" }).click();
  const denied = await deniedRequest;
  expect(denied.status()).toBe(403);
  expect(await denied.json()).toMatchObject({ error: "STEP_UP_REQUIRED" });
  await expect(page.locator('p[role="alert"]').filter({ hasText: "احراز مجدد دومرحله‌ای حساب لازم است" })).toBeVisible();

  // This is the real authenticated TOTP endpoint and the same session token
  // used by the page. The server-bound assurance is not a client-side flag.
  await stepUpAsStaff(admin);
  const publishedRequest = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/admin/finance/first-contract-benefit" &&
    response.request().method() === "POST");
  await page.getByRole("button", { name: "ثبت append-only نسخه" }).click();
  const published = await publishedRequest;
  expect(published.status()).toBe(201);
  const publishedBody = await published.json();
  expect(publishedBody).toMatchObject({ success: true, data: { version: expect.any(Number) } });
  await expect(page.getByText(versionName, { exact: false })).toBeVisible();
  await expect(page.getByText(reason, { exact: false })).toBeVisible();

  const history = await admin.get("/api/admin/finance/first-contract-benefit");
  expect(history.status()).toBe(200);
  const policy = (await history.json()).data.find((row: { version: number }) => row.version === publishedBody.data.version);
  expect(policy).toMatchObject({
    name: versionName,
    enabled: false,
    changeReason: reason,
    createdBy: identity.id,
  });
  expect(new Date(policy.effectiveFrom).getTime()).toBeGreaterThan(Date.now() + 30 * 60_000);
  expect(pageErrors).toEqual([]);
});
