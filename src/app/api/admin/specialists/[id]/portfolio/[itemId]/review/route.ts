import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { specialistPortfolio, specialistProfiles } from "@/db/schema";
import { withStaffAccess } from "@/app/api/_lib/authorization";
import { readChatJson } from "@/app/api/_lib/chat-access";
import { logActivity } from "@/app/api/_lib/activity";
import { isUuid } from "@/core/validation/identifiers";
import { recomputeProfessionalTrustForOwner, notifyTrustApproval, notifyTrustRejection, specialistOwnerUserId } from "@/core/trust/professionalTrust";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const inputSchema = z.strictObject({ action: z.enum(["approve", "reject"]), note: z.string().max(500).optional() });
const specialistIdSchema = /^[A-Za-z0-9_.-]{1,255}$/;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> },
) {
  return withStaffAccess(req, "admin.specialists.verify", async (staff) => {
    const { id: specialistId, itemId } = await params;
    if (!specialistIdSchema.test(specialistId) || !isUuid(itemId)) {
      return NextResponse.json({ error: "NOT_FOUND", message: "نمونه‌کار یافت نشد" }, { status: 404, headers: PRIVATE_HEADERS });
    }
    const parsed = inputSchema.safeParse(await readChatJson(req, 4096));
    if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR", message: "درخواست بررسی معتبر نیست" }, { status: 400, headers: PRIVATE_HEADERS });
    const action = parsed.data.action;
    const note = parsed.data.note?.trim().slice(0, 500) ?? "";
    if (action === "reject" && note.length < 5) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "برای رد نمونه‌کار، دلیل روشن حداقل پنج نویسه‌ای الزامی است" }, { status: 400, headers: PRIVATE_HEADERS });
    }

    try {
      const result = await db.transaction(async (tx) => {
        const [profile] = await tx.select({ id: specialistProfiles.id })
          .from(specialistProfiles).where(eq(specialistProfiles.id, specialistId)).limit(1).for("update");
        if (!profile) return { response: NextResponse.json({ error: "NOT_FOUND", message: "متخصص یافت نشد" }, { status: 404, headers: PRIVATE_HEADERS }) };

        const [updated] = await tx.update(specialistPortfolio).set({
          reviewStatus: action === "approve" ? "approved" : "rejected",
          reviewedBy: staff.ctx.user.id,
          reviewedAt: new Date(),
          rejectionReason: action === "reject" ? note : null,
        }).where(and(
          eq(specialistPortfolio.id, itemId),
          eq(specialistPortfolio.specialistId, specialistId),
          eq(specialistPortfolio.reviewStatus, "pending"),
        )).returning({ id: specialistPortfolio.id });
        if (!updated) return { response: NextResponse.json({ error: "NOT_FOUND", message: "نمونه‌کار در صف بررسی یافت نشد یا قبلاً بررسی شده است" }, { status: 404, headers: PRIVATE_HEADERS }) };
        return { id: updated.id };
      });
      if ("response" in result) return result.response;

      {
        const ownerId = await specialistOwnerUserId(specialistId).catch(() => null);
        if (ownerId && action === "reject") {
          await notifyTrustRejection({
            userId: ownerId,
            kind: "portfolio",
            entityId: result.id,
            titleFa: "یک نمونه‌کار نیاز به اصلاح دارد",
            bodyFa: `دلیل بررسی: ${note} — نمونه‌کار تازه بفرستید؛ فعالیت شما همچنان آزاد است.`,
            link: "/specialist/trust#portfolio",
          });
        } else if (ownerId && action === "approve") {
          await notifyTrustApproval({
            userId: ownerId,
            kind: "portfolio",
            entityId: result.id,
            titleFa: "نمونه‌کار شما تایید شد",
            bodyFa: "نمونه‌کار ارسالی شما تایید و در پروفایل عمومی شما نمایش داده شد.",
            link: "/specialist/trust#portfolio",
          });
        }
      }
      await recomputeProfessionalTrustForOwner(specialistId);

      await logActivity({
        userId: staff.ctx.user.id,
        action: action === "approve" ? "portfolio_item_approved" : "portfolio_item_rejected",
        entityType: "portfolio",
        entityId: result.id,
        metadata: { specialistId, action },
      });
      return NextResponse.json({ success: true, message: action === "approve" ? "نمونه‌کار تایید و منتشر شد" : "نمونه‌کار با دلیل ثبت‌شده رد شد" }, { headers: PRIVATE_HEADERS });
    } catch {
      return NextResponse.json({ error: "REVIEW_UNCONFIRMED", message: "نتیجهٔ بررسی تایید نشد؛ فهرست را تازه کنید" }, { status: 503, headers: PRIVATE_HEADERS });
    }
  });
}
