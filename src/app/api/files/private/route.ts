import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { verificationDocuments, specialistProfiles } from "@/db/schema";
import { requireCallerUser } from "../../_lib/slice";
import { resolvePermissionsForUser } from "../../_lib/authorization";
import { storageService } from "@/services/storage/storage-service";
import { bucketForKey } from "@/services/storage/storage-provider";

// ─── KARIXO PRIVATE FILE ACCESS ────────────────────────────────────────────
// GET /api/files/private?key=documents/<random>.<ext>
//
// The `documents` bucket (verification/KYC material) is PRIVATE. Raw storage
// URLs are never exposed; every read goes through this endpoint, which:
//   1. authenticates the caller (session),
//   2. authorizes them — the file must belong to one of THEIR verification
//      documents, OR the caller must hold verification-review staff
//      permission,
//   3. redirects to a short-lived signed URL (5 minutes).
//
// IDOR is prevented twice over: keys are 128-bit random (unguessable) AND
// ownership is checked against the verification_documents table.

const SIGNED_URL_TTL_SECONDS = 300;

/** Only well-formed keys inside the private documents key-space are accepted. */
function isValidPrivateKey(key: string): boolean {
  // folder/<32 hex chars>.<ext> — no traversal, no nested paths beyond one
  // folder segment, extension allowlisted by the upload endpoint.
  return /^[a-z0-9_-]{1,40}\/[a-f0-9]{32}\.[a-z0-9]{2,5}$/i.test(key);
}

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const key = req.nextUrl.searchParams.get("key") ?? "";
  if (!isValidPrivateKey(key)) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "شناسه فایل معتبر نیست" },
      { status: 400 }
    );
  }

  const bucket = bucketForKey(key);
  if (bucket !== "documents") {
    // Public buckets are served by their public URLs — this endpoint only
    // brokers the private documents bucket.
    return NextResponse.json(
      { error: "NOT_FOUND", message: "فایل یافت نشد" },
      { status: 404 }
    );
  }

  const user = auth.callerUser.user;

  // ── Authorization ───────────────────────────────────────────────────
  let allowed = false;

  // Staff with verification review permission can open any KYC document.
  const perms = await resolvePermissionsForUser(user);
  if (perms.includes("*") || perms.includes("admin.specialists.verify")) {
    allowed = true;
  }

  // Otherwise: the document must belong to the caller's OWN specialist
  // profile. fileUrl stores exactly the /api/files/private?key=… reference
  // produced by the upload endpoint, so an exact equality match applies both
  // predicates — key match AND ownership — in one query.
  if (!allowed) {
    const storedRef = `/api/files/private?key=${encodeURIComponent(key)}`;
    const [ownedMatch] = await db
      .select({ id: verificationDocuments.id })
      .from(verificationDocuments)
      .innerJoin(
        specialistProfiles,
        eq(verificationDocuments.specialistId, specialistProfiles.id)
      )
      .where(
        and(
          eq(specialistProfiles.userId, user.id),
          eq(verificationDocuments.fileUrl, storedRef)
        )
      )
      .limit(1);
    allowed = Boolean(ownedMatch);
  }

  if (!allowed) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "دسترسی به این فایل مجاز نیست" },
      { status: 403 }
    );
  }

  const signedUrl = await storageService.getSignedUrl(key, SIGNED_URL_TTL_SECONDS, bucket);
  if (!signedUrl) {
    return NextResponse.json(
      { error: "UNAVAILABLE", message: "دسترسی به فایل در حال حاضر ممکن نیست" },
      { status: 503 }
    );
  }

  const res = NextResponse.redirect(
    signedUrl.startsWith("http") ? signedUrl : new URL(signedUrl, req.url)
  );
  // A per-user signed redirect must never land in a shared cache.
  res.headers.set("Cache-Control", "no-store");
  return res;
}
