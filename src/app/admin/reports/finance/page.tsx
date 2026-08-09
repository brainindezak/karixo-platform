"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, Download, Search, Calendar, Filter, DollarSign, TrendingUp, TrendingDown } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatToman, formatJalaliDate } from "@/core/utils/jalali";

interface ReportRow {
  id: string;
  date: string;
  type: "payment" | "settlement" | "refund";
  amount: number;
  fee: number;
  net: number;
  user: string;
  requestId: string;
  status: string;
}

const MOCK_REPORTS: ReportRow[] = [
  { id: "RPT-001", date: new Date().toISOString(), type: "payment", amount: 450000, fee: 45000, net: 405000, user: "علی محمدی", requestId: "req_001", status: "completed" },
  { id: "RPT-002", date: new Date(Date.now() - 86400000).toISOString(), type: "payment", amount: 850000, fee: 85000, net: 765000, user: "مریم حسینی", requestId: "req_002", status: "completed" },
  { id: "RPT-003", date: new Date(Date.now() - 172800000).toISOString(), type: "settlement", amount: 405000, fee: 0, net: 405000, user: "حسین رضایی", requestId: "req_001", status: "completed" },
  { id: "RPT-004", date: new Date(Date.now() - 259200000).toISOString(), type: "refund", amount: 300000, fee: 0, net: -300000, user: "سارا احمدی", requestId: "req_004", status: "completed" },
  { id: "RPT-005", date: new Date(Date.now() - 345600000).toISOString(), type: "payment", amount: 1200000, fee: 120000, net: 1080000, user: "رضا کریمی", requestId: "req_005", status: "completed" },
];

const typeMap: Record<string, { label: string; color: string }> = {
  payment: { label: "پرداخت", color: "text-[#22c55e]" },
  settlement: { label: "تسویه", color: "text-[#3b82f6]" },
  refund: { label: "بازگشت وجه", color: "text-[#ef4444]" },
};

const statusMap: Record<string, { label: string; variant: "success" | "default" | "warning" }> = {
  completed: { label: "تکمیل", variant: "success" },
  pending: { label: "در انتظار", variant: "warning" },
  failed: { label: "ناموفق", variant: "default" },
};

export default function AdminFinanceReportsPage() {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "payment" | "settlement" | "refund">("all");
  const [dateRange, setDateRange] = useState<"today" | "week" | "month" | "year">("week");

  useEffect(() => {
    setLoading(true);
    // Simulate fetch with filters
    const filtered = MOCK_REPORTS.filter((r) => {
      if (typeFilter !== "all" && r.type !== typeFilter) return false;
      if (search && !r.user.includes(search) && !r.requestId.includes(search)) return false;
      return true;
    });
    setReports(filtered);
    setLoading(false);
  }, [typeFilter, search]);

  const totalAmount = reports.reduce((s, r) => s + Math.max(0, r.amount), 0);
  const totalFee = reports.reduce((s, r) => s + Math.max(0, r.fee), 0);
  const totalNet = reports.reduce((s, r) => s + r.net, 0);

  const exportCSV = () => {
    const header = "شناسه,تاریخ,نوع,مبلغ (تومان),کارمزد (تومان),خالص (تومان),کاربر,درخواست,وضعیت";
    const body = reports
      .map((r) => [r.id, formatJalaliDate(r.date), typeMap[r.type].label, r.amount, r.fee, r.net, r.user, r.requestId, statusMap[r.status]?.label || r.status].join(","))
      .join("\n");
    const csv = "\uFEFF" + header + "\n" + body;
    const blob = new Blob([csv], { type: "text/csv; charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `karixo-finance-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="sticky top-0 z-30 border-b border-[#18181b] bg-[#09090b]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-[#52525b]">|</span>
            <h1 className="font-bold">گزارش مالی</h1>
          </div>
          <Button size="sm" onClick={exportCSV}>
            <Download size={14} />
            خروجی CSV
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
            <div className="w-10 h-10 rounded-xl bg-[#22c55e]/10 flex items-center justify-center text-[#22c55e] mb-3">
              <TrendingUp size={20} />
            </div>
            <div className="text-xl font-bold">{formatToman(totalAmount)}</div>
            <div className="text-xs text-[#71717a] mt-1">کل پرداخت‌ها</div>
          </div>
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
            <div className="w-10 h-10 rounded-xl bg-[#ef4444]/10 flex items-center justify-center text-[#ef4444] mb-3">
              <TrendingDown size={20} />
            </div>
            <div className="text-xl font-bold">{formatToman(totalFee)}</div>
            <div className="text-xs text-[#71717a] mt-1">کمیسیون‌ها</div>
          </div>
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
            <div className="w-10 h-10 rounded-xl bg-[#3b82f6]/10 flex items-center justify-center text-[#3b82f6] mb-3">
              <DollarSign size={20} />
            </div>
            <div className="text-xl font-bold">{formatToman(totalNet)}</div>
            <div className="text-xs text-[#71717a] mt-1">خالص (پلتفرم)</div>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input
            placeholder="جستجوی کاربر یا درخواست..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            icon={<Search size={16} />}
          />
          <SearchPicker
            options={[
              { id: "all", label: "همه انواع" },
              { id: "payment", label: "پرداخت" },
              { id: "settlement", label: "تسویه" },
              { id: "refund", label: "بازگشت وجه" },
            ]}
            value={typeFilter}
            onChange={(opt) => setTypeFilter(opt?.id as "all" | "payment" | "settlement" | "refund" || "all")}
            label="نوع تراکنش"
            placeholder="همه انواع"
          />
          <SearchPicker
            options={[
              { id: "today", label: "امروز" },
              { id: "week", label: "هفته گذشته" },
              { id: "month", label: "ماه گذشته" },
              { id: "year", label: "سال گذشته" },
            ]}
            value={dateRange}
            onChange={(opt) => setDateRange(opt?.id as "today" | "week" | "month" | "year" || "week")}
            label="بازه زمانی"
            placeholder="بازه زمانی"
          />
        </div>

        {/* Table */}
        {loading ? (
          <Skeleton className="h-64 w-full rounded-3xl" />
        ) : reports.length === 0 ? (
          <div className="text-center text-[#a1a1aa]">هیچ تراکنشی یافت نشد</div>
        ) : (
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272a]">
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">تاریخ</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">نوع</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">مبلغ</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">کارمزد</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">خالص</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">کاربر</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">درخواست</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">وضعیت</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => {
                  const meta = typeMap[r.type];
                  const status = statusMap[r.status] || { label: r.status, variant: "default" as const };
                  return (
                    <tr key={r.id} className="border-b border-[#27272a] hover:bg-[#1c1c1f]">
                      <td className="px-4 py-3">{formatJalaliDate(r.date)}</td>
                      <td className={meta.color}>{meta.label}</td>
                      <td className="px-4 py-3">{formatToman(r.amount)}</td>
                      <td className="px-4 py-3">{formatToman(r.fee)}</td>
                      <td className="px-4 py-3 font-bold">{formatToman(r.net)}</td>
                      <td className="px-4 py-3">{r.user}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.requestId}</td>
                      <td className="px-4 py-3">
                        <Badge variant={status.variant} size="sm">{status.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
