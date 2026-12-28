import { expect, test } from "@playwright/test";
import { loginAsFixturePage } from "./helpers/isolated-auth";

// Regression: the merged «احراز هویت و صلاحیت خدمت» page must render its
// shell (heading, identity steps, documents/history box, personnel-photo
// upload last) for a specialist even before activation finishes — it must
// never collapse into the old blank «داده‌ای یافت نشد» state, and the
// deleted competency/photos/resume sections must stay gone.
test("identity page renders heading, documents/history box and personnel-photo upload last", async ({ page }) => {
  const specialist = await loginAsFixturePage(page, "specialist");
  await page.addInitScript((user) => {
    window.localStorage.setItem("karixo_user", JSON.stringify({ ...user, avatarUrl: null }));
  }, specialist);

  const response = await page.goto("/specialist/trust#identity", { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);

  await expect(page.getByRole("heading", { name: /احراز هویت و صلاحیت خدمت/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#identity")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: /مدارک و مجوزها و سوابق کاری مستند/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: /عکس پرسنلی و تایید چهره/ })).toBeVisible({ timeout: 15_000 });

  // The personnel-photo upload is the end of the page: nothing after the
  // identity section (competency counters, photos, resume, performance).
  const photoIsLast = await page.evaluate(() => {
    const identity = document.getElementById("identity");
    return !!identity && !!identity.querySelector("#personnel-photo-title") &&
      identity.nextElementSibling === null;
  });
  expect(photoIsLast).toBe(true);

  await expect(page.locator("body")).not.toContainText("داده‌ای یافت نشد");
  await expect(page.locator("body")).not.toContainText("شواهد تخصصی خدمات");
  await expect(page.locator("body")).not.toContainText("رزومه، معرفی و نمونه‌کارها");
});
