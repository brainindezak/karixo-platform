import { defineConfig, devices } from "@playwright/test";

// ─── KARIXO PLAYWRIGHT E2E CONFIG (P4) ─────────────────────────────────────
// Real browser journeys against the BUILT app (`next start`) + the real API +
// a real seeded PostgreSQL database. No MSW: the point is the real stack.
//
// Runtime requirements (dev + CI):
//   1. `npm run build:e2e`  — builds with CONTEXT=deploy-preview +
//      NEXT_PUBLIC_USE_MOCK_API=true so the dev-only OTP path and the mock
//      payment gateway are enabled at runtime (fail-closed elsewhere).
//   2. A seeded test database at DATABASE_URL (migrations + `npm run seed`).
//   3. `npm run test:e2e` — starts `next start` on port 3100 (or reuses an
//      already-running instance locally).
//
// The specs themselves never touch production credentials. Login uses the
// dev-only OTP/dev-login paths which are hard-blocked when
// `isProductionRuntime()` is true (real production always fails closed).

// NOTE: must be `localhost`, not `127.0.0.1` — the session cookie is `Secure`
// in production-mode `next start`, and Playwright 1.62's API cookie jar only
// exempts `localhost` (not loopback IPs) from the Secure-over-HTTP rule.
// Chrome treats http://localhost as a trustworthy origin, so the browser
// sends the cookie too. Set E2E_BASE_URL to override (e.g. a tunnel host).
const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:3100";

export default defineConfig({
  testDir: "./e2e",
  // Specs are independent (each creates its own unique request flow via the
  // seed helpers), so full parallelism is safe across projects and shards.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 4 : 2,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]]
    : "list",

  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // Sandbox-only: PLAYWRIGHT_NO_VIDEO skips ffmpeg-dependent video capture
    // when the CDN ffmpeg binary is unavailable. Unset → default behaviour.
    video: process.env.PLAYWRIGHT_NO_VIDEO ? "off" : "retain-on-failure",
    // Sandbox-only escape hatch: some CI sandboxes block the Playwright CDN
    // browser download. Setting PLAYWRIGHT_EXECUTABLE_PATH lets the runner
    // point Playwright at a locally-provided chromium (e.g. @sparticuz/chromium
    // extracted via `npm i --no-save @sparticuz/chromium`). Unset → default
    // browser registry behaviour, identical to CI.
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
      ? {
          launchOptions: {
            executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
            args: [
              "--no-sandbox",
              "--disable-setuid-sandbox",
              "--disable-dev-shm-usage",
              "--disable-gpu",
              "--no-zygote",
            ],
          },
        }
      : {}),
  },

  // Cross-browser: chromium is the primary gate; firefox/webkit extend the
  // matrix. CI installs all three via `npx playwright install --with-deps`.
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],

  webServer: {
    // The app must have been built with the E2E env first (`npm run build:e2e`).
    command: "npm run start:e2e",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
