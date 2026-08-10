import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../../_lib/authorization";
import { guardStaffDashboard } from "../../_lib/guards";
import { pool } from "@/db";

export interface StaffKpi {
  label: string;
  value: string;
  tone: "blue" | "green" | "amber" | "red" | "purple";
  hint?: string;
}

/**
 * Returns KPIs scoped to the requesting role.
 * Each role only receives metrics relevant to its responsibilities.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaffAccess(req, "system.status.view");
  if (!auth.ok) return auth.res;

  const guard = await guardStaffDashboard(req);
  if (!guard.ok) return guard.res;

  const url = new URL(req.url);
  const role = url.searchParams.get("role") || "admin";

  let dbOk = false;
  let dbLatency = 0;
  try {
    const start = Date.now();
    await pool.query("select 1");
    dbLatency = Date.now() - start;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const byRole: Record<string, StaffKpi[]> = {
    financial_manager: [
      { label: "درآمد امروز", value: "۱۸,۴۰۰,۰۰۰ تومان", tone: "green", hint: "۱۲٪ رشد نسبت به دیروز" },
      { label: "تسویه‌های معلق", value: "۱۲", tone: "amber", hint: "۴,۸۶۰,۰۰۰ تومان" },
      { label: "کمیسیون امروز", value: "۱,۸۴۰,۰۰۰ تومان", tone: "blue" },
      { label: "موجودی Escrow", value: "۸۵,۲۰۰,۰۰۰ تومان", tone: "purple", hint: "۳۱ تراکنش فعال" },
      { label: "بازگشت وجه در انتظار", value: "۳", tone: "red" },
      { label: "پرداخت ناموفق امروز", value: "۲", tone: "red" },
    ],
    support_agent: [
      { label: "تیکت‌های باز", value: "۶", tone: "blue" },
      { label: "میانگین زمان پاسخ", value: "۲۴ دقیقه", tone: "green", hint: "هدف: زیر ۳۰ دقیقه" },
      { label: "شکایات فعال", value: "۴", tone: "amber" },
      { label: "منتظر پاسخ کاربر", value: "۳", tone: "purple" },
      { label: "حل‌شده امروز", value: "۹", tone: "green" },
      { label: "تیکت اولویت بالا", value: "۲", tone: "red" },
    ],
    moderator: [
      { label: "متخصص منتظر تایید", value: "۸", tone: "amber" },
      { label: "مدارک در صف بررسی", value: "۱۴", tone: "blue" },
      { label: "گزارش تخلف باز", value: "۵", tone: "red" },
      { label: "نظرات گزارش‌شده", value: "۷", tone: "purple" },
      { label: "تعلیق‌های فعال", value: "۲", tone: "red" },
      { label: "تاییدشده امروز", value: "۱۱", tone: "green" },
    ],
    admin: [
      { label: "کاربران جدید امروز", value: "۲۳", tone: "blue" },
      { label: "متخصصان جدید", value: "۶", tone: "green" },
      { label: "اختلافات باز", value: "۵", tone: "red" },
      { label: "تیکت‌های بدون پاسخ", value: "۶", tone: "amber" },
      { label: "درخواست‌های فعال", value: "۱۶۳", tone: "purple" },
      { label: "احراز در انتظار", value: "۸", tone: "amber" },
    ],
    super_admin: [
      { label: "کل کاربران", value: "۱,۲۵۰", tone: "blue" },
      { label: "کارکنان فعال", value: "۵", tone: "green" },
      { label: "درآمد کل", value: "۴۵۰M تومان", tone: "green" },
      { label: "هشدارهای امنیتی", value: "۱", tone: "red" },
      { label: "وضعیت دیتابیس", value: dbOk ? `سالم (${dbLatency}ms)` : "قطع", tone: dbOk ? "green" : "red" },
      { label: "آخرین پشتیبان‌گیری", value: "۶ ساعت پیش", tone: "purple" },
    ],
  };

  return NextResponse.json({
    success: true,
    data: {
      role,
      kpis: byRole[role] || byRole.admin,
      systemOk: dbOk,
    },
  });
}
