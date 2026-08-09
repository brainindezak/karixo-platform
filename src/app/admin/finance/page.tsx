"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, DollarSign, TrendingUp, CreditCard, Clock, Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";

export default function AdminFinancePage() {
  const [activeTab, setActiveTab] = useState("overview");

  const transactions = [
    { id: "TXN-001", user: "علی محمدی", type: "payment", amount: 450000, commission: 45000, status: "settled", date: "۱۴۰۴/۰۲/۱۰" },
    { id: "TXN-002", user: "مریم حسینی", type: "payment", amount: 1200000, commission: 120000, status: "held_in_escrow", date: "۱۴۰۴/۰۲/۰۹" },
    { id: "TXN-003", user: "حسین رضایی", type: "settlement", amount: 405000, commission: 0, status: "completed", date: "۱۴۰۴/۰۲/۰۸" },
    { id: "TXN-004", user: "سارا احمدی", type: "refund", amount: 300000, commission: 0, status: "refunded", date: "۱۴۰۴/۰۲/۰۷" },
  ];

  const statusLabels: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
    settled: { label: "تسویه شد", variant: "success" },
    held_in_escrow: { label: "در امانت", variant: "warning" },
    completed: { label: "تکمیل شد", variant: "success" },
    refunded: { label: "بازگشت داده شد", variant: "danger" },
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-[#52525b]">|</span>
            <h1 className="font-bold">مدیریت مالی</h1>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Financial Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {[
            { label: "کل تراکنش‌ها", value: "۴۵۰M", icon: <DollarSign size={20} />, color: "text-[#3b82f6]" },
            { label: "کمیسیون کل", value: "۴۵M", icon: <TrendingUp size={20} />, color: "text-[#22c55e]" },
            { label: "در صندوق امانت", value: "۸۵M", icon: <CreditCard size={20} />, color: "text-[#f59e0b]" },
            { label: "در انتظار تسویه", value: "۱۲M", icon: <Clock size={20} />, color: "text-[#ef4444]" },
          ].map((s, i) => (
            <div key={i} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
              <div className={`${s.color} mb-2`}>{s.icon}</div>
              <div className="text-xl font-bold">{s.value} تومان</div>
              <div className="text-xs text-[#71717a] mt-1">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Commission Settings */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 mb-8">
          <h2 className="font-bold text-lg mb-4">تنظیمات کمیسیون</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <label className="block text-sm text-[#a1a1aa] mb-2">درصد کمیسیون پیش‌فرض</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  defaultValue={10}
                  className="w-20 bg-[#09090b] border border-[#27272a] rounded-xl px-3 py-2 text-sm text-center"
                />
                <span className="text-sm text-[#71717a]">%</span>
              </div>
            </div>
            <div>
              <label className="block text-sm text-[#a1a1aa] mb-2">حداقل مبلغ تراکنش</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  defaultValue={50000}
                  className="w-32 bg-[#09090b] border border-[#27272a] rounded-xl px-3 py-2 text-sm"
                />
                <span className="text-sm text-[#71717a]">تومان</span>
              </div>
            </div>
            <div>
              <label className="block text-sm text-[#a1a1aa] mb-2">تاخیر تسویه</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  defaultValue={24}
                  className="w-20 bg-[#09090b] border border-[#27272a] rounded-xl px-3 py-2 text-sm text-center"
                />
                <span className="text-sm text-[#71717a]">ساعت</span>
              </div>
            </div>
          </div>
          <div className="mt-4">
            <Button size="sm">ذخیره تغییرات</Button>
          </div>
        </div>

        {/* Transactions */}
        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl overflow-hidden">
          <div className="p-6 border-b border-[#27272a] flex items-center justify-between">
            <h2 className="font-bold text-lg">تراکنش‌های اخیر</h2>
            <a href="/api/finance/export">
              <Button variant="outline" size="sm">
                <Download size={14} />
                خروجی CSV
              </Button>
            </a>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272a]">
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">شناسه</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">کاربر</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">نوع</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">مبلغ</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">کمیسیون</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">وضعیت</th>
                  <th className="text-right px-4 py-3 font-medium text-[#a1a1aa]">تاریخ</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((txn) => {
                  const status = statusLabels[txn.status] || { label: txn.status, variant: "default" as const };
                  return (
                    <tr key={txn.id} className="border-b border-[#27272a] hover:bg-[#1c1c1f]">
                      <td className="px-4 py-3 font-mono text-xs">{txn.id}</td>
                      <td className="px-4 py-3">{txn.user}</td>
                      <td className="px-4 py-3">
                        {txn.type === "payment" ? "پرداخت" : txn.type === "settlement" ? "تسویه" : "بازگشت وجه"}
                      </td>
                      <td className="px-4 py-3">{txn.amount.toLocaleString("fa-IR")} تومان</td>
                      <td className="px-4 py-3">{txn.commission.toLocaleString("fa-IR")} تومان</td>
                      <td className="px-4 py-3">
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-[#a1a1aa]">{txn.date}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
