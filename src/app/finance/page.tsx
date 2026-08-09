"use client";

import Link from "next/link";
import {
  LayoutDashboard,
  Receipt,
  ShieldCheck,
  Wallet,
  Percent,
  RotateCcw,
  FileSpreadsheet,
  TicketPercent,
  Download,
  ChevronLeft,
} from "lucide-react";
import { RolePanelShell, type PanelNavItem } from "@/components/staff/RolePanelShell";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { showToast } from "@/components/ui/Toast";
import { formatToman } from "@/core/utils/jalali";

const navItems: PanelNavItem[] = [
  { href: "/finance", label: "داشبورد مالی", icon: <LayoutDashboard size={18} /> },
  { href: "/admin/finance", label: "تراکنش‌ها", icon: <Receipt size={18} /> },
  { href: "/admin/reports/finance", label: "گزارش مالی", icon: <FileSpreadsheet size={18} /> },
];

const escrowRows = [
  { id: "ESC-118", client: "علی محمدی", specialist: "حسین رضایی", amount: 450000, status: "held", statusLabel: "در امانت" },
  { id: "ESC-119", client: "مریم حسینی", specialist: "مهدی کریمی", amount: 1200000, status: "release", statusLabel: "درخواست آزادسازی" },
  { id: "ESC-120", client: "احمد کریمی", specialist: "رضا احمدی", amount: 950000, status: "held", statusLabel: "در امانت" },
];

const settlementRows = [
  { id: "SET-045", specialist: "حسین رضایی", amount: 405000, days: 1 },
  { id: "SET-046", specialist: "مهدی کریمی", amount: 765000, days: 2 },
  { id: "SET-047", specialist: "رضا احمدی", amount: 855000, days: 3 },
];

const discountCodes = [
  { code: "KARIXO10", type: "درصدی", value: "۱۰٪", used: 142, limit: 500, active: true },
  { code: "WELCOME50", type: "مبلغ ثابت", value: "۵۰,۰۰۰ تومان", used: 88, limit: 200, active: true },
  { code: "SUMMER25", type: "درصدی", value: "۲۵٪", used: 200, limit: 200, active: false },
];

export default function FinancePanel() {
  const exportReport = (format: "csv" | "excel") => {
    if (format === "csv") {
      window.location.href = "/api/finance/export";
      return;
    }
    showToast("info", "خروجی Excel با همان ساختار CSV و سازگار با Excel تولید می‌شود");
    window.location.href = "/api/finance/export";
  };

  return (
    <RolePanelShell
      roleKey="financial_manager"
      roleLabel="مدیر مالی"
      title="پنل مدیریت مالی"
      subtitle="تراکنش‌ها، صندوق امانت، تسویه متخصصان و گزارش‌های مالی"
      navItems={navItems}
      accent="amber"
    >
      {/* Exports */}
      <section>
        <h2 className="text-lg font-bold mb-4">خروجی گزارش‌ها</h2>
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-bold text-sm mb-1">دریافت گزارش تراکنش‌ها</h3>
            <p className="text-xs text-[#a1a1aa]">شامل مبلغ، کمیسیون، وضعیت و تاریخ شمسی هر تراکنش</p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={() => exportReport("csv")}>
              <Download size={14} />
              خروجی CSV
            </Button>
            <Button size="sm" onClick={() => exportReport("excel")}>
              <FileSpreadsheet size={14} />
              خروجی Excel
            </Button>
          </div>
        </div>
      </section>

      {/* Escrow */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <ShieldCheck size={18} className="text-[#22c55e]" />
            صندوق امانت (Escrow)
          </h2>
          <Link href="/admin/finance" className="text-xs text-[#3b82f6] hover:underline flex items-center gap-1">
            همه تراکنش‌ها
            <ChevronLeft size={13} />
          </Link>
        </div>

        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272a]">
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">شناسه</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">مشتری</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">متخصص</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">مبلغ</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">وضعیت</th>
                </tr>
              </thead>
              <tbody>
                {escrowRows.map((row) => (
                  <tr key={row.id} className="border-b border-[#27272a] last:border-0 hover:bg-[#1c1c1f]">
                    <td className="px-4 py-3 font-mono text-xs">{row.id}</td>
                    <td className="px-4 py-3">{row.client}</td>
                    <td className="px-4 py-3">{row.specialist}</td>
                    <td className="px-4 py-3 font-bold text-[#3b82f6]">{formatToman(row.amount)}</td>
                    <td className="px-4 py-3">
                      <Badge variant={row.status === "release" ? "warning" : "success"} size="sm">
                        {row.statusLabel}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Settlements + Refunds */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
          <h3 className="font-bold mb-4 flex items-center gap-2">
            <Wallet size={17} className="text-[#f59e0b]" />
            تسویه‌های در انتظار
          </h3>
          <div className="space-y-3">
            {settlementRows.map((row) => (
              <div key={row.id} className="flex items-center justify-between gap-3 bg-[#09090b] border border-[#27272a] rounded-2xl p-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{row.specialist}</div>
                  <div className="text-[10px] text-[#71717a] font-mono">{row.id} • {row.days.toLocaleString("fa-IR")} روز در صف</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-bold text-[#22c55e]">{formatToman(row.amount)}</span>
                  <Button size="sm" variant="success" onClick={() => showToast("success", `تسویه ${row.id} تایید شد`)}>
                    تایید
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
          <h3 className="font-bold mb-4 flex items-center gap-2">
            <Percent size={17} className="text-[#3b82f6]" />
            کمیسیون و بازگشت وجه
          </h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between bg-[#09090b] border border-[#27272a] rounded-2xl p-4">
              <div>
                <div className="text-xs text-[#71717a]">نرخ کمیسیون پیش‌فرض</div>
                <div className="text-lg font-bold text-[#3b82f6]">۱۰٪</div>
              </div>
              <Link href="/admin/finance">
                <Button variant="outline" size="sm">تنظیم نرخ</Button>
              </Link>
            </div>
            <div className="flex items-center justify-between bg-[#09090b] border border-[#27272a] rounded-2xl p-4">
              <div>
                <div className="text-xs text-[#71717a] flex items-center gap-1">
                  <RotateCcw size={11} />
                  بازگشت وجه در انتظار
                </div>
                <div className="text-lg font-bold text-[#ef4444]">۳ درخواست</div>
              </div>
              <Button variant="outline" size="sm" onClick={() => showToast("info", "لیست درخواست‌های بازگشت وجه باز شد")}>
                بررسی
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Discount codes */}
      <section>
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <TicketPercent size={18} className="text-[#a855f7]" />
          کدهای تخفیف
        </h2>
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272a]">
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">کد</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">نوع</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">مقدار</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">استفاده</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">وضعیت</th>
                </tr>
              </thead>
              <tbody>
                {discountCodes.map((code) => (
                  <tr key={code.code} className="border-b border-[#27272a] last:border-0 hover:bg-[#1c1c1f]">
                    <td className="px-4 py-3 font-mono text-xs font-bold">{code.code}</td>
                    <td className="px-4 py-3 text-[#a1a1aa]">{code.type}</td>
                    <td className="px-4 py-3">{code.value}</td>
                    <td className="px-4 py-3 text-[#a1a1aa]">
                      {code.used.toLocaleString("fa-IR")} / {code.limit.toLocaleString("fa-IR")}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={code.active ? "success" : "default"} size="sm">
                        {code.active ? "فعال" : "پایان‌یافته"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </RolePanelShell>
  );
}
