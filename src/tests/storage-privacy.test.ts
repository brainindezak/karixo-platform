// ─── KARIXO STORAGE PRIVACY SUITE ──────────────────────────────────────────
// Static + behavioral guards for the file storage privacy model:
//   - verification/KYC uploads (documents bucket) are NEVER public
//   - object keys are cryptographically random, not timestamp+userId
//   - the private broker endpoint validates keys, authorizes, and never
//     serves public buckets
//   - document submission endpoints only accept our own upload references

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bucketForFolder, bucketForKey } from "@/services/storage/storage-provider";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) {
    passed++;
    console.log(`✅ ${name}`);
  } else {
    failed++;
    console.log(`❌ ${name}`, extra ?? "");
  }
}

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

console.log("\n🔏 Karixo Storage Privacy Tests");
console.log("==================================================");

// ── 1. Bucket routing ────────────────────────────────────────────────────
check("verification folder maps to the documents bucket", bucketForFolder("verification") === "documents");
check("avatar folder maps to the avatars bucket", bucketForFolder("avatar") === "avatars");
check("unknown folder falls back to attachments", bucketForFolder("whatever") === "attachments");
check("bucketForKey derives from the first segment", bucketForKey("verification/abc.pdf") === "documents");

// ── 2. Upload route: private documents, random keys ─────────────────────
const uploadSrc = read("src/app/api/files/upload/route.ts");
check(
  "upload route computes privacy from the bucket (documents → private)",
  /isPrivate\s*=\s*bucket\s*===\s*"documents"/.test(uploadSrc)
);
check(
  "upload route never hardcodes public: true unconditionally",
  /public:\s*!isPrivate/.test(uploadSrc) && !/public:\s*true\s*,/.test(uploadSrc)
);
check(
  "object keys are cryptographically random (randomBytes)",
  /randomBytes\(16\)\.toString\("hex"\)/.test(uploadSrc)
);
check(
  "object keys no longer embed Date.now() + user id",
  !/Date\.now\(\)}_\$\{auth/.test(uploadSrc)
);
check(
  "private uploads return the broker URL, not a raw storage URL",
  uploadSrc.includes("/api/files/private?key=")
);

// ── 3. Private broker endpoint ───────────────────────────────────────────
const brokerSrc = read("src/app/api/files/private/route.ts");
check("broker requires an authenticated caller", brokerSrc.includes("requireCallerUser"));
check(
  "broker validates the key shape (anti path-traversal)",
  /\^\[a-z0-9_-\]\{1,40\}\\\//.test(brokerSrc)
);
check(
  "broker only serves the documents bucket",
  /bucket\s*!==\s*"documents"/.test(brokerSrc)
);
check(
  "broker checks ownership against verification_documents",
  brokerSrc.includes("verificationDocuments") && brokerSrc.includes("specialistProfiles.userId")
);
check(
  "broker requires staff verify permission for non-owners",
  brokerSrc.includes("admin.specialists.verify")
);
check(
  "broker issues short-lived signed URLs",
  /SIGNED_URL_TTL_SECONDS\s*=\s*\d+/.test(brokerSrc) && brokerSrc.includes("getSignedUrl")
);
check("broker responses are never cacheable", brokerSrc.includes("no-store"));

// ── 4. Document submission endpoints reject foreign URLs ────────────────
for (const p of [
  "src/app/api/specialists/me/documents/route.ts",
  "src/app/api/verification/submit/route.ts",
]) {
  const src = read(p);
  check(
    `${p} only accepts known-safe file references`,
    src.includes("/api/files/private?key=") && src.includes("isSafeRef")
  );
}

console.log("==================================================");
console.log(`📊 نتایج: ${passed} موفق، ${failed} ناموفق از ${passed + failed} تست`);
process.exit(failed > 0 ? 1 : 0);
