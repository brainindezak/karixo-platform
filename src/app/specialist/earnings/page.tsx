"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, DollarSign, TrendingUp, Clock, CheckCircle, Download, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { showToast, ToastContainer } from "@/components/ui/Toast";

const MOCK_TRANSACTIONS = [
  { id: "SET-001", requestTitle: "تعمیر کولر گازی", client: "علی محمدی", amount: 315000, commission: 35000, status: "completed", date: "1404/02/10", type: "settlement" },
  { id: "SET-002", requestTitle: "سرویس پکیج", client: "مریم حسینی", amount: 450000, commission: 50000, status: "completed", date: "1404/02/08", type: "settlement" },
  { id: "SET-003", requestTitle: "نصب کولر گازی", client: "احمد کریمی", amount: 720000, commission: 80000, status: "processing", date: "1404/02/07", type: "settlement" },
  { id: "SET-004", requestTitle: "تعمیر کولر آبی", client: "سارا احمدی", amount: 270000, commission: 30000, status: "pending", date: "1404/02/06", type: "settlement" },
];

const statusMap: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  completed: { label: "تسویه شده", variant: "success" },
  processing: { label: "در حال پردازش", variant: "warning" },
  pending: { label: "در انتظار", variant: "default" },
  failed: { label: "ناموفق", variant: "danger" },
};

export default function EarningsPage() {
  const [activeTab, setActiveTab] = useState("all");

  const totalEarnings = MOCK_TRANSACTIONS.reduce((sum, t) => sum + t.amount, 0);
  const pendingEarnings = MOCK_TRANSACTIONS.filter((t) => t.status !== "completed").reduce((sum, t) => sum + t.amount, 0);
  const settledEarnings = MOCK_TRANSACTIONS.filter((t) => t.status === "completed").reduce((sum, t) => sum + t.amount, 0);
  const totalCommission = MOCK_TRANSACTIONS.reduce((sum, t) => sum + t.commission, 0);

  const filtered = activeTab === "all" ? MOCK_TRANSACTIONS : MOCK_TRANSACTIONS.filter((t) => t.status === activeTab);

  return (
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">درآمد و تسویه</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Overview */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="sm:col-span-2 bg-gradient-to-br from-[#3b82f6]/20 to-[#3b82f6]/5 border border-[#3b82f6]/20 rounded-3xl p-6">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-12 h-12 rounded-2xl bg-[#3b82f6]/20 flex items-center justify-center text-[#3b82f6]">
                <DollarSign size={22} />
              </div>
              <div>
                <div className="text-xs text-[#a1a1aa]">درآمد کل</div>
                <div className="text-2xl font-bold">{totalEarnings.toLocaleString("fa-IR")} <span className="text-sm font-normal text-[#a1a1aa]">تومان</span></div>
              </div>
            </div>
            <Button className="w-full" size="sm" onClick={() => showToast("success", "درخواست تسویه ثبت شد")}>
              <CreditCard size={14} />
              درخواست تسویه
            </Button>
          </div>

          {[
            { label: "تسویه شده", value: settledEarnings, icon: <CheckCircle size={20} />, color: "text-[#22c55e]" },
            { label: "در انتظار", value: pendingEarnings, icon: <Clock size={20} />, color: "text-[#f59e0b]" },
            { label: "کمیسیون", value: totalCommission, icon: <TrendingUp size={20} />, color: "text-[#ef4444]" },
          ].map((s, i) => (
            <div key={i} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
              <div className={`${s.color} mb-2`}>{s.icon}</div>
              <div className="text-lg font-bold">{s.value.toLocaleString("fa-IR")}</div>
              <div className="text-xs text-[#71717a] mt-1">{s.label} (تومان)</div>
            </div>
          ))}
        </div>

        {/* Transactions */}
        <Tabs
          tabs={[
            { id: "all", label: "همه", count: MOCK_TRANSACTIONS.length },
            { id: "completed", label: "تسویه شده", count: MOCK_TRANSACTIONS.filter((t) => t.status === "completed").length },
            { id: "processing", label: "در حال پردازش", count: MOCK_TRANSACTIONS.filter((t) => t.status === "processing").length },
            { id: "pending", label: "در انتظار", count: MOCK_TRANSACTIONS.filter((t) => t.status === "pending").length },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {filtered.length === 0 ? (
            <EmptyState icon="💰" title="تراکنشی یافت نشد" />
          ) : (
            <div className="bg-[#18181b] border border-[#27272a] rounded-3xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#27272a]">
                      <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">شناسه</th>
                      <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">درخواست</th>
                      <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">مشتری</th>
                      <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">مبلغ</th>
                      <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">کمیسیون</th>
                      <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">وضعیت</th>
                      <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">تاریخ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((t) => {
                      const status = statusMap[t.status] || { label: t.status, variant: "default" as const };
                      return (
                        <tr key={t.id} className="border-b border-[#27272a] hover:bg-[#1c1c1f]">
                          <td className="px-4 py-3 font-mono text-xs text-[#71717a]">{t.id}</td>
                          <td className="px-4 py-3">{t.requestTitle}</td>
                          <td className="px-4 py-3 text-[#a1a1aa]">{t.client}</td>
                          <td className="px-4 py-3 font-bold text-[#22c55e]">
                            +{t.amount.toLocaleString("fa-IR")}
                          </td>
                          <td className="px-4 py-3 text-[#ef4444]">
                            -{t.commission.toLocaleString("fa-IR")}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={status.variant} size="sm">{status.label}</Badge>
                          </td>
                          <td className="px-4 py-3 text-[#a1a1aa] font-mono text-xs">{t.date}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}
