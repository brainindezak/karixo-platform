import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  disputes,
  escrows,
  payments,
  specialistProfiles,
  requests,
} from "@/db/schema";
import { requireStaffAccess } from "../../../../_lib/authorization";
import { requireRecentStepUp } from "../../../../_lib/step-up";
import { walletService } from "@/services/wallet/wallet-service";
import { createNotification } from "../../../../_lib/notify";
import { logActivity } from "../../../../_lib/activity";
import { writeFinancialAudit } from "@/services/finance/ledger-service";
import { isUuid } from "@/core/validation/identifiers";

// ─── KARIXO ADMIN DISPUTE DECISION (stability pass) ─────────────────────────
// POST /api/admin/disputes/[id]/decision  { action: "close" | "release" | "refund", note }
//
// Real decisions with real financial effects (all inside ONE transaction):
//   close   → dispute closed (no money movement; escrow stays disputed)
//   release → dispute closed + escrow → release_requested (normal finance
//             flow settles it afterwards)
//   refund  → dispute closed + escrow → refunded + specialist wallet locked
//             balance reduced + payment → refunded (money returns to client)
//
// Staff-only (disputes.manage).

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const staff = await requireStaffAccess(req, "disputes.manage");
  if (!staff.ok) return staff.res;
  const stepUp = await requireRecentStepUp(req, staff.ctx.user.id);
  if (!stepUp.ok) return stepUp.res;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "اختلاف یافت نشد" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const note = body.note ? String(body.note).trim().slice(0, 500) : null;

    if (!["close", "release", "refund"].includes(action)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "عملیات باید close، release یا refund باشد" },
        { status: 400 }
      );
    }

    const result = await db.transaction(async (tx) => {
      const [dispute] = await tx
        .select()
        .from(disputes)
        .where(eq(disputes.id, id))
        .for("update")
        .limit(1);
      if (!dispute) return { kind: "not_found" as const };
      if (dispute.status === "closed") return { kind: "already_closed" as const };

      const now = new Date();
      const resolution =
        action === "release" ? "release_payment" : action === "refund" ? "refund_client" : "close";

      await tx
        .update(disputes)
        .set({
          status: "closed",
          decision: note ?? dispute.decision,
          resolution,
          decidedBy: staff.ctx.user.id,
          decidedAt: now,
          updatedAt: now,
        })
        .where(eq(disputes.id, id));

      // Financial side effects (only for release/refund).
      if (action === "release" || action === "refund") {
        const [escrow] = await tx
          .select()
          .from(escrows)
          .where(eq(escrows.requestId, dispute.requestId))
          .for("update")
          .limit(1);
        if (!escrow) return { kind: "escrow_missing" as const };

        if (action === "release") {
          await tx
            .update(escrows)
            .set({ status: "release_requested", releaseRequestedAt: now, updatedAt: now })
            .where(eq(escrows.id, escrow.id));
          await tx
            .update(requests)
            .set({ status: "waiting_settlement", updatedAt: now })
            .where(eq(requests.id, dispute.requestId));
        } else {
          // refund: remove the locked funds from the specialist wallet.
          const [profile] = await tx
            .select({ userId: specialistProfiles.userId })
            .from(specialistProfiles)
            .where(eq(specialistProfiles.id, escrow.specialistId))
            .limit(1);
          if (!profile) return { kind: "specialist_missing" as const };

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
            .where(eq(payments.requestId, dispute.requestId));
        }
      }

      return {
        kind: "ok" as const,
        dispute,
        resolution,
        customerId: dispute.filedById,
        requestId: dispute.requestId,
      };
    });

    switch (result.kind) {
      case "not_found":
        return NextResponse.json(
          { error: "NOT_FOUND", message: "اختلاف یافت نشد" },
          { status: 404 }
        );
      case "already_closed":
        return NextResponse.json(
          { error: "STATE_CONFLICT", message: "این پرونده قبلاً بسته شده است" },
          { status: 409 }
        );
      case "escrow_missing":
      case "specialist_missing":
      case "wallet_error":
        return NextResponse.json(
          { error: "ESCROW_ERROR", message: "خطا در اعمال تصمیم مالی" },
          { status: 500 }
        );
      case "ok":
        await logActivity({
          userId: staff.ctx.user.id,
          action: `dispute_${result.resolution}`,
          entityType: "dispute",
          entityId: id,
          metadata: { requestId: result.requestId, resolution: result.resolution },
        });

        if (result.resolution !== "close") {
          await writeFinancialAudit({
            actorId: staff.ctx.user.id,
            actorRole: staff.ctx.user.role,
            action: `dispute_${result.resolution}`,
            entityType: "dispute",
            entityId: id,
            metadata: { requestId: result.requestId, resolution: result.resolution },
          });
        }

        // Notify the filer (non-fatal).
        if (result.resolution !== "close") {
          await createNotification({
            userId: result.customerId,
            type: "system",
            title:
              result.resolution === "release_payment"
                ? "نتیجه اختلاف: ثبت تسویه به نفع متخصص"
                : "نتیجه اختلاف: بازگشت وجه به شما",
            body:
              result.resolution === "release_payment"
                ? "پس از بررسی، وجه پروژه به متخصص آزاد می‌شود"
                : "پس از بررسی، وجه پروژه به شما بازگردانده شد",
            link: `/client/requests/${result.requestId}`,
          });
        }

        return NextResponse.json({
          success: true,
          message:
            action === "close"
              ? "پرونده اختلاف بسته شد"
              : action === "release"
              ? "تصمیم ثبت شد: وجه به متخصص آزاد می‌شود"
              : "تصمیم ثبت شد: وجه به مشتری بازگشت داده شد",
          data: { id, status: "closed", resolution: result.resolution },
        });
    }
  } catch {
    return NextResponse.json(
      { error: "DECISION_ERROR", message: "خطا در ثبت تصمیم" },
      { status: 500 }
    );
  }
}
