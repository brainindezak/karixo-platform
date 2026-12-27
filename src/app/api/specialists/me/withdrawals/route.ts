import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { settlements } from "@/db/schema";
import { requireCallerUser } from "../../../_lib/slice";
import { getSpecialistContext } from "../../../_lib/specialist";

// ─── SPECIALIST SETTLEMENT HISTORY API ──────────────────────────────────────
// GET  /api/specialists/me/withdrawals        → historical settlement record
// POST /api/specialists/me/withdrawals        → retired (410): under the v2
//        direct-payment model the platform holds no specialist balance, so
//        there is nothing to withdraw. Legacy rows stay readable here and
//        are processed by staff through the finance panel.

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" },
      { status: 403 }
    );
  }

  return runWithRlsUserIdentity({ kind: "user", subject: auth.callerUser.user.id }, async () => {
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
  });
}

// ─── Withdrawal creation retired ────────────────────────────────────────────
// Under the v2 direct-payment model Karixo never holds specialist earnings:
// the contract amount settles directly between customer and specialist, so
// there is no platform balance to withdraw. Creating a new payout request
// is permanently disabled (410); GET above keeps the historical settlement
// record readable, and staff process legacy rows through the finance panel.
export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" },
      { status: 403 }
    );
  }

  return NextResponse.json(
    {
      error: "WITHDRAWAL_DISABLED",
      message: "برداشت وجه از پلتفرم فعال نیست؛ مبلغ قرارداد مستقیماً بین مشتری و متخصص تسویه می‌شود و موجودی درآمدی روی پلتفرم نگهداری نمی‌شود.",
    },
    { status: 410 }
  );
}
