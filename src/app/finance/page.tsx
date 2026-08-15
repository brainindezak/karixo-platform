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
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatToman } from "@/core/utils/jalali";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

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
    playClickTick();
    if (format === "csv") {
      window.location.href = "/api/finance/export";
      return;
    }
    showToast("info", "خروجی اکسل در حال بارگیری است...");
    window.location.href = "/api/finance/export";
  };

  return (
    <RolePanelShell
      roleKey="financial_manager"
      roleLabel="مدیر مالی"
      title="میز کار مدیریت مالی و خزانه‌داری"
      subtitle="کنترل مبالغ صندوق امانت، تسویه‌های پایا و گزارش‌های کمیسیون"
      navItems={navItems}
      accent="amber"
    >
      <ToastContainer />
      <div className="space-y-6 font-sans">
        {/* Exports */}
        <section>
          <h2 className="text-base font-bold mb-4 text-white">خروجی و گزارش‌های مالیاتی</h2>
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 card-lift">
            <div>
              <h3 className="font-bold text-sm text-white mb-1">دریافت گزارش تفصیلی تراکنش‌های شاپرک</h3>
              <p className="text-xs text-zinc-400">شامل مبلغ ناخالص، سهم خالص متخصص، کارمزد و تاریخ شمسی</p>
            </div>
            <div className="flex gap-2 shrink-0">
              <Button variant="outline" size="sm" className="text-xs border-zinc-800" onClick={() => exportReport("csv")}>
                <Download size={14} className="ml-1" />
                خروجی CSV
              </Button>
              <Button size="sm" className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl" onClick={() => exportReport("excel")}>
                <FileSpreadsheet size={14} className="ml-1" />
                خروجی اکسل
              </Button>
            </div>
          </div>
        </section>

        {/* Escrow */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold flex items-center gap-2 text-white">
              <ShieldCheck size={18} className="text-emerald-400" />
              صندوق امانت فعال (Escrow Protection)
            </h2>
            <Link href="/admin/finance" className="text-xs text-blue-400 hover:underline flex items-center gap-1">
              همه تراکنش‌ها
              <ChevronLeft size={13} />
            </Link>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-950/80 text-zinc-400">
                    <th className="text-right px-4 py-3.5 font-medium">شناسه پرونده</th>
                    <th className="text-right px-4 py-3.5 font-medium">کارفرما</th>
                    <th className="text-right px-4 py-3.5 font-medium">متخصص</th>
                    <th className="text-right px-4 py-3.5 font-medium">مبلغ در امانت</th>
                    <th className="text-right px-4 py-3.5 font-medium">وضعیت امانت</th>
                  </tr>
                </thead>
                <tbody>
                  {escrowRows.map((row) => (
                    <tr key={row.id} className="border-b border-zinc-800/60 hover:bg-zinc-900/80 transition-colors">
                      <td className="px-4 py-3.5 text-zinc-400" dir="ltr">{row.id}</td>
                      <td className="px-4 py-3.5 text-white font-bold">{row.client}</td>
                      <td className="px-4 py-3.5 text-zinc-300">{row.specialist}</td>
                      <td className="px-4 py-3.5 font-bold text-emerald-400">{formatToman(row.amount)}</td>
                      <td className="px-4 py-3.5">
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
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 card-lift">
            <h3 className="font-bold text-sm text-white mb-4 flex items-center gap-2">
              <Wallet size={17} className="text-amber-400" />
              تسویه‌های در صف پایا به شماره شبا
            </h3>
            <div className="space-y-3">
              {settlementRows.map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-3 bg-zinc-950 border border-zinc-800 rounded-2xl p-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{row.specialist}</div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">{row.id} • {row.days.toLocaleString("fa-IR")} روز در صف تسویه</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-emerald-400">{formatToman(row.amount)}</span>
                    <Button size="sm" variant="success" className="text-xs font-bold rounded-xl" onClick={() => {
                      playClickTick();
                      playSuccessChime();
                      showToast("success", `تسویه ${row.id} با موفقیت به بانک ارسال شد`);
                    }}>
                      تایید حواله
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 card-lift">
            <h3 className="font-bold text-sm text-white mb-4 flex items-center gap-2">
              <Percent size={17} className="text-blue-400" />
              نرخ کارمزد و استرداد وجه
            </h3>
            <div className="space-y-3">
              <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
                <div>
                  <div className="text-xs text-zinc-400">نرخ کمیسیون پایه پلتفرم</div>
                  <div className="text-lg font-black text-blue-400">۱۰٪</div>
                </div>
                <Link href="/admin/finance">
                  <Button variant="outline" size="sm" className="text-xs border-zinc-800">تنظیم نرخ</Button>
                </Link>
              </div>
              <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
                <div>
                  <div className="text-xs text-zinc-400 flex items-center gap-1">
                    <RotateCcw size={12} className="text-red-400" />
                    درخواست‌های استرداد در انتظار بررسی
                  </div>
                  <div className="text-lg font-black text-red-400">۳ درخواست</div>
                </div>
                <Link href="/admin/finance">
                  <Button variant="outline" size="sm" className="text-xs border-zinc-800">بررسی استردادها</Button>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Discount codes */}
        <section>
          <h2 className="text-base font-bold mb-4 flex items-center gap-2 text-white">
            <TicketPercent size={18} className="text-purple-400" />
            کدهای تخفیف و پروموشن‌های بازاریابی
          </h2>
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-950/80 text-zinc-400">
                    <th className="text-right px-4 py-3.5 font-medium">کد تخفیف</th>
                    <th className="text-right px-4 py-3.5 font-medium">نوع تخفیف</th>
                    <th className="text-right px-4 py-3.5 font-medium">میزان اعتبار</th>
                    <th className="text-right px-4 py-3.5 font-medium">میزان استفاده</th>
                    <th className="text-right px-4 py-3.5 font-medium">وضعیت</th>
                  </tr>
                </thead>
                <tbody>
                  {discountCodes.map((code) => (
                    <tr key={code.code} className="border-b border-zinc-800/60 hover:bg-zinc-900/80 transition-colors">
                      <td className="px-4 py-3.5 text-blue-400 font-bold" dir="ltr">{code.code}</td>
                      <td className="px-4 py-3.5 text-zinc-300">{code.type}</td>
                      <td className="px-4 py-3.5 font-bold text-white">{code.value}</td>
                      <td className="px-4 py-3.5 text-zinc-400">
                        {code.used.toLocaleString("fa-IR")} / {code.limit.toLocaleString("fa-IR")}
                      </td>
                      <td className="px-4 py-3.5">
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
      </div>
    </RolePanelShell>
  );
}
