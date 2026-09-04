import { test, expect, type Page } from "@playwright/test";

// ─── KARIXO HERO — igloo-style scroll-driven cinematic (E2E) ────────────────
// Real-browser verification of the landing hero. The hero is a tall pinned
// section: scrolling flies a 3D camera through the network while narrative
// beats cross-fade. We assert it renders, is interactive, upgrades to WebGL
// when available (else shows the poster), advances on scroll, exposes working
// CTAs, and never throws in the console.
//
// Requires the standard P4 stack: `npm run build:e2e` + `npm run test:e2e`.
// No auth / DB seeding needed — the hero is public and data-independent.

async function dismissCookies(page: Page) {
  await page.getByRole("button", { name: "فقط ضروری" }).click({ timeout: 3000 }).catch(() => {});
}

test.describe("Landing hero — cinematic fly-through", () => {
  test("renders hero with heading, CTAs and scroll hint", async ({ page }) => {
    await page.goto("/");
    await dismissCookies(page);

    // Accessible section landmark.
    const hero = page.getByRole("region", { name: /کاریکسو — بازار آنلاین خدمات ایران/ });
    await expect(hero).toBeVisible();

    // First narrative beat + persistent CTAs.
    await expect(
      page.getByRole("heading", { name: "هر کاری، متخصص خودش را دارد" })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /مشاهده بازار خدمات/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "ثبت رایگان پروژه" })).toBeVisible();

    // Trust stat is present.
    await expect(page.getByText("متخصص احراز هویت‌شده").first()).toBeVisible();
  });

  test("mounts a WebGL canvas OR a static poster (never blank)", async ({ page }) => {
    await page.goto("/");
    await dismissCookies(page);

    // Give the code-split scene a moment to attach.
    await page.waitForTimeout(2500);

    const hero = page.getByRole("region", {
      name: /کاریکسو — بازار آنلاین خدمات ایران/,
    });
    await expect(hero).toBeVisible();

    // Either the 3D <canvas> mounted, or the poster logo is shown as fallback.
    const canvas = hero.locator("canvas");
    const posterLogo = hero.getByRole("img", { name: "کاریکسو" });
    const canvasCount = await canvas.count();
    if (canvasCount > 0) {
      await expect(canvas.first()).toBeVisible();
      // Canvas must have real pixel dimensions (WebGL actually sized).
      const box = await canvas.first().boundingBox();
      expect(box?.width ?? 0).toBeGreaterThan(200);
      expect(box?.height ?? 0).toBeGreaterThan(200);
    } else {
      await expect(posterLogo).toBeVisible();
    }
  });

  test("scrolling advances the narrative beats (fly-through)", async ({ page }) => {
    await page.goto("/");
    await dismissCookies(page);

    // Beat 1 heading.
    await expect(
      page.getByRole("heading", { name: "هر کاری، متخصص خودش را دارد" })
    ).toBeVisible();

    // Scroll roughly to the middle of the tall (360vh) hero track and let the
    // scroll-linked state settle — a later beat must replace the first.
    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 1.6));
    await page.waitForTimeout(900);

    await expect(
      page.getByRole("heading", { name: /پرداخت محافظت‌شده|بیش از ۱۰۰۰ متخصص/ })
    ).toBeVisible();

    // Scroll near the end → the market/closing beat.
    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 3.0));
    await page.waitForTimeout(900);
    await expect(
      page.getByRole("heading", {
        name: /از تاسیسات و ساختمان تا دیجیتال و زیبایی|پرداخت محافظت‌شده/,
      })
    ).toBeVisible();
  });

  test("primary CTA navigates to the marketplace", async ({ page }) => {
    await page.goto("/");
    await dismissCookies(page);
    await page.getByRole("link", { name: /مشاهده بازار خدمات/ }).click();
    await expect(page).toHaveURL(/\/explore/);
  });

  test("hero renders without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    await dismissCookies(page);
    await page.waitForTimeout(2500);
    // Scroll through the whole flight to exercise the render loop + camera path.
    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 3.2));
    await page.waitForTimeout(900);

    // Ignore benign third-party / network noise; fail on app/runtime errors.
    const fatal = errors.filter(
      (e) =>
        !/favicon|analytics|Failed to load resource|net::ERR|explore\/specialists|WebGL context|THREE\.WebGLRenderer: Context/i.test(
          e
        )
    );
    expect(fatal, `console errors:\n${fatal.join("\n")}`).toEqual([]);
  });
});
