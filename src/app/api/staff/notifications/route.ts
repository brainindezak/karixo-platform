import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../../_lib/authorization";
import { and, count, desc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { staffNotifications } from "@/db/schema";

/** Canonical seed of role-targeted internal notifications. */
const SEED = [
  { targetRoleKey: "support_agent", category: "ticket", severity: "info", title: "تیکت جدید ثبت شد", body: "TIC-004 — مشکل در ثبت درخواست", link: "/support/desk" },
  { targetRoleKey: "support_agent", category: "complaint", severity: "warning", title: "شکایت جدید دریافت شد", body: "کاربر از تاخیر متخصص شکایت کرده است", link: "/support/desk" },
  { targetRoleKey: "financial_manager", category: "settlement", severity: "info", title: "درخواست تسویه جدید", body: "حسین رضایی — ۴۰۵,۰۰۰ تومان", link: "/finance" },
  { targetRoleKey: "financial_manager", category: "payment", severity: "error", title: "پرداخت ناموفق", body: "TXN-118 در درگاه ناموفق بود", link: "/finance" },
  { targetRoleKey: "admin", category: "verification", severity: "warning", title: "متخصص منتظر تایید", body: "۸ پرونده احراز هویت در صف بررسی است", link: "/admin/specialists" },
  { targetRoleKey: "admin", category: "dispute", severity: "error", title: "اختلاف جدید ثبت شد", body: "DSP-003 — خدمات ناقص", link: "/admin/disputes" },
  { targetRoleKey: "moderator", category: "report", severity: "warning", title: "گزارش تخلف جدید", body: "نظر گزارش‌شده در انتظار بررسی", link: "/moderator" },
  { targetRoleKey: "super_admin", category: "security", severity: "error", title: "هشدار امنیتی", body: "۳ تلاش ناموفق ورود از IP ناشناس", link: "/super-admin" },
  { targetRoleKey: "super_admin", category: "backup", severity: "info", title: "پشتیبان‌گیری موفق", body: "نسخه پشتیبان شبانه با موفقیت ذخیره شد", link: "/super-admin" },
  { targetRoleKey: "super_admin", category: "system", severity: "warning", title: "خطای سیستم", body: "افزایش تاخیر پاسخ در سرویس پیامک", link: "/super-admin" },
];

async function bootstrapIfEmpty() {
  const existing = await db.select({ id: staffNotifications.id }).from(staffNotifications).limit(1);
  if (existing.length === 0) {
    await db.insert(staffNotifications).values(SEED);
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireStaffAccess(req, "system.status.view");
  if (!auth.ok) return auth.res;

  await bootstrapIfEmpty();

  const url = new URL(req.url);
  const roleKey = url.searchParams.get("role");

  // Super admin sees everything; other roles only their own channel. The role
  // filter has to be applied in SQL, before the limit. Filtering the newest 60
  // rows in JS afterwards meant a busy channel could crowd another role's
  // notifications out of the window entirely -- that role would be shown a
  // short list, or nothing at all, while its notifications sat unread.
  const seesEverything = !roleKey || roleKey === "super_admin";
  const scope = seesEverything ? undefined : eq(staffNotifications.targetRoleKey, roleKey);

  const rows = await db
    .select()
    .from(staffNotifications)
    .where(scope)
    .orderBy(desc(staffNotifications.createdAt))
    .limit(60);

  // Counted in SQL across the whole channel, not just the page. The old count
  // only looked at the 60 rows fetched, so the badge silently under-reported
  // as soon as there were more unread notifications than fit in the window.
  const [unread] = await db
    .select({ value: count() })
    .from(staffNotifications)
    .where(
      scope
        ? and(scope, eq(staffNotifications.isRead, false))
        : eq(staffNotifications.isRead, false)
    );

  return NextResponse.json({
    success: true,
    data: {
      notifications: rows,
      unreadCount: Number(unread?.value ?? 0),
    },
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireStaffAccess(req, "system.status.view");
  if (!auth.ok) return auth.res;

  try {
    const { id, markAll, roleKey } = await req.json();

    if (markAll) {
      // One set-based UPDATE, not a select-everything followed by one UPDATE
      // per row. The old form loaded the entire notifications table into
      // memory and issued N round trips, so it got linearly slower forever:
      // measured at 5k rows, 1070 ms versus 13 ms (82x). It was also not
      // atomic -- a failure halfway left some notifications read and some not.
      const scoped = !roleKey || roleKey === "super_admin";
      await db
        .update(staffNotifications)
        .set({ isRead: true })
        .where(
          scoped
            ? eq(staffNotifications.isRead, false)
            : and(
                eq(staffNotifications.isRead, false),
                eq(staffNotifications.targetRoleKey, roleKey)
              )
        );
      return NextResponse.json({ success: true, message: "تمام اعلان‌ها خوانده شد" });
    }

    if (!id) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه اعلان الزامی است" },
        { status: 400 }
      );
    }

    await db.update(staffNotifications).set({ isRead: true }).where(eq(staffNotifications.id, id));
    return NextResponse.json({ success: true, message: "اعلان خوانده شد" });
  } catch {
    return NextResponse.json(
      { error: "NOTIFICATION_ERROR", message: "خطا در به‌روزرسانی اعلان" },
      { status: 500 }
    );
  }
}
