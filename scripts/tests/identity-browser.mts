import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { setTimeout } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { Pool } from "pg";
import { SESSION_COOKIE } from "@/app/api/_lib/session-cookie";

const socket = process.env.IDENTITY_FIXTURE_SOCKET;
const dsn = `postgresql://identity_test@localhost/postgres?host=${socket}`;
if (!socket || !/^\/tmp\/karixo-identity-fixture\.[a-z0-9]+\/sock$/i.test(socket) || process.env.DATABASE_URL !== dsn) throw new Error("ISOLATED_IDENTITY_FIXTURE_REQUIRED");
const pool = new Pool({ host: socket, user: "identity_test", database: "postgres" });
const free = createServer();
await new Promise<void>((resolve, reject) => { free.once("error", reject); free.listen(0, "127.0.0.1", resolve); });
const address = free.address();
assert.ok(address && typeof address !== "string");
await new Promise<void>((resolve) => free.close(() => resolve()));
const origin = `http://127.0.0.1:${address.port}`;
const user = "identity-browser-fixture";
const token = `${randomUUID()}-${randomUUID()}`;
const key = "b7".repeat(32);
try {
  await pool.query(readFileSync("drizzle/pending/0053_identity_pilot.sql", "utf8"));
  await pool.query(readFileSync("drizzle/pending/0054_identity_assurance.sql", "utf8"));
  await pool.query("INSERT INTO users(id,phone,role,is_verified) VALUES($1,'09000000906','client',true)", [user]);
  await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$1,$2,now()+interval '1 hour')", [user, createHash("sha256").update(token).digest("hex")]);
  const proc = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(address.port)], {
    stdio: "inherit", env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "production", CONTEXT: "deploy-preview", NEXT_TELEMETRY_DISABLED: "1",
      DATABASE_URL: dsn, DATABASE_SSL: "false", KARIXO_IDENTITY_PILOT: "isolated-staging", IDENTITY_STAGING_USER_IDS: user, IDENTITY_HMAC_KEY: key },
  });
  try {
    let ready = false;
    for (let i = 0; i < 80 && proc.exitCode === null && !ready; i++) {
      try { ready = (await fetch(`${origin}/robots.txt`, { signal: AbortSignal.timeout(500) })).ok; }
      catch { await setTimeout(250); }
    }
    assert.ok(ready, "isolated server did not start");
    const withoutSession = await fetch(`${origin}/identity-verification`);
    assert.equal(withoutSession.status, 404);
    assert.match(withoutSession.headers.get("x-robots-tag") ?? "", /noindex/);
    const browser = await chromium.launch({ executablePath: process.env.IDENTITY_TEST_CHROMIUM || undefined });
    try {
      const context = await browser.newContext({ serviceWorkers: "block" });
      await context.route("**/*", (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      await context.addCookies([{ url: origin, name: SESSION_COOKIE, value: token, httpOnly: true, sameSite: "Lax" }]);
      const page = await context.newPage();
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 850 });
        const result = await page.goto(`${origin}/identity-verification`);
        assert.equal(result?.status(), 200);
        const status = page.getByText("دسترسی آزمایشی به سرویس استعلام هنوز فعال نیست.");
        await status.waitFor();
        assert.equal(await page.getByRole("heading", { name: "احراز هویت کاریکسو", exact: true }).count(), 1);
        assert.equal(await page.locator("main[dir=rtl]").count(), 1);
        assert.equal(await page.locator("input[name=nationalCode]").count(), 0);
        await page.getByRole("heading", {name:"پرونده‌های تخصصی، ویدئو و تسویه"}).waitFor();
        const sub = await page.request.get(`${origin}/api/identity/assurance`);
        assert.equal(sub.status(),200);
        assert.match(sub.headers()["cache-control"], /no-store/);
        const scoped = await sub.json();
        assert.deepEqual(scoped.cases,[]);
        assert.equal(scoped.availability.video,false);
        assert.equal(scoped.availability.business,false);
        const size = await page.evaluate(() => ({ body: document.documentElement.scrollWidth, viewport: innerWidth }));
        assert.ok(size.body <= size.viewport + 1, JSON.stringify(size));
        await page.getByRole("button", { name: "به‌روزرسانی وضعیت" }).click();
        await status.waitFor();
        console.log(`Identity pilot rendered correctly at ${width}px with live providers disabled`);
      }
      assert.equal((await page.goto(`${origin}/identity-verification/review`))?.status(), 404);
    } finally { await browser.close(); }
  } finally {
    proc.kill("SIGTERM");
    await new Promise<void>((resolve) => { if (proc.exitCode !== null || proc.signalCode !== null) resolve(); else proc.once("exit", () => resolve()); });
  }
} finally { await pool.end(); }
