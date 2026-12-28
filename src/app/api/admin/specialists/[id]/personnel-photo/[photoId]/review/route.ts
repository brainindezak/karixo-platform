import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { specialistPersonnelPhotos, specialistProfiles, storedFiles, users } from "@/db/schema";
import { accessUrlForFile } from "@/app/api/_lib/files";
import { recomputeProfessionalTrustForOwner, notifyTrustApproval, notifyTrustRejection, specialistOwnerUserId } from "@/core/trust/professionalTrust";
import { withStaffAccess } from "@/app/api/_lib/authorization";
import { readChatJson } from "@/app/api/_lib/chat-access";
import { logActivity } from "@/app/api/_lib/activity";
import { isUuid } from "@/core/validation/identifiers";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const inputSchema = z.strictObject({ action: z.enum(["approve", "reject"]), note: z.string().max(500).optional() });
const specialistIdSchema = /^[A-Za-z0-9_.-]{1,255}$/;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; photoId: string }> },
) {
  return withStaffAccess(req, "admin.specialists.verify", async (staff) => {
    const { id: specialistId, photoId } = await params;
    if (!specialistIdSchema.test(specialistId) || !isUuid(photoId)) {
      return NextResponse.json({ error: "NOT_FOUND", message: "عکس مورد نظر یافت نشد" }, { status: 404, headers: PRIVATE_HEADERS });
    }
    const parsed = inputSchema.safeParse(await readChatJson(req, 4096));
    if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", message: "درخواست بررسی معتبر نیست" }, { status: 400, headers: PRIVATE_HEADERS });
    const action = parsed.data.action;
    const note = parsed.data.note?.trim().slice(0, 500) ?? "";
    if (action === "reject" && note.length < 5) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "برای رد عکس، دلیل روشن و قابل اقدام حداقل پنج نویسه‌ای الزامی است" }, { status: 400, headers: PRIVATE_HEADERS });
    }

    try {
      const result = await db.transaction(async (tx) => {
        const [profile] = await tx.select({ id: specialistProfiles.id, userId: specialistProfiles.userId })
          .from(specialistProfiles).where(eq(specialistProfiles.id, specialistId)).limit(1).for("update");
        if (!profile) return { response: NextResponse.json({ error: "NOT_FOUND", message: "متخصص یافت نشد" }, { status: 404, headers: PRIVATE_HEADERS }) };
        const [latest] = await tx.select({ id: specialistPersonnelPhotos.id, fileId: specialistPersonnelPhotos.fileId, photoKind: specialistPersonnelPhotos.photoKind, status: specialistPersonnelPhotos.status })
          .from(specialistPersonnelPhotos)
          .where(eq(specialistPersonnelPhotos.specialistId, specialistId))
          .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.id))
          .limit(1).for("update");
        if (!latest || latest.id !== photoId || latest.status !== "pending") {
          return { response: NextResponse.json({ error: "NOT_FOUND", message: "عکس در صف بررسی یافت نشد یا قبلاً بررسی شده است" }, { status: 404, headers: PRIVATE_HEADERS }) };
        }

        // Photo review records evidence only: identity inquiries are
        // optional trust evidence (Mission 9) and this review never changes
        // activation, verification status, or panel access.
        const reviewedAt = new Date();

        const [updated] = await tx.update(specialistPersonnelPhotos).set({
          status: action === "approve" ? "approved" : "rejected",
          reviewedBy: staff.ctx.user.id,
          reviewedAt,
          rejectionReason: action === "reject" ? note : null,
        }).where(and(
          eq(specialistPersonnelPhotos.id, photoId),
          eq(specialistPersonnelPhotos.specialistId, specialistId),
          eq(specialistPersonnelPhotos.status, "pending"),
        )).returning({ id: specialistPersonnelPhotos.id });
        if (!updated) return { response: NextResponse.json({ error: "REVIEW_CONFLICT", message: "وضعیت عکس تغییر کرده است؛ فهرست را تازه کنید" }, { status: 409, headers: PRIVATE_HEADERS }) };

        // Mission 9 promotion: an approved PROFILE photo becomes the public
        // avatar (file flips to public visibility + users.avatarUrl). A
        // personal photo NEVER leaves its private bucket role.
        if (action === "approve" && latest.photoKind === "profile") {
          await tx.update(storedFiles).set({ visibility: "public" })
            .where(and(eq(storedFiles.id, latest.fileId), eq(storedFiles.bucket, "avatars")));
          await tx.update(users).set({ avatarUrl: accessUrlForFile(latest.fileId), updatedAt: reviewedAt })
            .where(eq(users.id, profile.userId));
        }

        return { id: latest.id, photoKind: latest.photoKind };
      });
      if ("response" in result) return result.response;
      // Trust side-effects after commit: recompute score/tags, resolve the
      // matching suggestion, and notify the decision either way (approval
      // confirmation or rejection with correction guidance).
      {
        const ownerId = await specialistOwnerUserId(specialistId).catch(() => null);
        if (ownerId && action === "reject") {
          await notifyTrustRejection({
            userId: ownerId,
            kind: result.photoKind === "profile" ? "profile_photo" : "personal_photo",
            entityId: result.id,
            titleFa: result.photoKind === "profile" ? "عکس پروفایل نیاز به اصلاح دارد" : "عکس پرسنلی نیاز به اصلاح دارد",
            bodyFa: `دلیل بررسی: ${note} — عکس تازه بفرستید؛ فعالیت شما همچنان آزاد است.`,
            link: result.photoKind === "profile" ? "/specialist/profile" : "/specialist/trust#identity",
          });
        } else if (ownerId && action === "approve") {
          await notifyTrustApproval({
            userId: ownerId,
            kind: result.photoKind === "profile" ? "profile_photo" : "personal_photo",
            entityId: result.id,
            titleFa: result.photoKind === "profile" ? "عکس پروفایل تایید شد" : "عکس پرسنلی تایید شد",
            bodyFa: result.photoKind === "profile"
              ? "عکس پروفایل جدید شما تایید و در سایت منتشر شد."
              : "عکس پرسنلی شما تایید شد؛ این عکس خصوصی می‌ماند و در سایت منتشر نمی‌شود.",
            link: result.photoKind === "profile" ? "/specialist/profile" : "/specialist/trust#identity",
          });
        }
      }
      await recomputeProfessionalTrustForOwner(specialistId);
      await logActivity({
        userId: staff.ctx.user.id,
        action: action === "approve" ? "specialist_personnel_photo_approved" : "specialist_personnel_photo_rejected",
        entityType: "specialist_personnel_photo",
        entityId: result.id,
        metadata: { specialistId, action },
      });
      return NextResponse.json({ success: true, message: action === "approve"
        ? "عکس پرسنلی تایید شد"
        : "عکس پرسنلی با دلیل ثبت‌شده رد شد؛ متخصص می‌تواند عکس تازه بفرستد" }, { headers: PRIVATE_HEADERS });
    } catch (cause) {
      console.warn("Personnel photo review failed", { operation: "admin.specialist.personnel_photo.review" });
      return NextResponse.json({ error: "REVIEW_UNCONFIRMED", message: "نتیجهٔ بررسی عکس تایید نشد؛ فهرست را تازه کنید" }, { status: 503, headers: PRIVATE_HEADERS });
    }
  });
}
