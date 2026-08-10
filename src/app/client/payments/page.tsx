"use client";

import { useState } from "react";
import Link from "next/link";
import {ArrowDownLeft, ArrowRight, ArrowUpRight, CheckCircle, ChevronLeft, Clock, CreditCard, DollarSign, ShieldCheck, XCircle} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";

const MOCK_PAYMENTS = [
  { id: "TXN-001", request: "تعمیر کولر گازی", amount: 350000, status: "settled", type: "payment", date: "1404/02/10" },
  { id: "TXN-002", request: "نظافت منزل", amount: 450000, status: "held_in_escrow", type: "payment", date: "1404/02/09" },
  { id: "TXN-003", request: "تعمیر موبایل", amount: 950000, status: "paid", type: "payment", date: "1404/02/08" },
  { id: "TXN-004", request: "خدمات ناموفق - بازگشت", amount: 300000, status: "refunded", type: "refund", date: "1404/02/05" },
];

type StatusVariant = "default" | "success" | "warning" | "danger" | "info";
const statusMap: Record<string, { label: string; variant: StatusVariant; icon: React.ReactNode }> = {
  paid: { label: "پرداخت شده", variant: "info", icon: <CheckCircle size={14} /> },
  held_in_escrow: { label: "در صندوق امانت", variant: "warning", icon: <ShieldCheck size={14} /> },
  settled: { label: "تسویه شده", variant: "success", icon: <CheckCircle size={14} /> },
  refunded: { label: "بازگشت داده شد", variant: "danger", icon: <ArrowDownLeft size={14} /> },
  cancelled: { label: "لغو شده", variant: "danger", icon: <XCircle size={14} /> },
};

export default function ClientPaymentsPage() {
  const [activeTab, setActiveTab] = useState("all");
  const filtered = activeTab === "all" ? MOCK_PAYMENTS : MOCK_PAYMENTS.filter((p) => p.status === activeTab);

  const totalSpent = MOCK_PAYMENTS.filter((p) => p.type === "payment" && p.status !== "refunded").reduce((s, p) => s + p.amount, 0);
  const activeEscrow = MOCK_PAYMENTS.filter((p) => p.status === "held_in_escrow").reduce((s, p) => s + p.amount, 0);
  const totalRefunded = MOCK_PAYMENTS.filter((p) => p.status === "refunded").reduce((s, p) => s + p.amount, 0);

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پرداخت‌های من</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-gradient-to-br from-accent/20 to-accent/5 border border-accent/20 rounded-3xl p-5">
            <div className="w-10 h-10 rounded-xl bg-accent/20 flex items-center justify-center text-accent mb-3">
              <DollarSign size={20} />
            </div>
            <div className="text-xl font-bold">{totalSpent.toLocaleString("fa-IR")}</div>
            <div className="text-xs text-text-muted mt-1">مجموع پرداخت (تومان)</div>
          </div>
          <div className="bg-surface border border-border rounded-3xl p-5">
            <div className="w-10 h-10 rounded-xl bg-warning/10 flex items-center justify-center text-warning mb-3">
              <ShieldCheck size={20} />
            </div>
            <div className="text-xl font-bold">{activeEscrow.toLocaleString("fa-IR")}</div>
            <div className="text-xs text-text-muted mt-1">در صندوق امانت</div>
          </div>
          <div className="bg-surface border border-border rounded-3xl p-5">
            <div className="w-10 h-10 rounded-xl bg-success/10 flex items-center justify-center text-success mb-3">
              <ArrowDownLeft size={20} />
            </div>
            <div className="text-xl font-bold">{totalRefunded.toLocaleString("fa-IR")}</div>
            <div className="text-xs text-text-muted mt-1">بازگشت داده شده</div>
          </div>
        </div>

        {/* Payment methods link */}
        <Link
          href="/client/payment-methods"
          className="block bg-surface border border-border rounded-2xl p-4 text-sm hover:border-border-light transition-all"
        >
          <span className="flex items-center justify-between">
            <span className="flex items-center gap-2">
              <CreditCard size={16} className="text-accent" aria-hidden="true" />
              روش‌های پرداخت
            </span>
            <ChevronLeft size={16} className="text-text-faint" aria-hidden="true" />
          </span>
        </Link>

        {/* Transactions */}
        <Tabs
          tabs={[
            { id: "all", label: "همه" },
            { id: "held_in_escrow", label: "در امانت" },
            { id: "settled", label: "تسویه شده" },
            { id: "refunded", label: "بازگشت داده شده" },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {filtered.length === 0 ? (
            <EmptyState icon={<CreditCard size={40} />} title="تراکنشی یافت نشد" />
          ) : (
            <div className="space-y-2">
              {filtered.map((p) => {
                const status = statusMap[p.status] || { label: p.status, variant: "default" as const, icon: null };
                return (
                  <div key={p.id} className="bg-surface border border-border rounded-2xl p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          p.type === "refund" ? "bg-success/10 text-success" : "bg-accent/10 text-accent"
                        }`}>
                          {p.type === "refund" ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate">{p.request}</div>
                          <div className="text-xs text-text-muted mt-0.5">{p.id} • {p.date}</div>
                        </div>
                      </div>
                      <div className="text-left shrink-0">
                        <div className={`font-bold text-sm ${p.type === "refund" ? "text-success" : ""}`}>
                          {p.type === "refund" ? "+" : "-"}{p.amount.toLocaleString("fa-IR")}
                        </div>
                        <Badge variant={status.variant} size="sm" className="mt-1">
                          {status.label}
                        </Badge>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}
