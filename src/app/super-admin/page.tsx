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
  ShieldAlert,
  Download,
  Upload,
  ChevronLeft,
} from "lucide-react";
import { RolePanelShell, type PanelNavItem } from "@/components/staff/RolePanelShell";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast } from "@/components/ui/Toast";
import { formatRelativeTime } from "@/core/utils/jalali";

const navItems: PanelNavItem[] = [
  { href: "/super-admin", label: "داشبورد ارشد", icon: <LayoutDashboard size={18} /> },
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
  { id: "s1", title: "۳ تلاش ناموفق ورود", detail: "IP: 91.98.44.12 — کاربر: پشتیبان علی", severity: "error", at: new Date(Date.now() - 1800000).toISOString() },
  { id: "s2", title: "تغییر نقش کاربر داخلی", detail: "نسترن قاسمی → مدیر مالی", severity: "warning", at: new Date(Date.now() - 7200000).toISOString() },
  { id: "s3", title: "ورود از دستگاه جدید", detail: "مدیر ارشد — Chrome / Windows", severity: "info", at: new Date(Date.now() - 86400000).toISOString() },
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
    setTimeout(() => {
      showToast(
        "success",
        confirm === "backup"
          ? "پشتیبان‌گیری آغاز شد. پس از اتمام، اعلان دریافت می‌کنید."
          : "بازیابی در صف اجرا قرار گرفت و در گزارش حسابرسی ثبت شد."
      );
      setBusy(false);
      setConfirm(null);
    }, 900);
  };

  return (
    <RolePanelShell
      roleKey="super_admin"
      roleLabel="مدیر ارشد"
      title="پنل مدیر ارشد"
      subtitle="کنترل کامل سیستم، امنیت، نقش‌ها و زیرساخت"
      navItems={navItems}
      accent="red"
    >
      {/* Backup & Restore */}
      <section>
        <h2 className="text-lg font-bold mb-4">پشتیبان‌گیری و بازیابی</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
            <div className="w-11 h-11 rounded-2xl bg-[#22c55e]/10 text-[#22c55e] flex items-center justify-center mb-4">
              <DatabaseBackup size={20} />
            </div>
            <h3 className="font-bold mb-1">پشتیبان‌گیری دیتابیس</h3>
            <p className="text-xs text-[#a1a1aa] leading-relaxed mb-4">
              آخرین نسخه پشتیبان: <span className="text-[#fafafa]">۶ ساعت پیش</span> — زمان‌بندی خودکار: روزانه ۰۳:۰۰
            </p>
            <Button size="sm" onClick={() => setConfirm("backup")}>
              <Download size={14} />
              اجرای پشتیبان‌گیری فوری
            </Button>
          </div>

          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
            <div className="w-11 h-11 rounded-2xl bg-[#f59e0b]/10 text-[#f59e0b] flex items-center justify-center mb-4">
              <Upload size={20} />
            </div>
            <h3 className="font-bold mb-1">بازیابی از نسخه پشتیبان</h3>
            <p className="text-xs text-[#a1a1aa] leading-relaxed mb-4">
              بازیابی، داده‌های فعلی را جایگزین می‌کند. این عملیات فقط برای مدیر ارشد در دسترس است.
            </p>
            <Button variant="danger" size="sm" onClick={() => setConfirm("restore")}>
              <Upload size={14} />
              شروع بازیابی
            </Button>
          </div>
        </div>
      </section>

      {/* Security report */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <ShieldAlert size={18} className="text-[#ef4444]" />
            گزارش امنیت
          </h2>
          <Link href="/admin/activity-log" className="text-xs text-[#3b82f6] hover:underline flex items-center gap-1">
            گزارش کامل
            <ChevronLeft size={13} />
          </Link>
        </div>

        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl overflow-hidden">
          {securityEvents.map((event, i) => {
            const style = severityStyles[event.severity];
            return (
              <div
                key={event.id}
                className={`flex items-center justify-between gap-4 px-5 py-4 ${
                  i < securityEvents.length - 1 ? "border-b border-[#27272a]" : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm">{event.title}</span>
                    <Badge variant={style.badge} size="sm">{style.label}</Badge>
                  </div>
                  <p className="text-xs text-[#71717a] mt-1">{event.detail}</p>
                </div>
                <span className="text-[10px] text-[#52525b] shrink-0">{formatRelativeTime(event.at)}</span>
              </div>
            );
          })}
        </div>
      </section>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={runBackupAction}
        title={confirm === "backup" ? "اجرای پشتیبان‌گیری فوری؟" : "بازیابی از نسخه پشتیبان؟"}
        description={
          confirm === "backup"
            ? "یک نسخه کامل از دیتابیس تهیه می‌شود. این عملیات ممکن است چند دقیقه طول بکشد."
            : "تمام داده‌های فعلی با نسخه پشتیبان جایگزین می‌شود. این عملیات غیرقابل بازگشت است."
        }
        confirmText={confirm === "backup" ? "شروع پشتیبان‌گیری" : "تایید بازیابی"}
        variant={confirm === "restore" ? "danger" : "warning"}
        loading={busy}
      />
    </RolePanelShell>
  );
}
