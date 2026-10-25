"use client";

import { useState } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  UserCog,
  ShieldCheck,
  Lock,
  Settings,
  ToggleLeft,
  Activity,
  DatabaseBackup,
  History,
  BarChart3,
  LifeBuoy,
  ShieldAlert,
  Download,
  Upload,
  ChevronLeft,
} from "lucide-react";
import { RolePanelShell, type PanelNavItem } from "@/components/staff/RolePanelShell";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatRelativeTime } from "@/core/utils/jalali";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

const navItems: PanelNavItem[] = [
  { href: "/super-admin", label: "داشبورد ارشد", icon: <LayoutDashboard size={18} /> },
  { href: "/super-admin/tickets", label: "نظارت بر تیکت‌ها", icon: <LifeBuoy size={18} /> },
  { href: "/admin/system-users", label: "مدیریت کارکنان", icon: <UserCog size={18} /> },
  { href: "/admin/roles", label: "مدیریت نقش‌ها", icon: <ShieldCheck size={18} /> },
  { href: "/admin/permissions", label: "مدیریت مجوزها", icon: <Lock size={18} /> },
  { href: "/admin/settings", label: "تنظیمات سیستم", icon: <Settings size={18} /> },
  { href: "/admin/features", label: "Feature Flags", icon: <ToggleLeft size={18} /> },
  { href: "/admin/system", label: "سلامت سیستم", icon: <Activity size={18} /> },
  { href: "/admin/activity-log", label: "فعالیت کارکنان", icon: <History size={18} /> },
  { href: "/admin/analytics", label: "گزارش کسب‌وکار", icon: <BarChart3 size={18} /> },
];

const securityEvents = [
  { id: "s1", title: "تلاش ورود مشکوک ناموفق", detail: "آی‌پی: 91.98.44.12 — مسدودسازی خودکار نرخ ورود", severity: "error", at: new Date(Date.now() - 1800000).toISOString() },
  { id: "s2", title: "ارتقای نقش کاربر سازمانی", detail: "تغییر دسترسی کاربر توسط مدیر ارشد به نقش مدیر مالی", severity: "warning", at: new Date(Date.now() - 7200000).toISOString() },
  { id: "s3", title: "نشست مدیریتی جدید", detail: "ورود موفق مدیر سیستم با تایید پیامک OTP", severity: "info", at: new Date(Date.now() - 86400000).toISOString() },
];

const severityStyles: Record<string, { badge: "danger" | "warning" | "info"; label: string }> = {
  error: { badge: "danger", label: "بحرانی" },
  warning: { badge: "warning", label: "هشدار" },
  info: { badge: "info", label: "اطلاع" },
};

export default function SuperAdminPanel() {
  const [confirm, setConfirm] = useState<"backup" | "restore" | null>(null);
  const [busy, setBusy] = useState(false);

  const runBackupAction = () => {
    setBusy(true);
    playClickTick();
    setTimeout(() => {
      playSuccessChime();
      showToast(
        "success",
        confirm === "backup"
          ? "پشتیبان‌گیری از دیتابیس با موفقیت آغاز شد."
          : "بازیابی در صف اجرا قرار گرفت و لاگ ممیزی ثبت شد."
      );
      setBusy(false);
      setConfirm(null);
    }, 800);
  };

  return (
    <RolePanelShell
      roleKey="super_admin"
      roleLabel="مدیر ارشد"
      title="مرکز فرماندهی مدیر ارشد"
      subtitle="کنترل کل سیستم، امنیت زیرساخت، نقش‌ها و پایگاه داده"
      navItems={navItems}
      accent="red"
    >
      <ToastContainer />
      <div className="space-y-6 font-sans">
        {/* Backup & Restore */}
        <section>
          <h2 className="text-base font-bold mb-4 text-white">پشتیبان‌گیری و بازیابی پایگاه داده</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 card-lift">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mb-4">
                <DatabaseBackup size={20} />
              </div>
              <h3 className="font-bold text-sm text-white mb-1">تهیه نسخه پشتیبان پایگاه داده (PostgreSQL)</h3>
              <p className="text-xs text-zinc-400 leading-relaxed mb-4">
                آخرین بک‌آپ کامل: <span className="text-white font-bold">امروز، ساعت ۰۳:۰۰ بامداد</span>
              </p>
              <Button size="sm" className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl" onClick={() => setConfirm("backup")}>
                <Download size={14} className="ml-1" />
                اجرای پشتیبان‌گیری فوری
              </Button>
            </div>

            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 card-lift">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 flex items-center justify-center mb-4">
                <Upload size={20} />
              </div>
              <h3 className="font-bold text-sm text-white mb-1">بازیابی اطلاعات از نسخه پشتیبان</h3>
              <p className="text-xs text-zinc-400 leading-relaxed mb-4">
                بازیابی، داده‌های فعلی را با نسخه بایگانی جایگزین می‌نماید و صرفاً توسط مدیر ارشد مجاز است.
              </p>
              <Button variant="danger" size="sm" className="text-xs font-bold rounded-xl" onClick={() => setConfirm("restore")}>
                <Upload size={14} className="ml-1" />
                شروع فرآیند بازیابی
              </Button>
            </div>
          </div>
        </section>

        {/* Security report */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold flex items-center gap-2 text-white">
              <ShieldAlert size={18} className="text-red-400" />
              رویدادهای امنیتی و دسترسی‌های حساس
            </h2>
            <Link href="/admin/activity-log" className="text-xs text-blue-400 hover:underline flex items-center gap-1">
              مشاهده لاگ ممیزی کامل
              <ChevronLeft size={13} />
            </Link>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl overflow-hidden shadow-xl">
            {securityEvents.map((event, i) => {
              const style = severityStyles[event.severity];
              return (
                <div
                  key={event.id}
                  className={`flex items-center justify-between gap-4 px-5 py-4 ${
                    i < securityEvents.length - 1 ? "border-b border-zinc-800/60" : ""
                  } hover:bg-zinc-900/80 transition-colors`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-bold text-xs sm:text-sm text-white">{event.title}</span>
                      <Badge variant={style.badge} size="sm">{style.label}</Badge>
                    </div>
                    <p className="text-xs text-zinc-400">{event.detail}</p>
                  </div>
                  <span className="text-[10px] text-zinc-500 shrink-0">{formatRelativeTime(event.at)}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        onConfirm={runBackupAction}
        title={confirm === "backup" ? "اجرای پشتیبان‌گیری فوری دیتابیس؟" : "بازیابی اطلاعات؟"}
        description={
          confirm === "backup"
            ? "یک اسنپ‌شات کامل از پایگاه داده و جدول‌های مالی و کاربران تولید خواهد شد."
            : "تمامی رکوردهای فعلی با نسخه فایل بک‌آپ جایگزین خواهند شد."
        }
        confirmText={confirm === "backup" ? "شروع پشتیبان‌گیری" : "تایید بازیابی"}
        variant={confirm === "restore" ? "danger" : "warning"}
        loading={busy}
      />
    </RolePanelShell>
  );
}
