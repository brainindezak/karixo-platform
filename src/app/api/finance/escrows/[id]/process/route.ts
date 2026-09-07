import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { escrows, requests, specialistProfiles, users, transactions, disputes } from "@/db/schema";
import { requireStaffAccess } from "../../../../_lib/authorization";
import { requireRecentStepUp } from "../../../../_lib/step-up";
import { walletService } from "@/services/wallet/wallet-service";
import { createNotification } from "../../../../_lib/notify";
import { logActivity } from "../../../../_lib/activity";
import { writeFinancialAudit } from "@/services/finance/ledger-service";
import { toMinorAllowZero } from "@/core/finance/money";
import { isUuid } from "@/core/validation/identifiers";

// ─── ESCROW SETTLEMENT PROCESSING (STAFF) ──────────────────────────────────
// POST /api/finance/escrows/[id]/process  { action: "approve" | "reject" }
//
// approve → escrow settled + funds released from the specialist's locked
//           balance to their available balance + ledger row + request settled
// reject  → escrow returns to service_completed (specialist may re-request)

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
    return NextResponse.json({ error: "NOT_FOUND", message: "تراکنش امانی یافت نشد" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    if (!["approve", "reject"].includes(action)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "عملیات باید approve یا reject باشد" },
        { status: 400 }
      );
    }

    const result = await db.transaction(async (tx) => {
      const [escrow] = await tx
        .select()
        .from(escrows)
        .where(eq(escrows.id, id))
        .for("update")
        .limit(1);
      if (!escrow) return { kind: "not_found" as const };

      if (action === "approve" && escrow.status === "settled") {
        const [settledProfile] = await tx
          .select({ userId: specialistProfiles.userId })
          .from(specialistProfiles)
          .where(eq(specialistProfiles.id, escrow.specialistId))
          .limit(1);
        if (!settledProfile) return { kind: "specialist_not_found" as const };
        return {
          kind: "ok" as const,
          action,
          amount: Number(escrow.settlementAmount),
          specialistUserId: settledProfile.userId,
          requestId: escrow.requestId,
          ledgerId: null,
        };
      }

      if (escrow.status !== "release_requested" && escrow.status !== "service_completed") {
        return { kind: "state_conflict" as const };
      }

      const [request] = await tx
        .select()
        .from(requests)
        .where(eq(requests.id, escrow.requestId))
        .for("update")
        .limit(1);
      if (!request) return { kind: "request_not_found" as const };

      const [profile] = await tx
        .select({ id: specialistProfiles.id, userId: specialistProfiles.userId })
        .from(specialistProfiles)
        .where(eq(specialistProfiles.id, escrow.specialistId))
        .limit(1);
      if (!profile) return { kind: "specialist_not_found" as const };

      const now = new Date();
      const settlementAmount = Number(escrow.settlementAmount);

      if (action === "approve") {
        const [openDispute] = await tx
          .select({ id: disputes.id })
          .from(disputes)
          .where(
            and(
              eq(disputes.requestId, escrow.requestId),
              inArray(disputes.status, [
                "opened",
                "under_review",
                "waiting_evidence",
                "evidence_requested",
                "decision_pending",
              ])
            )
          )
          .limit(1);
        if (openDispute) return { kind: "disputed" as const };

        await tx
          .update(escrows)
          .set({ status: "settled", releasedAt: now, updatedAt: now })
          .where(eq(escrows.id, escrow.id));

        await tx
          .update(requests)
          .set({ status: "settled", updatedAt: now })
          .where(eq(requests.id, escrow.requestId));

        // Escrow → available balance (paired with a ledger row).
        const released = await walletService.release(
          profile.userId,
          settlementAmount,
          tx as never
        );
        if (!released) return { kind: "wallet_error" as const };

        const [ledger] = await tx
          .insert(transactions)
          .values({
            userId: profile.userId,
            requestId: escrow.requestId,
            // `amount` = money actually moved to the specialist (net of the
            // platform fee). The gross face value and fee stay in the
            // commission/settlement columns so the row is fully reconcilable,
            // and `amount` means the same thing for every settlement-type row
            // (escrow release AND withdrawal payout).
            amount: escrow.settlementAmount,
            commissionAmount: escrow.commissionAmount,
            settlementAmount: escrow.settlementAmount,
            type: "settlement",
            method: "manual_settlement",
            status: "settled",
            settledAt: now,
            description: "تسویه پروژه طبق سیاست قرارداد",
          })
          .returning();

        return {
          kind: "ok" as const,
          action,
          amount: settlementAmount,
          specialistUserId: profile.userId,
          requestId: escrow.requestId,
          ledgerId: ledger.id,
        };
      }

      // Reject: back to a neutral completed state; the specialist can
      // request the release again after resolving the objection.
      await tx
        .update(escrows)
        .set({ status: "service_completed", releaseRequestedAt: null, updatedAt: now })
        .where(eq(escrows.id, escrow.id));
      await tx
        .update(requests)
        .set({ status: "service_completed", updatedAt: now })
        .where(eq(requests.id, escrow.requestId));

      return {
        kind: "ok" as const,
        action,
        amount: settlementAmount,
        specialistUserId: profile.userId,
        requestId: escrow.requestId,
        ledgerId: null,
      };
    });

    switch (result.kind) {
      case "not_found":
      case "specialist_not_found":
        return NextResponse.json(
          { error: "NOT_FOUND", message: "پرونده پرداخت یافت نشد" },
          { status: 404 }
        );
      case "request_not_found":
        return NextResponse.json(
          { error: "NOT_FOUND", message: "درخواست مرتبط یافت نشد" },
          { status: 404 }
        );
      case "disputed":
        return NextResponse.json(
          { error: "DISPUTE_HOLD", message: "تا تعیین تکلیف اختلاف، تسویه متوقف است" },
          { status: 409 }
        );
      case "state_conflict":
        return NextResponse.json(
          { error: "STATE_CONFLICT", message: "وضعیت پرداخت محافظت‌شده اجازه پردازش را نمی‌دهد" },
          { status: 409 }
        );
      case "wallet_error":
        return NextResponse.json(
          { error: "WALLET_ERROR", message: "خطا در ثبت تسویه" },
          { status: 500 }
        );
      case "ok": {
        const [specialist] = await db
          .select({ firstName: users.firstName, lastName: users.lastName })
          .from(users)
          .where(eq(users.id, result.specialistUserId))
          .limit(1);

        await createNotification({
          userId: result.specialistUserId,
          type: "payment",
          title: action === "approve" ? "تسویه پروژه انجام شد" : "درخواست تسویه رد شد",
          body:
            action === "approve"
              ? `مبلغ ${result.amount.toLocaleString("fa-IR")} تومان به‌عنوان مبلغ تسویه‌شده ثبت شد`
              : "درخواست تسویه بررسی شد و به حالت تکمیل‌شده بازگشت",
          link: "/specialist/earnings",
        });

        await logActivity({
          userId: staff.ctx.user.id,
          action: action === "approve" ? "escrow_settled" : "escrow_release_rejected",
          entityType: "escrow",
          entityId: id,
          metadata: {
            requestId: result.requestId,
            amount: result.amount,
            specialistName: specialist
              ? `${specialist.firstName ?? ""} ${specialist.lastName ?? ""}`.trim()
              : null,
          },
        });

        await writeFinancialAudit({
          actorId: staff.ctx.user.id,
          actorRole: staff.ctx.user.role,
          action: action === "approve" ? "escrow_settled" : "escrow_release_rejected",
          entityType: "escrow",
          entityId: id,
          amountMinor: toMinorAllowZero(result.amount),
          metadata: { requestId: result.requestId, ledgerId: result.ledgerId },
        });

        return NextResponse.json({
          success: true,
          message:
            action === "approve"
              ? "تسویه انجام شد و مبلغ خالص متخصص ثبت شد"
              : "درخواست تسویه رد شد",
          data: {
            escrowId: id,
            status: action === "approve" ? "settled" : "service_completed",
            releasedAt: new Date().toISOString(),
            ledgerId: result.ledgerId,
          },
        });
      }
    }
  } catch {
    return NextResponse.json(
      { error: "PROCESSING_ERROR", message: "خطا در پردازش تسویه" },
      { status: 500 }
    );
  }
}
