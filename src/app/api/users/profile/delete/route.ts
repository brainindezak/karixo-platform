import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { requireCallerUser } from "@/app/api/_lib/slice";
import { logActivity } from "@/app/api/_lib/activity";
import { withRlsUserTransaction } from "@/db/rls-identity";
import {
  ACCOUNT_DELETION_CONFIRMATION_TEXT,
  performAccountDeletion,
} from "@/app/api/_lib/account-deletion";

// ─── SELF-SERVICE ACCOUNT DELETION ──────────────────────────────────────────
// Thin owner-facing wrapper over the shared deletion pipeline
// (src/app/api/_lib/account-deletion.ts): typed confirmation is verified
// HERE, then the pipeline runs under the owner's own RLS identity and the
// self-service anonymize RPC (0138). Super Admin deletion uses the same
// pipeline with the admin RPC (0140) — obligations, anonymization, session
// revocation and history preservation are identical for both callers.

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json().catch(() => ({}));
    const reason = body?.reason ? String(body.reason).trim().slice(0, 500) : null;
    // Typed intent is verified HERE, not only in the UI: a bare authenticated
    // POST (or a stray fetch) must never delete an account.
    if (body?.confirmation !== ACCOUNT_DELETION_CONFIRMATION_TEXT) {
      return NextResponse.json(
        { error: "CONFIRMATION_REQUIRED", message: "برای حذف حساب، عبارت تأیید را دقیق وارد کنید" },
        { status: 400 },
      );
    }
    const userId = auth.callerUser.user.id;

    const result = await withRlsUserTransaction(db, { kind: "user", subject: userId }, async (tx) =>
      performAccountDeletion(tx, { userId, reason, anonymizeMode: "self" }),
    );

    if (result === "missing") {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "حساب یافت نشد" },
        { status: 404 },
      );
    }
    if (result === "active_project") {
      return NextResponse.json(
        {
          error: "ACTIVE_PROJECT",
          message:
            "شما پروژه فعال یا قراردادی در جریان دارید. لطفاً ابتدا پروژه‌های فعال را تکمیل یا طبق قرارداد لغو کنید؛ سپس حذف حساب ممکن است.",
        },
        { status: 409 }
      );
    }
    if (result === "commission_due") {
      return NextResponse.json(
        {
          error: "COMMISSION_DUE",
          message:
            "کمیسیون پرداخت‌نشده دارید و تا تعیین تکلیف آن حذف حساب ممکن نیست. پس از پرداخت کمیسیون از صفحه کمیسیون، می‌توانید حساب را حذف کنید.",
        },
        { status: 409 }
      );
    }
    if (result === "open_dispute") {
      return NextResponse.json(
        {
          error: "OPEN_DISPUTE",
          message:
            "اختلاف بازی در پشتیبانی دارید. پس از بسته‌شدن پرونده اختلاف، حذف حساب ممکن است.",
        },
        { status: 409 }
      );
    }
    if (result === "pending_cancellation") {
      return NextResponse.json(
        {
          error: "PENDING_CANCELLATION",
          message:
            "درخواست لغو قرارداد در جریان تصمیم‌گیری دارید. ابتدا نتیجه آن را مشخص کنید؛ سپس حذف حساب ممکن است.",
        },
        { status: 409 }
      );
    }

    if (result === "processing") {
      return NextResponse.json({
        success: true,
        message: "درخواست حذف حساب شما در حال پردازش است.",
        data: { status: "processing" },
      });
    }

    await logActivity({
      userId,
      action: "account_deleted",
      entityType: "user",
      entityId: userId,
      metadata: { reason },
    });

    const response = NextResponse.json({
      success: true,
      message:
        "حساب شما با موفقیت حذف شد. اطلاعات مالی طبق مقررات نگهداری می‌شود. امیدواریم دوباره شما را ببینیم.",
      data: { status: "completed" },
    });
    response.cookies.set("karixo_session", "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (err) {
    console.error("[account-deletion] Error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "DELETION_ERROR", message: "خطا در حذف حساب" },
      { status: 500 }
    );
  }
}
