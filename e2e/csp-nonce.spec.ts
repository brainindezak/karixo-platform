import { expect, test } from "@playwright/test";

/**
 * Exercise the production nonce chain in a real browser. A response can have a
 * plausible CSP header and still be broken if prerendered HTML contains stale
 * or missing nonces, so this checks the delivered document and then proves the
 * Next.js client router hydrated by completing an in-app navigation.
 */
test("public HTML nonce matches CSP, scripts execute, and client navigation has no CSP violations", async ({ page }) => {
  const cspViolations: string[] = [];
  page.on("console", (message) => {
    if (/content security policy|refused to (?:execute|load)|violates the following/i.test(message.text())) {
      cspViolations.push(message.text());
    }
  });

  // The response's external assets (for example fonts) can remain pending in
  // WebKit even though the document and hydrated app are ready. The assertions
  // below explicitly wait for the UI and client navigation they exercise.
  const response = await page.goto("/about", { waitUntil: "domcontentloaded" });
  expect(response, "the public page should return a document response").not.toBeNull();
  expect(response!.status()).toBe(200);

  const policy = response!.headers()["content-security-policy"];
  expect(policy, "the document response should carry its CSP").toBeTruthy();
  const nonceMatch = policy.match(/(?:^|;)\s*script-src\s+[^;]*'nonce-([^']+)'/);
  expect(nonceMatch, "the script-src directive should include a nonce").not.toBeNull();
  const responseNonce = nonceMatch![1];
  expect(response!.headers()["cache-control"]).toMatch(/private/);
  expect(response!.headers()["cache-control"]).toMatch(/no-store/);

  // A second identical URL must not receive a shared/stale HTML nonce.
  const secondResponse = await page.request.get("/about");
  expect(secondResponse.status()).toBe(200);
  const secondNonce = secondResponse.headers()["content-security-policy"]?.match(/'nonce-([^']+)'/)?.[1];
  expect(secondNonce).toBeTruthy();
  expect(secondNonce).not.toBe(responseNonce);

  const scripts = await page.locator("script").evaluateAll((nodes) =>
    nodes.map((node) => {
      const script = node as HTMLScriptElement;
      return { nonce: script.nonce, src: script.src, type: script.type, text: script.textContent ?? "" };
    }),
  );
  expect(scripts.length, "the HTML should contain executable framework scripts").toBeGreaterThan(0);
  for (const script of scripts) {
    // JSON-LD is not executable, but it still carries the request nonce as a
    // defense-in-depth consistency check. External scripts must be trusted too.
    expect(script.nonce, `script nonce mismatch: ${script.src || script.type || "inline"}`).toBe(responseNonce);
  }
  expect(scripts.some((script) => script.src && script.src.includes("/_next/static/"))).toBe(true);

  await expect(page.getByRole("heading", { name: "دربارهٔ کاریکسو" })).toBeVisible();
  // The App Router installs its live announcer from an effect after hydration.
  // Wait for that marker so a slow-but-valid script load is not mistaken for a
  // broken client transition.
  await page.locator("next-route-announcer").waitFor({ state: "attached" });
  let documentRequests = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documentRequests++;
  });
  await page.getByRole("link", { name: "قوانین، پرداخت و تسویه", exact: true }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { name: "شرایط، قوانین و ضوابط کاریکسو" })).toBeVisible();
  expect(documentRequests, "the navigation should be handled by the hydrated app router").toBe(0);
  expect(cspViolations, "the browser must not report CSP violations").toEqual([]);
});
