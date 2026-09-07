import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { refunds, escrows, payments, specialistProfiles } from "@/db/schema";
import { requireStaffAccess } from "../../../_lib/authorization";
import { requireRecentStepUp } from "../../../_lib/step-up";
import { walletService } from "@/services/wallet/wallet-service";
import { createNotification } from "../../../_lib/notify";
import { logActivity } from "../../../_lib/activity";
import { writeFinancialAudit } from "@/services/finance/ledger-service";
import { isUuid } from "@/core/validation/identifiers";
import { toMinorAllowZero } from "@/core/finance/money";
import { refundWouldExceedPaid } from "@/core/finance/refundBounds";

// ─── REFUND PROCESSING (STAFF) — M14 hardening ─────────────────────────────
// POST /api/refunds/[id]/process  { action: "approve" | "reject" | "complete" }
//
//   approve  → requested/under_review → approved (reviewer recorded)
//   reject   → requested/under_review → rejected (+ optional reviewNote)
//   complete → approved → completed AND the money actually moves:
//                escrow → refunded
//                specialist wallet locked balance reduced (walletService)
//                payment → refunded
//              All inside ONE DB transaction — no partial financial state.
//
// Requires finance.settlement.manage (financial_manager/admin/super_admin).

const ACTIVE_STATUSES = ["requested", "under_review"];

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const staff = await requireStaffAccess(req, "finance.settlement.manage");
  if (!staff.ok) return staff.res;
  const stepUp = await requireRecentStepUp(req, staff.ctx.user.id);
  if (!stepUp.ok) return stepUp.res;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "درخواست بازپرداخت یافت نشد" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const reviewNote = body.reviewNote ? String(body.reviewNote).trim().slice(0, 500) : null;

    if (!["approve", "reject", "complete"].includes(action)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "عملیات باید approve، reject یا complete باشد" },
        { status: 400 }
      );
    }

    const result = await db.transaction(async (tx) => {
      const [refund] = await tx
        .select()
        .from(refunds)
        .where(eq(refunds.id, id))
        .for("update")
        .limit(1);
      if (!refund) return { kind: "not_found" as const };

      const now = new Date();

      if (action === "complete") {
        if (refund.status !== "approved") {
          return { kind: "state_conflict" as const };
        }

        // Money movement (atomic with the status change).
        const [escrow] = await tx
          .select()
          .from(escrows)
          .where(eq(escrows.requestId, refund.requestId))
          .for("update")
          .limit(1);
        if (
          !escrow ||
          ["settled", "refunded", "disputed", "cancelled"].includes(escrow.status)
        ) {
          return { kind: "escrow_not_refundable" as const };
        }

        const [profile] = await tx
          .select({ userId: specialistProfiles.userId })
          .from(specialistProfiles)
          .where(eq(specialistProfiles.id, escrow.specialistId))
          .limit(1);
        if (!profile) return { kind: "specialist_not_found" as const };

        const [paid] = refund.paymentId
          ? await tx.select().from(payments).where(eq(payments.id, refund.paymentId)).limit(1)
          : [undefined];
        const paidAmount = paid?.amount ?? escrow.amount;
        const prior = await tx
          .select({ amount: refunds.amount, status: refunds.status, id: refunds.id })
          .from(refunds)
          .where(eq(refunds.requestId, refund.requestId));
        const already = prior
          .filter((r) => r.status === "completed" && r.id !== refund.id)
          .reduce((sum, r) => sum + Number(r.amount), 0);
        if (
          refundWouldExceedPaid(
            toMinorAllowZero(typeof paidAmount === "string" ? paidAmount : Number(paidAmount)),
            toMinorAllowZero(already),
            toMinorAllowZero(typeof refund.amount === "string" ? refund.amount : Number(refund.amount))
          )
        ) {
          return { kind: "refund_exceeds" as const };
        }

        // Remove the locked funds (escrow → customer) via the wallet service.
        const wallet = await walletService.refund(
          profile.userId,
          Number(escrow.settlementAmount),
          tx as never
        );
        if (!wallet) return { kind: "wallet_error" as const };

        await tx
          .update(escrows)
          .set({ status: "refunded", updatedAt: now })
          .where(eq(escrows.id, escrow.id));

        await tx
          .update(payments)
          .set({ status: "refunded", updatedAt: now })
          .where(eq(payments.id, refund.paymentId ?? ""));

        await tx
          .update(refunds)
          .set({
            status: "completed",
            reviewedBy: staff.ctx.user.id,
            reviewNote,
            reviewedAt: now,
            completedAt: now,
            updatedAt: now,
          })
          .where(eq(refunds.id, refund.id));

        return {
          kind: "ok" as const,
          status: "completed",
          amount: Number(refund.amount),
          customerId: refund.customerId,
          requestId: refund.requestId,
        };
      }

      // approve / reject
      if (!ACTIVE_STATUSES.includes(refund.status)) {
        return { kind: "state_conflict" as const };
      }
      const nextStatus = action === "approve" ? "approved" : "rejected";
      await tx
        .update(refunds)
        .set({
          status: nextStatus,
          reviewedBy: staff.ctx.user.id,
          reviewNote: reviewNote ?? refund.reviewNote,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(refunds.id, refund.id));

      return {
        kind: "ok" as const,
        status: nextStatus,
        amount: Number(refund.amount),
        customerId: refund.customerId,
        requestId: refund.requestId,
      };
    });

    switch (result.kind) {
      case "not_found":
        return NextResponse.json(
          { error: "NOT_FOUND", message: "درخواست بازگشت وجه یافت نشد" },
          { status: 404 }
        );
      case "state_conflict":
        return NextResponse.json(
          { error: "STATE_CONFLICT", message: "وضعیت فعلی اجازه این عملیات را نمی‌دهد" },
          { status: 409 }
        );
      case "escrow_not_refundable":
        return NextResponse.json(
          { error: "ESCROW_NOT_REFUNDABLE", message: "پرداخت این درخواست طبق سیاست قابل بازگشت نیست" },
          { status: 409 }
        );
      case "refund_exceeds":
        return NextResponse.json(
          { error: "REFUND_EXCEEDS_PAID", message: "جمع بازپرداخت‌ها نمی‌تواند از مبلغ پرداخت‌شده بیشتر شود" },
          { status: 409 }
        );
      case "specialist_not_found":
      case "wallet_error":
        return NextResponse.json(
          { error: "WALLET_ERROR", message: "خطا در بازگشت وجه به مشتری" },
          { status: 500 }
        );
      case "ok":
        await createNotification({
          userId: result.customerId,
          type: "payment",
          title:
            result.status === "completed"
              ? "بازگشت وجه انجام شد"
              : result.status === "approved"
              ? "درخواست بازگشت وجه تایید شد"
              : result.status === "rejected"
              ? "درخواست بازگشت وجه رد شد"
              : "وضعیت بازگشت وجه به‌روزرسانی شد",
          body:
            result.status === "completed"
              ? `مبلغ ${result.amount.toLocaleString("fa-IR")} تومان به حساب شما بازگشت`
              : "جزئیات در صفحه درخواست قابل مشاهده است",
          link: `/client/requests/${result.requestId}`,
        });

        await logActivity({
          userId: staff.ctx.user.id,
          action: `refund_${result.status}`,
          entityType: "refund",
          entityId: id,
          metadata: { requestId: result.requestId, amount: result.amount },
        });

        await writeFinancialAudit({
          actorId: staff.ctx.user.id,
          actorRole: staff.ctx.user.role,
          action: `refund_${result.status}`,
          entityType: "refund",
          entityId: id,
          amountMinor: toMinorAllowZero(result.amount),
          metadata: { requestId: result.requestId },
        });

        return NextResponse.json({
          success: true,
          message:
            result.status === "completed"
              ? "بازگشت وجه انجام شد و پرونده پرداخت بسته شد"
              : result.status === "approved"
              ? "درخواست بازگشت وجه تایید شد"
              : result.status === "rejected"
              ? "درخواست بازگشت وجه رد شد"
              : "وضعیت به‌روزرسانی شد",
          data: { id, status: result.status },
        });
    }
  } catch {
    return NextResponse.json(
      { error: "PROCESSING_ERROR", message: "خطا در پردازش درخواست بازگشت وجه" },
      { status: 500 }
    );
  }
}
