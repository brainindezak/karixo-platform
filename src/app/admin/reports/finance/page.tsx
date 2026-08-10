"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, DollarSign, TrendingUp, Wallet, RotateCcw, ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";

// ─── KARIXO FINANCIAL REPORT (final completion) ─────────────────────────────
// Real aggregates from PostgreSQL (GET /api/admin/finance) — no mock rows.

interface FinanceSummary {
  summary: {
    totalPayments: number;
    totalAmount: number;
    totalCommission: number;
    escrowHeldCount: number;
    escrowHeldAmount: number;
    escrowSettledAmount: number;
    pendingWithdrawals: number;
    pendingWithdrawalAmount: number;
    withdrawnAmount: number;
    activeRefunds: number;
    refundedAmount: number;
  };
  payments: Array<{
    id: string;
    requestId: string;
    requestTitle: string | null;
    customerName: string | null;
    amount: number;
    commissionAmount: number;
    createdAt: string;
  }>;
}

export default function AdminFinanceReportPage() {
  const [data, setData] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/finance", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setData(d.data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-bg p-8">
        <div className="max-w-5xl mx-auto space-y-4">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-bg p-8">
        <div className="max-w-5xl mx-auto">
          <EmptyState icon={<DollarSign size={40} />} title="خطا در دریافت گزارش مالی" />
        </div>
      </div>
    );
  }

  const s = data.summary;

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">گزارش مالی</h1>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Aggregates */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: "درآمد کل (پرداخت‌ها)", value: formatToman(s.totalAmount), icon: <DollarSign size={20} />, color: "text-accent" },
            { label: "کمیسیون کاریکسو", value: formatToman(s.totalCommission), icon: <TrendingUp size={20} />, color: "text-success" },
            { label: "برداشت متخصصان", value: formatToman(s.withdrawnAmount), icon: <Wallet size={20} />, color: "text-info" },
            { label: "بازگشت وجه", value: formatToman(s.refundedAmount), icon: <RotateCcw size={20} />, color: "text-danger" },
            { label: "در صندوق امانت", value: formatToman(s.escrowHeldAmount), icon: <ShieldCheck size={20} />, color: "text-warning" },
            { label: "تسویه صندوق‌ها", value: formatToman(s.escrowSettledAmount), icon: <TrendingUp size={20} />, color: "text-success" },
            { label: "در انتظار برداشت", value: formatToman(s.pendingWithdrawalAmount), icon: <Wallet size={20} />, color: "text-warning" },
            { label: "درخواست‌های فعال بازگشت", value: s.activeRefunds.toLocaleString("fa-IR"), icon: <RotateCcw size={20} />, color: "text-danger" },
          ].map((r, i) => (
            <div key={i} className="bg-surface border border-border rounded-3xl p-5">
              <div className={`${r.color} mb-2`}>{r.icon}</div>
              <div className="text-lg font-bold truncate" dir="ltr">{r.value}</div>
              <div className="text-xs text-text-muted mt-1">{r.label}</div>
            </div>
          ))}
        </div>

        {/* Payments table */}
        {data.payments.length === 0 ? (
          <EmptyState icon={<DollarSign size={40} />} title="پرداختی برای گزارش وجود ندارد" />
        ) : (
          <div className="bg-surface border border-border rounded-3xl overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">تاریخ</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">درخواست</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">مشتری</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">مبلغ</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">کمیسیون</th>
                  <th className="text-right px-4 py-3 font-medium text-text-secondary">خالص</th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map((p) => (
                  <tr key={p.id} className="border-b border-border hover:bg-[#1c1c1f]">
                    <td className="px-4 py-3 text-text-secondary font-mono text-xs">{formatJalaliDate(p.createdAt)}</td>
                    <td className="px-4 py-3 max-w-[220px] truncate">{p.requestTitle || p.requestId}</td>
                    <td className="px-4 py-3 text-text-secondary">{p.customerName || "—"}</td>
                    <td className="px-4 py-3 font-mono text-xs">{formatToman(p.amount)}</td>
                    <td className="px-4 py-3 text-danger font-mono text-xs">-{formatToman(p.commissionAmount)}</td>
                    <td className="px-4 py-3 font-bold text-success font-mono text-xs">{formatToman(p.amount - p.commissionAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
