import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ALLOWED_UPLOAD_MIME_TYPES, MAX_UPLOAD_BYTES, MIN_UPLOAD_BYTES, validateUploadFile } from "@/services/storage/file-limits";

test("client upload contract accepts supported types at 5 MiB and rejects oversize/unsupported files", () => {
  assert.equal(MAX_UPLOAD_BYTES, 5 * 1024 * 1024);
  assert.equal(MIN_UPLOAD_BYTES, 12);
  for (const type of ALLOWED_UPLOAD_MIME_TYPES) {
    assert.equal(validateUploadFile({ type, size: MAX_UPLOAD_BYTES }), null, `${type} at the exact ceiling`);
    assert.match(validateUploadFile({ type, size: MAX_UPLOAD_BYTES + 1 }) ?? "", /۵ مگابایت/);
  }
  assert.match(validateUploadFile({ type: "image/svg+xml", size: 100 }) ?? "", /فقط تصویر/);
  assert.match(validateUploadFile({ type: "application/pdf", size: MIN_UPLOAD_BYTES - 1 }) ?? "", /خالی/);
});

test("service setup requires one primary service and keeps related subcategories optional and multi-select", () => {
  const page = readFileSync("src/app/specialist/services/page.tsx", "utf8");
  const selector = readFileSync("src/components/specialist/SpecialtySelector.tsx", "utf8");
  assert.match(page, /انتخاب یک خدمت اصلی/);
  assert.match(page, /صفر، یک یا چند زیرشاخهٔ مرتبط[\s\S]{0,100}خالی بودن زیرشاخه‌ها مانع ذخیره/);
  assert.match(page, /disabled=\{!primaryServiceId\}/,
    "delivery configuration cannot be submitted before the required primary service is selected");
  assert.match(selector, /زیرشاخه‌های مرتبط با خدمت اصلی \(اختیاری، چندانتخابی\)/);
  assert.match(selector, /خالی گذاشتن این بخش مانع ذخیره یا ادامهٔ ثبت‌نام نیست/,
    "an empty related-subcategory selection is explicitly allowed");
  assert.doesNotMatch(page, /SearchPicker|pickerGroups|specialtyOptions/,
    "delivery settings no longer expose a second service picker");
});

test("every upload ingress and S3 staging path references the shared maximum", () => {
  const uploadRoute = readFileSync("src/app/api/files/upload/route.ts", "utf8");
  const directRoute = readFileSync("src/app/api/files/direct/route.ts", "utf8");
  const provider = readFileSync("src/services/storage/arvan-s3.ts", "utf8");
  const scanner = readFileSync("src/services/storage/upload-scan.ts", "utf8");
  const kivMultipart = readFileSync("src/core/kiv/multipart.ts", "utf8");
  const kivRoute = readFileSync("src/app/api/specialists/me/identity-cases/[caseId]/artifacts/route.ts", "utf8");
  for (const [name, source] of Object.entries({ uploadRoute, directRoute, provider, scanner, kivMultipart })) {
    assert.match(source, /MAX_UPLOAD_BYTES/, `${name} uses shared maximum`);
  }
  assert.match(kivRoute, /MAX_KIV_FILE_BYTES/, "KIV endpoint applies the bounded parser's shared file maximum");
  assert.doesNotMatch(uploadRoute, /MAX_FILE_SIZE\s*=\s*10\s*\*/);
  assert.doesNotMatch(directRoute, /application\/pdf\s*\?\s*10/);
  assert.doesNotMatch(provider, /pdf.{0,30}\?\s*10/);
});
