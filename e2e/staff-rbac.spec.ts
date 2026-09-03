import { test, expect } from "@playwright/test";
import { TEST_USERS, loginViaDevLogin } from "./helpers/dev-login";

// ─── STAFF RBAC (P4) ───────────────────────────────────────────────────────
// Regression-proofs the authorization boundary: non-staff roles MUST get 403
// from staff-only APIs and MUST be blocked from the admin area in the browser
// (the in-place "دسترسی غیرمجاز" panel — the admin UI never renders); staff
// MUST get through. This is the guard that keeps the admin panel (and its
// financial actions) out of reach of clients and specialists.

const STAFF_ONLY_ENDPOINTS = [
  "/api/admin/finance",
  "/api/admin/users",
  "/api/admin/disputes",
  "/api/admin/dashboard",
];

test.describe("staff RBAC", () => {
  test("client and specialist are blocked from every staff-only API", async ({ request }) => {
    for (const phone of [TEST_USERS.client.phone, TEST_USERS.specialist.phone]) {
      const api = await loginViaDevLogin(request, phone);
      for (const endpoint of STAFF_ONLY_ENDPOINTS) {
        const res = await api.get(endpoint);
        expect(res.status(), `${phone} → ${endpoint}`).toBe(403);
      }
    }
  });

  test("admin (super_admin) is allowed into staff APIs", async ({ request }) => {
    const admin = await loginViaDevLogin(request, TEST_USERS.admin.phone);
    for (const endpoint of STAFF_ONLY_ENDPOINTS) {
      const res = await admin.get(endpoint);
      expect(res.ok(), `${endpoint}`).toBeTruthy();
    }
  });

  test("client is blocked from the admin area in the browser", async ({ request, page }) => {
    const res = await request.post("/api/auth/dev-login", { data: { phone: TEST_USERS.client.phone } });
    expect(res.ok()).toBeTruthy();
    const user = ((await res.json()).data as { user: Record<string, unknown> }).user;
    const cookies = (await request.storageState()).cookies;
    await page.context().addCookies(cookies);
    // The session cookie is httpOnly; the client RouteGuard additionally reads
    // the UI identity from localStorage ("karixo_user") and bounces guests
    // without it — seed it before navigating (same as the login page does).
    await page.addInitScript((u) => {
      window.localStorage.setItem("karixo_user", JSON.stringify({ ...u, avatarUrl: null }));
    }, user);
    await page.goto("/admin/dashboard");
    // A logged-in client is NOT allowed in the admin area. The app's guard
    // (RouteGuard/AdminGuard) renders the in-place "دسترسی غیرمجاز" panel —
    // the admin UI never renders. There is no URL redirect for wrong-role
    // users, so assert the denial is shown.
    await expect(page.getByRole("heading", { name: "دسترسی غیرمجاز" })).toBeVisible();
  });

  test("guest is sent to login when opening the admin area", async ({ page }) => {
    await page.goto("/admin/dashboard");
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});
