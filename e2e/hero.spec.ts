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
    await expect(hero.getByText("فهرست متخصصان فعال و احراز هویت‌شده")).toBeVisible();
  });

  test("always shows an accessible poster if WebGL is unavailable", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "WebGL2RenderingContext", { value: undefined });
    });
    await page.goto("/");
    const hero = page.getByRole("region", { name: /کاریکسو — بازار آنلاین خدمات ایران/ });
    await expect(hero.getByRole("img", { name: "کاریکسو" })).toBeVisible();
    await expect(hero.locator("canvas")).toHaveCount(0);
  });

  test("reduced motion keeps the opening hero compact and never creates a GPU context", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const hero = page.getByRole("region", { name: /کاریکسو — بازار آنلاین خدمات ایران/ });
    await expect(hero.getByRole("heading")).toHaveText("هر کاری، متخصص خودش را دارد");
    await expect(hero.getByText("برای پرواز در شبکه، اسکرول کنید")).toBeHidden();
    await expect(hero.locator("canvas")).toHaveCount(0);
    const track = await hero.evaluate((stage) => stage.parentElement!.offsetHeight / innerHeight);
    expect(track).toBeLessThan(1.2);
  });

  test("WebGL scroll draws on demand, releases off-screen and restores a fresh canvas", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium" || process.env.KARIXO_HERO_SOFTWARE_WEBGL !== "1", "requires explicit software GPU fixture");
    await page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { value: function (this: HTMLCanvasElement, type: string, attrs?: object) {
        return Reflect.apply(get, this, [type, type === "webgl2" ? { ...attrs, failIfMajorPerformanceCaveat: false } : attrs]);
      } });
      const proto = WebGL2RenderingContext.prototype;
      for (const name of ["drawArrays", "drawElements"] as const) {
        const draw = proto[name];
        Object.defineProperty(proto, name, { value: function (this: WebGL2RenderingContext, ...args: number[]) {
          if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest("[data-hero-renderer]")) {
            this.canvas.dataset.draws = String(Number(this.canvas.dataset.draws ?? 0) + 1);
          }
          return Reflect.apply(draw, this, args);
        } });
      }
    });
    await page.goto("/");
    const hero = page.getByRole("region", { name: /کاریکسو — بازار آنلاین خدمات ایران/ });
    const canvas = hero.locator("canvas");
    const host = hero.locator("[data-hero-renderer]");
    await expect(host).toHaveAttribute("data-hero-renderer", "ready");
    const initial = Number(await canvas.getAttribute("data-draws"));
    expect(initial).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    expect(Number(await canvas.getAttribute("data-draws"))).toBe(initial);
    await page.evaluate(() => window.scrollTo({ top: innerHeight, behavior: "instant" }));
    await expect.poll(async () => Number(await canvas.getAttribute("data-draws"))).toBeGreaterThan(initial);
    await page.evaluate(() => window.scrollTo({ top: innerHeight * 4, behavior: "instant" }));
    await expect(canvas).toHaveCount(0);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect(host).toHaveAttribute("data-hero-renderer", "ready");
    await canvas.evaluate((element: HTMLCanvasElement) => element.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext());
    await expect(host).toHaveAttribute("data-hero-renderer", "poster");
    await expect(canvas).toHaveCount(0);
  });

  test("scrolling advances the narrative beats (fly-through)", async ({ page }) => {
    await page.goto("/");
    await dismissCookies(page);

    // Beat 1 heading.
    await expect(
      page.getByRole("heading", { name: "هر کاری، متخصص خودش را دارد" })
    ).toBeVisible();

    const hero = page.getByRole("region", { name: /کاریکسو — بازار آنلاین خدمات ایران/ });
    // Framer's start-start/end-end offsets span the track minus one viewport.
    const seek = (progress: number) => hero.evaluate((stage, fraction) => {
      const track = stage.parentElement!.getBoundingClientRect();
      window.scrollTo({ top: window.scrollY + track.top + (track.height - window.innerHeight) * fraction, behavior: "instant" });
    }, progress);
    await seek(0.37);
    await expect(hero.getByRole("heading", { name: "متخصصان احراز هویت‌شده" })).toBeVisible();
    await seek(0.64);
    await expect(hero.getByRole("heading", { name: "وضعیت مالی معامله قابل پیگیری است" })).toBeVisible();
    await seek(0.88);
    await expect(
      page.getByRole("heading", {
        name: "از تاسیسات و ساختمان تا دیجیتال و زیبایی",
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
