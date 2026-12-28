import { expect, test } from "@playwright/test";
import { loginAsFixturePage } from "./helpers/isolated-auth";

// Regression: the merged «احراز هویت و صلاحیت خدمت» page must render its
// shell (heading, identity inquiries, competency section) for a specialist
// even before activation finishes — it must never collapse into the old
// blank «داده‌ای یافت نشد» state when one payload is unavailable.
test("merged identity page renders heading and competency section for a specialist", async ({ page }) => {
  const specialist = await loginAsFixturePage(page, "specialist");
  await page.addInitScript((user) => {
    window.localStorage.setItem("karixo_user", JSON.stringify({ ...user, avatarUrl: null }));
  }, specialist);

  const response = await page.goto("/specialist/trust#competency", { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);

  await expect(page.getByRole("heading", { name: /احراز هویت و صلاحیت خدمت/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#competency")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#identity")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("body")).not.toContainText("داده‌ای یافت نشد");
});
