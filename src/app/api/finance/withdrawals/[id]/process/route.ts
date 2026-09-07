import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { settlements, transactions, specialistProfiles, users } from "@/db/schema";
import { requireStaffAccess } from "../../../../_lib/authorization";
import { requireRecentStepUp } from "../../../../_lib/step-up";
import { walletService } from "@/services/wallet/wallet-service";
import { createNotification } from "../../../../_lib/notify";
import { logActivity } from "../../../../_lib/activity";
import { writeFinancialAudit } from "@/services/finance/ledger-service";
import { toMinorAllowZero } from "@/core/finance/money";
import { isUuid } from "@/core/validation/identifiers";

// ─── WITHDRAWAL PROCESSING (STAFF) ─────────────────────────────────────────
// POST /api/finance/withdrawals/[id]/process  { action: "approve" | "reject" }
//
// Financial managers / admins process a specialist's payout request:
//   approve → settlement completed (payout done via the bank provider seam)
//   reject  → settlement failed + the held amount returns to the wallet
//
// The wallet mutation is atomic with the status transition.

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
    return NextResponse.json({ error: "NOT_FOUND", message: "درخواست برداشت یافت نشد" }, { status: 404 });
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
      const [settlement] = await tx
        .select()
        .from(settlements)
        .where(eq(settlements.id, id))
        .for("update")
        .limit(1);
      if (!settlement) return { kind: "not_found" as const };

      if (!["pending", "processing"].includes(settlement.status)) {
        return { kind: "state_conflict" as const };
      }

      const [profile] = await tx
        .select({ id: specialistProfiles.id, userId: specialistProfiles.userId })
        .from(specialistProfiles)
        .where(eq(specialistProfiles.id, settlement.specialistId))
        .limit(1);
      if (!profile) return { kind: "not_found" as const };

      const now = new Date();
      const settledStatus = action === "approve" ? "completed" : "failed";

      await tx
        .update(settlements)
        .set({ status: settledStatus, processedAt: now, updatedAt: now })
        .where(eq(settlements.id, settlement.id));

      const [ledger] = await tx
        .update(transactions)
        .set({
          status: action === "approve" ? "settled" : "cancelled",
          settledAt: action === "approve" ? now : null,
          description:
            action === "approve"
              ? "برداشت پردازش و پرداخت شد"
              : "درخواست برداشت رد شد",
          updatedAt: now,
        })
        .where(eq(transactions.id, settlement.transactionId))
        .returning();

      // Rejection returns the held amount to the wallet.
      if (action === "reject") {
        const credited = await walletService.credit(
          profile.userId,
          Number(settlement.amount),
          tx as never
        );
        if (!credited) return { kind: "wallet_error" as const };
      }

      return { kind: "ok" as const, settlement, profile, ledger };
    });

    switch (result.kind) {
      case "not_found":
        return NextResponse.json(
          { error: "NOT_FOUND", message: "درخواست برداشت یافت نشد" },
          { status: 404 }
        );
      case "state_conflict":
        return NextResponse.json(
          { error: "STATE_CONFLICT", message: "این درخواست قبلاً پردازش شده است" },
          { status: 409 }
        );
      case "wallet_error":
        return NextResponse.json(
          { error: "WALLET_ERROR", message: "خطا در بازگشت مبلغ به حسابداری تسویه" },
          { status: 500 }
        );
      case "ok": {
        const [user] = await db
          .select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
          .from(users)
          .where(eq(users.id, result.profile.userId))
          .limit(1);

        const amount = Number(result.settlement.amount);
        await createNotification({
          userId: result.profile.userId,
          type: "payment",
          title: action === "approve" ? "برداشت پرداخت شد" : "درخواست برداشت رد شد",
          body:
            action === "approve"
              ? `مبلغ ${amount.toLocaleString("fa-IR")} تومان به حساب بانکی شما واریز شد`
              : `مبلغ ${amount.toLocaleString("fa-IR")} تومان به مبالغ تسویه‌شده بازگشت`,
          link: "/specialist/earnings",
        });

        await logActivity({
          userId: staff.ctx.user.id,
          action: action === "approve" ? "withdrawal_approved" : "withdrawal_rejected",
          entityType: "settlement",
          entityId: result.settlement.id,
          metadata: {
            specialistId: result.profile.id,
            amount,
            specialistName: user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() : null,
          },
        });

        await writeFinancialAudit({
          actorId: staff.ctx.user.id,
          actorRole: staff.ctx.user.role,
          action: action === "approve" ? "withdrawal_approved" : "withdrawal_rejected",
          entityType: "settlement",
          entityId: result.settlement.id,
          amountMinor: toMinorAllowZero(amount),
          metadata: { specialistId: result.profile.id },
        });

        return NextResponse.json({
          success: true,
          message:
            action === "approve"
              ? "برداشت تایید و پرداخت شد"
              : "درخواست برداشت رد شد و مبلغ به حسابداری تسویه بازگشت",
          data: {
            id: result.settlement.id,
            status: action === "approve" ? "completed" : "failed",
            processedAt: result.settlement.processedAt?.toISOString() ?? null,
          },
        });
      }
    }
  } catch {
    return NextResponse.json(
      { error: "PROCESSING_ERROR", message: "خطا در پردازش درخواست برداشت" },
      { status: 500 }
    );
  }
}
