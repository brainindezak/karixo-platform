import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  MAX_IMAGE_DECODE_BYTES,
  validateImageFileForProcessing,
} from "@/core/utils/image";

// ─── IMAGE PROCESSING + PROFILE SAVE CONTRACT ────────────────────────────────
// Live defects covered here:
// 1. processImage applied the 5MB STORAGE cap to the ORIGINAL picked file,
//    so every typical phone photo (5–15MB) was rejected before compression
//    could shrink it — specialist (and client) avatar/portfolio uploads
//    always failed on real devices while tiny test images passed.
// 2. uploadImageDetailed treated a failed DIRECT (presigned) upload as a
//    terminal error instead of falling back to the authoritative server
//    upload.
// 3. The specialist profile PATCH mapped every thrown error to
//    VALIDATION_ERROR «اطلاعات پروفایل معتبر نیست», including post-commit
//    derived-score refresh failures after the save had already landed.
// 4. The trust center's «سابقه کاری مستند» box deep-linked to the profile
//    bio anchor, but the profile had no experience section at all: the
//    years input and work-history editor existed only as unwired state.

const MB = 1024 * 1024;

test("originals above the 5MB storage cap are accepted for processing", () => {
  assert.equal(validateImageFileForProcessing({ size: 6 * MB, type: "image/jpeg" }), null);
  assert.equal(validateImageFileForProcessing({ size: 15 * MB, type: "image/png" }), null);
  assert.equal(validateImageFileForProcessing({ size: MAX_IMAGE_DECODE_BYTES, type: "image/webp" }), null);
});

test("decode-stage bombs and non-images keep precise Persian refusals", () => {
  assert.match(
    validateImageFileForProcessing({ size: MAX_IMAGE_DECODE_BYTES + 1, type: "image/jpeg" }) ?? "",
    /۳۰ مگابایت/,
  );
  assert.match(
    validateImageFileForProcessing({ size: 2 * MB, type: "image/heic" }) ?? "",
    /HEIC/,
  );
  assert.match(
    validateImageFileForProcessing({ size: 2 * MB, type: "application/pdf" }) ?? "",
    /فقط تصویر/,
  );
  assert.match(
    validateImageFileForProcessing({ size: 0, type: "image/jpeg" }) ?? "",
    /خالی/,
  );
});

test("direct-upload failure falls through to the server upload", () => {
  const source = readFileSync("src/core/utils/image.ts", "utf8");
  assert.ok(source.includes("if (direct) return { url: direct, message: null };"));
  assert.ok(
    !source.includes('message: "بارگذاری مستقیم تصویر انجام نشد'),
    "direct failure must not be terminal",
  );
});

test("profile PATCH never blames input for server faults", () => {
  const route = readFileSync("src/app/api/specialists/me/route.ts", "utf8");
  assert.ok(
    !route.includes('{ error: "VALIDATION_ERROR", message: "اطلاعات پروفایل معتبر نیست" }'),
    "catch-all must not mask internal errors as validation",
  );
  assert.ok(route.includes("PROFILE_UPDATE_FAILED"));
  assert.ok(route.includes("completion refresh failed (non-fatal)"));
  assert.ok(route.includes("save committed"));
});

test("experience documents and history live inline on the identity page (no profile redirect)", () => {
  const trust = readFileSync("src/app/specialist/trust/page.tsx", "utf8");
  assert.ok(!trust.includes('href="/specialist/profile#experience"'), "no profile redirect for experience");
  assert.ok(!trust.includes('href="/specialist/profile#documents"'), "no profile redirect for documents");
  assert.ok(trust.includes('id="experience"'), "identity page needs the experience anchor");
  assert.ok(trust.includes('id="documents"'), "identity page needs the documents anchor");
  assert.ok(trust.includes("EXPERIENCE_DOCUMENT_REQUIREMENT"));
  assert.ok(trust.includes('documentType: "experience"'));
  assert.ok(trust.includes("سال‌های تجربهٔ کاری"), "years input must be rendered");
  assert.ok(trust.includes("افزودن سابقهٔ کاری"), "work-history editor must be rendered");
  assert.ok(trust.includes('method: "PATCH"'), "history saves through the profile PATCH inline");

  const profile = readFileSync("src/app/specialist/profile/page.tsx", "utf8");
  assert.ok(!profile.includes('id="experience"'), "experience section moved off the profile page");
  assert.ok(!profile.includes('id="documents"'), "documents section moved off the profile page");
});
