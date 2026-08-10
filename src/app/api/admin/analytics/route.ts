import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../../_lib/authorization";

export async function GET(req: NextRequest, ) {
  const auth = await requireStaffAccess(req, "admin.users.view");
  if (!auth.ok) return auth.res;

  return NextResponse.json({
    success: true,
    data: {
      // Revenue over last 7 days (toman)
      revenueByDay: [
        { day: "شنبه", value: 12500000 },
        { day: "یکشنبه", value: 18200000 },
        { day: "دوشنبه", value: 9800000 },
        { day: "سه‌شنبه", value: 22400000 },
        { day: "چهارشنبه", value: 17600000 },
        { day: "پنجشنبه", value: 28900000 },
        { day: "جمعه", value: 14300000 },
      ],
      // Requests by category
      requestsByCategory: [
        { label: "تاسیسات", value: 842, color: "#3b82f6" },
        { label: "نظافت", value: 655, color: "#22c55e" },
        { label: "دیجیتال", value: 512, color: "#f59e0b" },
        { label: "ساختمان", value: 438, color: "#ef4444" },
        { label: "خودرو", value: 290, color: "#a855f7" },
        { label: "سایر", value: 153, color: "#71717a" },
      ],
      // Conversion funnel
      funnel: [
        { label: "بازدید", value: 48200 },
        { label: "ثبت‌نام", value: 3250 },
        { label: "درخواست", value: 2890 },
        { label: "پیشنهاد", value: 2140 },
        { label: "پرداخت", value: 1680 },
        { label: "تکمیل", value: 1420 },
      ],
      kpis: {
        registrationRate: 6.7,
        offerConversion: 73.4,
        paymentSuccess: 94.2,
        avgTicketSize: 685000,
        activeSpecialists: 340,
        monthlyRevenue: 123700000,
      },
    },
  });
}
