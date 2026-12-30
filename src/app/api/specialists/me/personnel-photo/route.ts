import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { withRlsUserTransaction } from "@/db/rls-identity";
import { readSpecialistOnboardingFacts } from "@/core/specialist/onboarding-facts";
import { withCallerUser } from "@/app/api/_lib/slice";
import { getSpecialistContext } from "@/app/api/_lib/specialist";
import { enforceRateLimit } from "@/app/api/_lib/rate-limit";
import { specialistPersonnelPhotos, specialistProfiles, storedFiles, users } from "@/db/schema";
import { accessUrlForFile, storedFileIdFromAccessPath } from "@/app/api/_lib/files";
import { readChatJson } from "@/app/api/_lib/chat-access";
import { safeServiceErrorCode } from "@/core/observability/error-code";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
// Two photo kinds share this endpoint. 'personal' is the private identity
// portrait (documents bucket, never public, admin-reviewed). 'profile' is
// the public-facing profile photo (avatars bucket) and publishes
// IMMEDIATELY like a client avatar — approved + promoted to
// users.avatarUrl in the same request, no admin-review condition.
const bodySchema = z.strictObject({
  fileUrl: z.string().min(1).max(100),
  photoKind: z.enum(["personal", "profile"]).optional(),
});
const error = (code: string, message: string, status: number) => NextResponse.json({ error: code, message }, { status, headers: PRIVATE_HEADERS });

type SpecialistContext = NonNullable<Awaited<ReturnType<typeof getSpecialistContext>>>;
type SpecialistAuth = { ctx: SpecialistContext; userId: string };

function withSpecialist<T>(req: NextRequest, work: (auth: SpecialistAuth) => Promise<T>) {
  // Keep all RLS-protected reads inside the authenticated caller's ALS scope;
  // `enterRlsUserIdentity` inside a nested helper does not reliably propagate
  // back to the route's caller across async boundaries.
  return withCallerUser(req, async ({ callerUser }) => {
    if (callerUser.user.role !== "specialist") return error("FORBIDDEN", "این مسیر مخصوص متخصصین است", 403);
    const ctx = await getSpecialistContext(callerUser);
    if (!ctx) return error("NOT_FOUND", "پروفایل متخصص یافت نشد", 404);
    return work({ ctx, userId: callerUser.user.id });
  });
}

export async function GET(req: NextRequest) {
  try {
    return await withSpecialist(req, async (auth) => {
    const rows = await db.select({
      id: specialistPersonnelPhotos.id,
      fileId: specialistPersonnelPhotos.fileId,
      photoKind: specialistPersonnelPhotos.photoKind,
      status: specialistPersonnelPhotos.status,
      rejectionReason: specialistPersonnelPhotos.rejectionReason,
      submittedAt: specialistPersonnelPhotos.submittedAt,
      reviewedAt: specialistPersonnelPhotos.reviewedAt,
    }).from(specialistPersonnelPhotos)
      .where(eq(specialistPersonnelPhotos.specialistId, auth.ctx.profile.id))
      .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.id));
    const serialize = (r: (typeof rows)[number] | undefined) => r ? {
      id: r.id,
      photoKind: r.photoKind,
      status: r.status,
      rejectionReason: r.rejectionReason,
      submittedAt: r.submittedAt.toISOString(),
      reviewedAt: r.reviewedAt?.toISOString() ?? null,
      fileUrl: accessUrlForFile(r.fileId),
    } : null;
    const personal = serialize(rows.find((r) => r.photoKind === "personal"));
    const profile = serialize(rows.find((r) => r.photoKind === "profile"));
    // `photo` keeps the legacy latest-photo shape for older clients.
    return NextResponse.json({ success: true, data: { photo: serialize(rows[0]), personal, profile } }, { headers: PRIVATE_HEADERS });
    });
  } catch (cause) {
    console.warn("Specialist personnel photo status failed", { code: safeServiceErrorCode(cause) });
    return error("PERSONNEL_PHOTO_UNAVAILABLE", "دریافت وضعیت عکس‌ها ممکن نشد؛ صفحه را تازه‌سازی کنید", 503);
  }
}

