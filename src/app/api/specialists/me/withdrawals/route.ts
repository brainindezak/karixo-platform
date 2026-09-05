import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { settlements, transactions, specialistBankCards, wallets } from "@/db/schema";
import { requireCallerUser } from "../../../_lib/slice";
import { getSpecialistContext } from "../../../_lib/specialist";
import { logActivity } from "../../../_lib/activity";
import { writeFinancialAudit } from "@/services/finance/ledger-service";
import { PLATFORM_CURRENCY, toMinorAllowZero } from "@/core/finance/money";
import { walletService } from "@/services/wallet/wallet-service";
import { createNotification } from "../../../_lib/notify";
import { requireCapability } from "../../../_lib/capability";

// ─── SPECIALIST WITHDRAWAL API ──────────────────────────────────────────────
// GET /api/specialists/me/withdrawals        → history (date/amount/status)
// POST /api/specialists/me/withdrawals       → request a payout
//
// Flow: request → system checks available balance → amount is debited and
// held → staff approves (payout) or rejects (refund to wallet).
//
// The raw settlement amount never comes from thin air: the wallet debit is
// atomic with the settlement insert.

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" },
      { status: 403 }
    );
  }

  const ctx = await getSpecialistContext(auth.callerUser);
  if (!ctx) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "پروفایل متخصص برای این حساب یافت نشد" },
      { status: 404 }
    );
  }

  const rows = await db
    .select()
    .from(settlements)
    .where(eq(settlements.specialistId, ctx.profile.id))
    .orderBy(desc(settlements.createdAt));

  return NextResponse.json({
    success: true,
    data: rows.map((s) => ({
      id: s.id,
      amount: Number(s.amount),
      status: s.status,
      bankInfo: s.bankInfo,
      processedAt: s.processedAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
    })),
  });
}

const MIN_WITHDRAWAL = 50000;
const MAX_WITHDRAWAL = 1000000000;

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" },
      { status: 403 }
    );
  }

  // Capability gate (§I.3.1 / §I.3.4): re-resolved on EVERY call and never
  // cached, so an account suspended mid-flight loses this action at the next
  // request rather than at the next page load. `hidden` is refused exactly
  // like `locked` — hiding a module in the UI never permits it by URL.
  const capGate = await requireCapability(auth.callerUser, "payout");
  if (!capGate.ok) return capGate.res;

  const ctx = await getSpecialistContext(auth.callerUser);
  if (!ctx) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "پروفایل متخصص برای این حساب یافت نشد" },
      { status: 404 }
    );
  }

  try {
    const body = await req.json();
    const amount = Number(body.amount);
    const cardId = body.cardId ? String(body.cardId) : null;

    if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL || amount > MAX_WITHDRAWAL) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "مبلغ برداشت باید بین ۵۰,۰۰۰ تا ۱,۰۰۰,۰۰۰,۰۰۰ تومان باشد" },
        { status: 400 }
      );
    }

    // Destination card: the default verified card (or the explicit one).
    let card = null;
    if (cardId) {
      const [c] = await db
        .select()
        .from(specialistBankCards)
        .where(eq(specialistBankCards.id, cardId))
        .limit(1);
      if (!c || c.specialistId !== ctx.profile.id) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "کارت مقصد معتبر نیست" },
          { status: 400 }
        );
      }
      card = c;
    } else {
      const [c] = await db
        .select()
        .from(specialistBankCards)
        .where(eq(specialistBankCards.specialistId, ctx.profile.id))
        .orderBy(desc(specialistBankCards.isDefault), desc(specialistBankCards.createdAt))
        .limit(1);
      card = c;
    }

    if (!card) {
      return NextResponse.json(
        { error: "NO_BANK_CARD", message: "ابتدا یک کارت بانکی تاییدشده ثبت کنید" },
        { status: 409 }
      );
    }
    if (card.verificationStatus !== "approved") {
      return NextResponse.json(
        { error: "CARD_NOT_VERIFIED", message: "کارت مقصد هنوز تایید نشده است" },
        { status: 409 }
      );
    }

    // Atomic: debit the available balance + create the settlement record +
    // create the ledger row. Insufficient balance → nothing is written.
    try {
      const result = await db.transaction(async (tx) => {
        // Serialize concurrent payout requests per specialist. The available
        // balance is derived from SUM(ledger), so without a row lock two
        // parallel requests could both pass the balance check and overspend
        // (ledger would end up negative). Locking the payable-cache row makes
        // the read-then-write atomic.
        await tx
          .insert(wallets)
          .values({
            id: `wal_${ctx.user.id}`,
            userId: ctx.user.id,
            availableBalance: "0",
            lockedBalance: "0",
            currency: PLATFORM_CURRENCY,
          })
          .onConflictDoNothing();
        await tx
          .select()
          .from(wallets)
          .where(eq(wallets.userId, ctx.user.id))
          .for("update")
          .limit(1);

        const snapshot = await walletService.debit(ctx.user.id, amount, tx as never);
        if (!snapshot) {
          return { kind: "insufficient" as const };
        }

        const [ledger] = await tx
          .insert(transactions)
          .values({
            userId: ctx.user.id,
            amount: amount.toFixed(2),
            commissionAmount: "0",
            settlementAmount: amount.toFixed(2),
            type: "settlement",
            method: "manual_settlement",
            status: "created",
            description: "درخواست واریز مبلغ تسویه‌شده به شبا",
          })
          .returning();

        const [settlement] = await tx
          .insert(settlements)
          .values({
            specialistId: ctx.profile.id,
            transactionId: ledger.id,
            amount: amount.toFixed(2),
            status: "pending",
            bankInfo: {
              bankName: card.bankName,
              cardHolderName: card.cardHolderName,
              maskedPan: card.maskedPan,
              iban: card.iban,
              cardId: card.id,
            },
          })
          .returning();

        return { kind: "ok" as const, settlement, amount };
      });

      if (result.kind === "insufficient") {
        return NextResponse.json(
          { error: "INSUFFICIENT_BALANCE", message: "مبلغ قابل واریز به شبا کافی نیست" },
          { status: 409 }
        );
      }

      await logActivity({
        userId: auth.callerUser.user.id,
        action: "withdrawal_requested",
        entityType: "settlement",
        entityId: result.settlement.id,
        metadata: { amount: result.amount },
      });

      await writeFinancialAudit({
        actorId: auth.callerUser.user.id,
        actorRole: auth.callerUser.user.role,
        action: "payout_requested",
        entityType: "settlement",
        entityId: result.settlement.id,
        amountMinor: toMinorAllowZero(result.amount),
      });

      // Notify finance staff (role-targeted) + the specialist.
      await createNotification({
        userId: ctx.user.id,
        type: "payment",
        title: "درخواست برداشت ثبت شد",
        body: `مبلغ ${result.amount.toLocaleString("fa-IR")} تومان در انتظار پردازش است`,
        link: "/specialist/earnings",
      });

      return NextResponse.json({
        success: true,
        message: "درخواست برداشت ثبت شد و در انتظار پردازش است",
        data: {
          id: result.settlement.id,
          amount: result.amount,
          status: result.settlement.status,
          createdAt: result.settlement.createdAt.toISOString(),
        },
      });
    } catch {
      return NextResponse.json(
        { error: "WITHDRAWAL_ERROR", message: "خطا در ثبت درخواست برداشت" },
        { status: 500 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات برداشت معتبر نیست" },
      { status: 400 }
    );
  }
}
