import { and, desc, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { specialistPersonnelPhotos, specialistProfiles } from "@/db/schema";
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
        const [profile] = await tx.select({ id: specialistProfiles.id })
          .from(specialistProfiles).where(eq(specialistProfiles.id, specialistId)).limit(1).for("update");
        if (!profile) return { response: NextResponse.json({ error: "NOT_FOUND", message: "متخصص یافت نشد" }, { status: 404, headers: PRIVATE_HEADERS }) };
        const [latest] = await tx.select({ id: specialistPersonnelPhotos.id, fileId: specialistPersonnelPhotos.fileId, status: specialistPersonnelPhotos.status })
          .from(specialistPersonnelPhotos)
          .where(eq(specialistPersonnelPhotos.specialistId, specialistId))
          .orderBy(desc(specialistPersonnelPhotos.submittedAt), desc(specialistPersonnelPhotos.id))
          .limit(1).for("update");
        if (!latest || latest.id !== photoId || latest.status !== "pending") {
          return { response: NextResponse.json({ error: "NOT_FOUND", message: "عکس در صف بررسی یافت نشد یا قبلاً بررسی شده است" }, { status: 404, headers: PRIVATE_HEADERS }) };
        }

        // Photo review is now independent of identity activation: the live
        // Shahkar + PersonInfo inquiries alone confirm the identity and unlock
        // the panel. Approving (or rejecting) this photo only records the
        // review outcome; it never changes verification status.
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

        return { id: latest.id };
      });
      if ("response" in result) return result.response;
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
