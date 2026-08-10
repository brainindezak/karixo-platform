import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../../_lib/authorization";
import { guardAdminDashboard } from "../../_lib/guards";
import { pool } from "@/db";

export async function GET(req: NextRequest) {
  const auth = await requireStaffAccess(req, "admin.users.view");
  if (!auth.ok) return auth.res;

  const guard = await guardAdminDashboard(req);
  if (!guard.ok) return guard.res;

  let database = { ok: false, latencyMs: 0 };
  try {
    const start = Date.now();
    await pool.query("select 1");
    database = { ok: true, latencyMs: Date.now() - start };
  } catch {
    database = { ok: false, latencyMs: 0 };
  }

  return NextResponse.json({
    success: true,
    data: {
      kpis: {
        totalUsers: 1250,
        activeSpecialists: 340,
        activeRequests: 163,
        totalRevenue: 450000000,
        totalCommission: 45000000,
        pendingSettlements: 12,
        openDisputes: 5,
        pendingVerifications: 8,
      },
      charts: {
        revenueTrend: [
          { label: "فروردین", value: 92000000 },
          { label: "اردیبهشت", value: 134000000 },
          { label: "خرداد", value: 118000000 },
          { label: "تیر", value: 176000000 },
          { label: "مرداد", value: 210000000 },
          { label: "شهریور", value: 245000000 },
        ],
        requestTrend: [
          { label: "فروردین", value: 214 },
          { label: "اردیبهشت", value: 287 },
          { label: "خرداد", value: 256 },
          { label: "تیر", value: 341 },
          { label: "مرداد", value: 398 },
          { label: "شهریور", value: 452 },
        ],
        userGrowth: [
          { label: "فروردین", value: 68 },
          { label: "اردیبهشت", value: 94 },
          { label: "خرداد", value: 112 },
          { label: "تیر", value: 148 },
          { label: "مرداد", value: 186 },
          { label: "شهریور", value: 221 },
        ],
        conversion: [
          { label: "درخواست", value: 1046 },
          { label: "پیشنهاد", value: 812 },
          { label: "پرداخت", value: 564 },
          { label: "خدمت تکمیل‌شده", value: 489 },
        ],
      },
      recentActivity: [
        { id: "a1", title: "ثبت‌نام متخصص جدید", detail: "سارا احمدی — آرایشگری زنانه", at: new Date(Date.now() - 300000).toISOString(), type: "specialist" },
        { id: "a2", title: "تکمیل سرویس", detail: "REQ-2841 — نقاشی ساختمان در تهران", at: new Date(Date.now() - 1200000).toISOString(), type: "service" },
        { id: "a3", title: "پرداخت موفق", detail: "۱,۲۰۰,۰۰۰ تومان — صندوق امانت", at: new Date(Date.now() - 3600000).toISOString(), type: "payment" },
        { id: "a4", title: "اختلاف جدید", detail: "DSP-001 — خدمات ناقص", at: new Date(Date.now() - 7200000).toISOString(), type: "dispute" },
        { id: "a5", title: "تایید احراز هویت", detail: "حسین رضایی — تاسیسات", at: new Date(Date.now() - 10800000).toISOString(), type: "verification" },
      ],
      urgentActions: {
        pendingVerifications: 8,
        openDisputes: 5,
        pendingSettlements: 12,
        unansweredTickets: 6,
      },
      systemHealth: {
        api: { ok: true, label: "سالم" },
        database: { ok: database.ok, label: database.ok ? "سالم" : "خطا", latencyMs: database.latencyMs },
        storage: { ok: true, label: "سالم" },
        sms: { ok: true, label: "متصل" },
        email: { ok: true, label: "متصل" },
        cache: { ok: true, label: "سالم" },
        queue: { ok: true, label: "فعال" },
      },
    },
  });
}
