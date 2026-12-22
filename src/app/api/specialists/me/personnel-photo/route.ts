import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { withRlsUserTransaction } from "@/db/rls-identity";
import { readSpecialistOnboardingFacts } from "@/core/specialist/onboarding-facts";
import { withCallerUser } from "@/app/api/_lib/slice";
import { getSpecialistContext } from "@/app/api/_lib/specialist";
import { enforceRateLimit } from "@/app/api/_lib/rate-limit";
import { specialistPersonnelPhotos, specialistProfiles, storedFiles } from "@/db/schema";
import { accessUrlForFile, storedFileIdFromAccessPath } from "@/app/api/_lib/files";
import { readChatJson } from "@/app/api/_lib/chat-access";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const bodySchema = z.strictObject({ fileUrl: z.string().min(1).max(100) });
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
  return withSpecialist(req, async (auth) => {
    const [photo] = await db.select({
      id: specialistPersonnelPhotos.id,
      fileId: specialistPersonnelPhotos.fileId,
      status: specialistPersonnelPhotos.status,
      rejectionReason: specialistPersonnelPhotos.rejectionReason,
      submittedAt: specialistPersonnelPhotos.submittedAt,
      reviewedAt: specialistPersonnelPhotos.reviewedAt,
    }).from(specialistPersonnelPhotos)
      .where(eq(specialistPersonnelPhotos.specialistId, auth.ctx.profile.id))
      .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.id))
      .limit(1);
    return NextResponse.json({ success: true, data: photo ? {
      id: photo.id,
      status: photo.status,
      rejectionReason: photo.rejectionReason,
      submittedAt: photo.submittedAt.toISOString(),
      reviewedAt: photo.reviewedAt?.toISOString() ?? null,
      fileUrl: accessUrlForFile(photo.fileId),
    } : null }, { headers: PRIVATE_HEADERS });
  });
}

export async function POST(req: NextRequest) {
  return withSpecialist(req, async (auth) => {
    const limited = await enforceRateLimit(req, "specialist:personnel-photo", { max: 5, windowMs: 60 * 60_000 }, auth.userId);
    if (limited) return limited;
    const parsed = bodySchema.safeParse(await readChatJson(req, 4096));
    if (!parsed.success) return error("INVALID_INPUT", "شناسهٔ فایل خصوصی عکس معتبر نیست", 400);
    const fileId = storedFileIdFromAccessPath(parsed.data.fileUrl);
    if (!fileId) return error("INVALID_INPUT", "عکس باید از مسیر بارگذاری خصوصی انتخاب شود", 400);

    const facts = await readSpecialistOnboardingFacts(db, auth.ctx.profile.id);
    if (!facts.hasClaimedService || !facts.hasServiceConfiguration) {
      return error("SERVICE_CONFIGURATION_REQUIRED", "ابتدا یک خدمت فعال و تنظیمات نحوهٔ ارائهٔ آن را تکمیل کنید", 409);
    }
    // The personnel photo is collected on the verification page and reviewed
    // by an admin, but it deliberately does NOT gate activation: the live
    // Shahkar + PersonInfo inquiries alone confirm the identity. The database
    // policy/trigger for specialist_personnel_photos still requires a verified
    // identity before insert, so the API and UI gate upload on the same fact
    // instead of promising a pre-identity upload the database always rejects.
    if (!facts.identityVerified) {
      return error("IDENTITY_VERIFICATION_REQUIRED", "برای ارسال عکس پرسنلی ابتدا احراز هویت (شاهکار و اطلاعات هویتی) را کامل کنید", 409);
    }
    try {
      const photo = await withRlsUserTransaction(db, { kind: "user", subject: auth.userId }, async (tx) => {
        // Serialize submissions on the owner profile, including the no-existing-
        // row case where a partial unique index alone cannot lock the intention.
        const [lockedProfile] = await tx.select({ id: specialistProfiles.id })
          .from(specialistProfiles).where(eq(specialistProfiles.id, auth.ctx.profile.id)).for("update").limit(1);
        if (!lockedProfile) throw new Error("SPECIALIST_PROFILE_NOT_FOUND");
        const [latest] = await tx.select({ status: specialistPersonnelPhotos.status })
          .from(specialistPersonnelPhotos)
          .where(eq(specialistPersonnelPhotos.specialistId, auth.ctx.profile.id))
          .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.id))
          .limit(1).for("update");
        if (latest?.status === "pending") throw new Error("PHOTO_REVIEW_PENDING");
        if (latest?.status === "approved") throw new Error("PHOTO_ALREADY_APPROVED");
        const [file] = await tx.select({ id: storedFiles.id }).from(storedFiles)
          .where(and(
            eq(storedFiles.id, fileId),
            eq(storedFiles.ownerUserId, auth.userId),
            eq(storedFiles.bucket, "documents"),
            eq(storedFiles.folder, "personnel-photo"),
            eq(storedFiles.visibility, "private"),
          )).limit(1);
        if (!file) throw new Error("PRIVATE_PHOTO_FILE_REQUIRED");
        const [inserted] = await tx.insert(specialistPersonnelPhotos).values({
          specialistId: auth.ctx.profile.id,
          fileId: file.id,
          status: "pending",
        }).returning({ id: specialistPersonnelPhotos.id, submittedAt: specialistPersonnelPhotos.submittedAt });
        if (!inserted) throw new Error("PHOTO_SUBMISSION_UNCONFIRMED");
        return inserted;
      });
      return NextResponse.json({ success: true, data: {
        id: photo.id,
        status: "pending",
        submittedAt: photo.submittedAt.toISOString(),
        fileUrl: accessUrlForFile(fileId),
      }, message: "عکس پرسنلی به‌صورت خصوصی ثبت شد و برای بررسی ادمین در صف قرار گرفت" }, { status: 201, headers: PRIVATE_HEADERS });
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
}
