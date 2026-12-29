import { expect, test } from "@playwright/test";
import { loginAsFixturePage } from "./helpers/isolated-auth";

// Regression: the merged «احراز هویت و صلاحیت خدمت» page must render its
// shell (heading, identity steps, documents/history box inline,
// personnel-photo upload, «آغاز ارائهٔ خدمت» CTA last) for a specialist
// even before activation finishes — it must
// never collapse into the old blank «داده‌ای یافت نشد» state, and the
// deleted competency/photos/resume sections must stay gone.
test("identity page renders heading, inline documents/history box, personnel-photo upload and start-service CTA last", async ({ page }) => {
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
  await expect(page.getByRole("heading", { name: /آغاز ارائهٔ خدمت/ })).toBeVisible({ timeout: 15_000 });

  // The end of the specialist cycle is the «آغاز ارائهٔ خدمت» section right
  // after identity: nothing after it (competency counters, photos, resume,
  // performance stayed deleted).
  const endState = await page.evaluate(() => {
    const identity = document.getElementById("identity");
    const startSection = document.getElementById("start-service-title")?.closest("section") ?? null;
    return {
      hasPhoto: !!identity?.querySelector("#personnel-photo-title"),
      startAfterIdentity: !!identity && identity.nextElementSibling === startSection,
      startIsLast: !!startSection && startSection.nextElementSibling === null,
    };
  });
  expect(endState.hasPhoto).toBe(true);
  expect(endState.startAfterIdentity).toBe(true);
  expect(endState.startIsLast).toBe(true);

  await expect(page.locator("body")).not.toContainText("داده‌ای یافت نشد");
  await expect(page.locator("body")).not.toContainText("شواهد تخصصی خدمات");
  await expect(page.locator("body")).not.toContainText("رزومه، معرفی و نمونه‌کارها");
});
