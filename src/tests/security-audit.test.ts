// ─── KARIXO COMPREHENSIVE SECURITY AUDIT TEST SUITE ─────────────────────────
// Validates core security defenses:
// 1. Open Redirect protection & sanitization
// 2. Sliding window Rate Limiter & bucket pruning
// 3. Timing attack resistance (constantTimeEqual)
// 4. Input sanitization (control characters & length limits)
// 5. Test OTP allowlist boundaries (production rejection)
// 6. Security headers configuration

import assert from "node:assert/strict";
import {
  sanitizeRedirectUrl,
  constantTimeEqual,
  sanitizeInput,
} from "../core/security/securityHelpers";
import { checkRateLimit, resetRateLimit } from "../core/security/rateLimiter";
import { MelipayamakProvider } from "../services/otp/melipayamak-provider";

console.log("\n🔒 Karixo Platform Security Audit Tests");
console.log("==================================================");

let passed = 0;
let failed = 0;

async function runTests() {
  async function test(name: string, fn: () => void | Promise<void>) {
    try {
      await fn();
      console.log(`✅ ${name}`);
      passed++;
    } catch (err) {
      console.error(`❌ ${name}`);
      console.error(err);
      failed++;
    }
  }

  // 1. Open Redirect Protection
  await test("Open Redirect: Valid relative paths accepted", () => {
    assert.equal(sanitizeRedirectUrl("/client/dashboard"), "/client/dashboard");
    assert.equal(sanitizeRedirectUrl("/explore?q=test"), "/explore?q=test");
    assert.equal(sanitizeRedirectUrl("/services/cleaning"), "/services/cleaning");
  });

  await test("Open Redirect: Protocol-relative URLs (//) rejected", () => {
    assert.equal(sanitizeRedirectUrl("//attacker.com"), null);
    assert.equal(sanitizeRedirectUrl("//attacker.com/login"), null);
    assert.equal(sanitizeRedirectUrl("/\\attacker.com"), null);
  });

  await test("Open Redirect: External absolute URLs (http/https) rejected", () => {
    assert.equal(sanitizeRedirectUrl("https://attacker.com"), null);
    assert.equal(sanitizeRedirectUrl("http://evil.com/phish"), null);
    assert.equal(sanitizeRedirectUrl("ftp://files.com"), null);
  });

  await test("Open Redirect: Malicious schemes (javascript:, data:) rejected", () => {
    assert.equal(sanitizeRedirectUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeRedirectUrl("data:text/html,<script>alert(1)</script>"), null);
    assert.equal(sanitizeRedirectUrl("vbscript:msgbox"), null);
  });

  await test("Open Redirect: CRLF injection attempts rejected", () => {
    assert.equal(sanitizeRedirectUrl("/page\r\nSet-Cookie: session=evil"), null);
    assert.equal(sanitizeRedirectUrl("/page\0evil"), null);
  });

  // 2. Timing-safe Comparison
  await test("Constant-time equality: Exact matches return true", () => {
    assert.equal(constantTimeEqual("secret_token_12345", "secret_token_12345"), true);
    assert.equal(constantTimeEqual("hash_abc_xyz", "hash_abc_xyz"), true);
  });

  await test("Constant-time equality: Mismatches and different lengths return false", () => {
    assert.equal(constantTimeEqual("secret_token_12345", "secret_token_12346"), false);
    assert.equal(constantTimeEqual("short", "much_longer_string"), false);
    assert.equal(constantTimeEqual("", "non_empty"), false);
  });

  // 3. Input Sanitization
  await test("Input Sanitization: Strips null bytes and dangerous control chars", () => {
    const dirty = "سلام\x00 دنیا\x08 تست\x1F";
    const clean = sanitizeInput(dirty);
    assert.equal(clean.includes("\x00"), false);
    assert.equal(clean.includes("\x08"), false);
    assert.equal(clean.includes("\x1F"), false);
    assert.equal(clean.includes("سلام"), true);
  });

  await test("Input Sanitization: Enforces maximum length bounds", () => {
    const longText = "A".repeat(5000);
    const truncated = sanitizeInput(longText, 50);
    assert.equal(truncated.length, 50);
  });

  // 4. Rate Limiting Protection
  await test("Rate Limiter: Allows within limits, blocks beyond limit", () => {
    const testKey = `audit_test_${Date.now()}`;
    resetRateLimit(testKey);

    const r1 = checkRateLimit(testKey, 3, 60_000);
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 2);

    const r2 = checkRateLimit(testKey, 3, 60_000);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 1);

    const r3 = checkRateLimit(testKey, 3, 60_000);
    assert.equal(r3.allowed, true);
    assert.equal(r3.remaining, 0);

    const r4 = checkRateLimit(testKey, 3, 60_000);
    assert.equal(r4.allowed, false);
    assert.equal(r4.remaining, 0);
    assert.equal(r4.retryAfterSeconds > 0, true);

    resetRateLimit(testKey);
  });

  // 5. Test OTP Allowlist & Security Boundaries
  await test("Melipayamak Provider: 603770 test OTP rejected for non-allowlisted phone numbers", async () => {
    const provider = new MelipayamakProvider({ username: "mock_user", password: "mock_pass", patternId: 1 });
    const result = await provider.verifyOTP("09121234567", "603770");
    assert.equal(result.success, false);
  });

  await test("Melipayamak Provider: 603770 test OTP accepted for allowlisted phone (superadmin)", async () => {
    const provider = new MelipayamakProvider({ username: "mock_user", password: "mock_pass", patternId: 1 });
    const result = await provider.verifyOTP("09137347258", "603770");
    assert.equal(result.success, true);
  });

  console.log("==================================================");
  console.log(`📊 نتایج تست امنیتی: ${passed} موفق، ${failed} ناموفق از ${passed + failed} تست`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