export async function POST(req: NextRequest) {
  try {
    return await withSpecialist(req, async (auth) => {
    const limited = await enforceRateLimit(req, "specialist:personnel-photo", { max: 5, windowMs: 60 * 60_000 }, auth.userId);
    if (limited) return limited;
    const parsed = bodySchema.safeParse(await readChatJson(req, 4096));
    if (!parsed.success) return error("INVALID_INPUT", "شناسهٔ فایل خصوصی عکس معتبر نیست", 400);
    const fileId = storedFileIdFromAccessPath(parsed.data.fileUrl);
    if (!fileId) return error("INVALID_INPUT", "عکس باید از مسیر بارگذاری خصوصی انتخاب شود", 400);
    const photoKind = parsed.data.photoKind ?? "personal";

    // The service-ready gate applies to the private identity portrait
    // ('personal') only. Profile photos publish immediately with no
    // onboarding precondition — identical to the client avatar path.
    if (photoKind === "personal") {
      const facts = await readSpecialistOnboardingFacts(db, auth.ctx.profile.id);
      if (!facts.hasClaimedService || !facts.hasServiceConfiguration) {
        return error("SERVICE_CONFIGURATION_REQUIRED", "ابتدا یک خدمت فعال و تنظیمات نحوهٔ ارائهٔ آن را تکمیل کنید", 409);
      }
    }
    // Personal photos are OPTIONAL trust evidence. No identity inquiry is
    // required before submitting one; the RLS insert policy mirrors this
    // (service-ready + kind-branched private file only).
    try {
      const photo = await withRlsUserTransaction(db, { kind: "user", subject: auth.userId }, async (tx) => {
        // Serialize submissions on the owner profile, including the no-existing-
        // row case where a partial unique index alone cannot lock the intention.
        const [lockedProfile] = await tx.select({ id: specialistProfiles.id })
          .from(specialistProfiles).where(eq(specialistProfiles.id, auth.ctx.profile.id)).for("update").limit(1);
        if (!lockedProfile) throw new Error("SPECIALIST_PROFILE_NOT_FOUND");
        // One pending photo per kind; a fresh submission after rejection (or
        // to replace an approved photo) is always allowed.
        const [pending] = await tx.select({ id: specialistPersonnelPhotos.id })
          .from(specialistPersonnelPhotos)
          .where(and(
            eq(specialistPersonnelPhotos.specialistId, auth.ctx.profile.id),
            eq(specialistPersonnelPhotos.photoKind, photoKind),
            eq(specialistPersonnelPhotos.status, "pending"),
          ))
          .limit(1).for("update");
        // Only the identity portrait queues for review; a profile photo may
        // be replaced at any time (it publishes immediately below).
        if (pending && photoKind === "personal") throw new Error("PHOTO_REVIEW_PENDING");
        const fileConditions = photoKind === "profile"
          ? [
              eq(storedFiles.id, fileId),
              eq(storedFiles.ownerUserId, auth.userId),
              eq(storedFiles.bucket, "avatars"),
            ]
          : [
              eq(storedFiles.id, fileId),
              eq(storedFiles.ownerUserId, auth.userId),
              eq(storedFiles.bucket, "documents"),
              eq(storedFiles.folder, "personnel-photo"),
              eq(storedFiles.visibility, "private"),
            ];
        const [file] = await tx.select({ id: storedFiles.id, folder: storedFiles.folder }).from(storedFiles)
          .where(and(...fileConditions))
          .limit(1);
        if (!file) throw new Error("PRIVATE_PHOTO_FILE_REQUIRED");
        if (photoKind === "profile" && !["avatar", "avatars", "profile"].includes(file.folder.toLowerCase())) {
          throw new Error("PRIVATE_PHOTO_FILE_REQUIRED");
        }
        const isProfile = photoKind === "profile";
        const [inserted] = await tx.insert(specialistPersonnelPhotos).values({
          specialistId: auth.ctx.profile.id,
          fileId: file.id,
          photoKind,
          status: isProfile ? "approved" : "pending",
          ...(isProfile ? { reviewedAt: new Date() } : {}),
        }).returning({ id: specialistPersonnelPhotos.id, submittedAt: specialistPersonnelPhotos.submittedAt });
        if (!inserted) throw new Error("PHOTO_SUBMISSION_UNCONFIRMED");
        // Immediate publication: the profile photo becomes the public
        // avatar in the same transaction (client-avatar parity).
        if (isProfile) {
          await tx.update(users).set({ avatarUrl: accessUrlForFile(file.id), updatedAt: new Date() })
            .where(eq(users.id, auth.userId));
        }
        return inserted;
      });
      return NextResponse.json({ success: true, data: {
        id: photo.id,
        status: photoKind === "profile" ? "approved" : "pending",
        submittedAt: photo.submittedAt.toISOString(),
        fileUrl: accessUrlForFile(fileId),
      }, message: photoKind === "profile" ? "عکس پروفایل شما با موفقیت منتشر شد" : "عکس پرسنلی به‌صورت خصوصی ثبت شد و برای بررسی ادمین در صف قرار گرفت" }, { status: 201, headers: PRIVATE_HEADERS });
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "";
      if (code === "PHOTO_REVIEW_PENDING") return error(code, "عکس قبلی هنوز در انتظار بررسی است", 409);
      if (code === "PHOTO_ALREADY_APPROVED") return error(code, "عکس پرسنلی این حساب قبلاً تایید شده است", 409);
      if (code === "PRIVATE_PHOTO_FILE_REQUIRED") return error(code, "فایل باید تصویر خصوصی متعلق به حساب شما باشد", 400);
      if (code === "SPECIALIST_PROFILE_NOT_FOUND") return error("NOT_FOUND", "پروفایل متخصص یافت نشد", 404);
      console.warn("Specialist personnel photo submission failed", { failure: code.replace(/[^A-Z0-9_]/g, "").slice(0, 80) || "DATABASE_ERROR" });
      return error("SUBMISSION_UNCONFIRMED", "ثبت عکس تایید نشد؛ پیش از بارگذاری دوباره وضعیت را بررسی کنید", 503);
    }
    });
  } catch (cause) {
    // Pre-processing faults (onboarding facts, ALS/DB) must still answer
    // JSON with a Persian message — never an HTML error page.
    console.warn("Specialist personnel photo submission failed (pre-processing)", { code: safeServiceErrorCode(cause) });
    return error("SUBMISSION_UNCONFIRMED", "ثبت عکس تایید نشد؛ وضعیت را بررسی کنید و در صورت نیاز دوباره تلاش کنید", 503);
  }
}
