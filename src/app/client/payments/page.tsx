"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {ArrowDownLeft, ArrowRight, ArrowUpRight, CheckCircle, ChevronLeft, Clock, CreditCard, DollarSign, ShieldCheck, XCircle} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";

// ─── KARIXO CUSTOMER PAYMENT HISTORY (final completion) ─────────────────────
// Real payment records from PostgreSQL (GET /api/payments) — no mock data.

interface PaymentRecord {
  id: string;
  requestId: string;
  requestTitle: string | null;
  amount: number;
  commissionAmount: number;
  settlementAmount: number;
  status: string;
  gatewayRef: string | null;
  paidAt: string | null;
  createdAt: string;
  escrowStatus: string | null;
  refundStatus: string | null;
}

type StatusVariant = "default" | "success" | "warning" | "danger" | "info";
const statusMap: Record<string, { label: string; variant: StatusVariant; icon: React.ReactNode }> = {
  paid: { label: "پرداخت شده", variant: "info", icon: <CheckCircle size={14} /> },
  held_in_escrow: { label: "در صندوق امانت", variant: "warning", icon: <ShieldCheck size={14} /> },
  settled: { label: "تسویه شده", variant: "success", icon: <CheckCircle size={14} /> },
  refunded: { label: "بازگشت داده شد", variant: "danger", icon: <ArrowDownLeft size={14} /> },
  cancelled: { label: "لغو شده", variant: "danger", icon: <XCircle size={14} /> },
};

const refundStatusMap: Record<string, { label: string; variant: StatusVariant }> = {
  requested: { label: "درخواست بازگشت", variant: "warning" },
  under_review: { label: "بازگشت در بررسی", variant: "warning" },
  approved: { label: "بازگشت تایید شد", variant: "info" },
  rejected: { label: "بازگشت رد شد", variant: "danger" },
  completed: { label: "بازگشت انجام شد", variant: "success" },
};

// Effective display status for tab filtering.
function effectiveStatus(p: PaymentRecord): string {
  if (p.refundStatus === "completed") return "refunded";
  if (p.escrowStatus === "refunded" || p.status === "refunded") return "refunded";
  return p.escrowStatus || p.status;
}

export default function ClientPaymentsPage() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("all");

  useEffect(() => {
    let active = true;
    fetch("/api/payments", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setPayments(d.data || []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered =
    activeTab === "all"
      ? payments
      : payments.filter((p) => effectiveStatus(p) === activeTab);

  const totalSpent = payments
    .filter((p) => effectiveStatus(p) !== "refunded")
    .reduce((s, p) => s + p.amount, 0);
  const activeEscrow = payments
    .filter((p) => effectiveStatus(p) === "held_in_escrow")
    .reduce((s, p) => s + p.amount, 0);
  const totalRefunded = payments
    .filter((p) => effectiveStatus(p) === "refunded")
    .reduce((s, p) => s + p.amount, 0);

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
            { id: "all", label: "همه", count: payments.length },
            { id: "held_in_escrow", label: "در امانت" },
            { id: "settled", label: "تسویه شده" },
            { id: "refunded", label: "بازگشت داده شده" },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<CreditCard size={40} />}
              title="تراکنشی یافت نشد"
              description="پس از اولین پرداخت، تاریخچه کامل پرداخت‌ها اینجا نمایش داده می‌شود"
            />
          ) : (
            <div className="space-y-2">
              {filtered.map((p) => {
                const eff = effectiveStatus(p);
                const isRefund = eff === "refunded";
                const status = isRefund
                  ? { label: "بازگشت داده شد", variant: "success" as const, icon: <ArrowDownLeft size={14} /> }
                  : statusMap[eff] || { label: p.status, variant: "default" as const, icon: <Clock size={14} /> };
                const refundMeta = p.refundStatus ? refundStatusMap[p.refundStatus] : null;
                return (
                  <div key={p.id} className="bg-surface border border-border rounded-2xl p-4">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isRefund ? "bg-success/10 text-success" : "bg-accent/10 text-accent"
                        }`}>
                          {isRefund ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                        </div>
                        <div className="min-w-0">
                          <Link href={`/client/requests/${p.requestId}`} className="font-medium text-sm truncate hover:text-accent">
                            {p.requestTitle || p.requestId}
                          </Link>
                          <div className="text-xs text-text-muted mt-0.5 font-mono" dir="ltr">
                            {String(p.id).slice(0, 18)} • {formatJalaliDate(p.paidAt || p.createdAt)}
                          </div>
                        </div>
                      </div>
                      <div className="text-left shrink-0">
                        <div className={`font-bold text-sm ${isRefund ? "text-success" : ""}`}>
                          {isRefund ? "+" : "-"}{p.amount.toLocaleString("fa-IR")}
                        </div>
                        <div className="flex items-center gap-1.5 justify-end mt-1">
                          {refundMeta && (
                            <Badge variant={refundMeta.variant} size="sm">{refundMeta.label}</Badge>
                          )}
                          <Badge variant={status.variant} size="sm">
                            <span className="flex items-center gap-1">{status.icon}{status.label}</span>
                          </Badge>
                        </div>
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
