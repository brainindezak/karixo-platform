"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle,
  ChevronLeft,
  Clock,
  CreditCard,
  DollarSign,
  ShieldCheck,
  XCircle,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";
import { playClickTick } from "@/core/sound/soundEngine";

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
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <ShieldCheck size={16} className="text-emerald-400" />
            <span>تاریخچه پرداخت‌ها و صندوق امانت</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        {/* Summary Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-gradient-to-br from-blue-950/40 to-zinc-900/80 border border-blue-500/30 rounded-2xl p-4 card-lift">
            <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center mb-2">
              <DollarSign size={18} />
            </div>
            <div className="text-lg font-black text-white">{formatToman(totalSpent)}</div>
            <div className="text-[10px] text-zinc-400 mt-0.5">مجموع پرداختی‌های شما</div>
          </div>

          <div className="bg-gradient-to-br from-amber-950/30 to-zinc-900/80 border border-amber-500/30 rounded-2xl p-4 card-lift">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center mb-2">
              <ShieldCheck size={18} />
            </div>
            <div className="text-lg font-black text-amber-400">{formatToman(activeEscrow)}</div>
            <div className="text-[10px] text-zinc-400 mt-0.5">موجود در صندوق امانت کاریکسو</div>
          </div>

          <div className="bg-gradient-to-br from-emerald-950/30 to-zinc-900/80 border border-emerald-500/30 rounded-2xl p-4 card-lift">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-2">
              <ArrowDownLeft size={18} />
            </div>
            <div className="text-lg font-black text-emerald-400">{formatToman(totalRefunded)}</div>
            <div className="text-[10px] text-zinc-400 mt-0.5">مجموع مبالغ عودت داده شده</div>
          </div>
        </div>

        {/* Transactions list */}
        <Tabs
          tabs={[
            { id: "all", label: "همه تراکنش‌ها", count: payments.length },
            { id: "held_in_escrow", label: "در صندوق امانت" },
            { id: "settled", label: "تسویه شده با متخصص" },
            { id: "refunded", label: "بازگشت داده شده" },
          ]}
          activeTab={activeTab}
          onChange={(tab) => {
            playClickTick();
            setActiveTab(tab);
          }}
        >
          {loading ? (
            <div className="space-y-3 pt-4">
              {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="pt-4">
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
                <EmptyState
                  icon={<CreditCard size={36} className="text-zinc-600" />}
                  title="تراکنشی در این وضعیت یافت نشد"
                  description="پس از پرداخت امن برای پروژه‌ها، جزئیات تراکنش‌ها اینجا نمایش داده می‌شود."
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 pt-4">
              {filtered.map((p) => {
                const eff = effectiveStatus(p);
                const isRefund = eff === "refunded";
                const status = isRefund
                  ? { label: "بازگشت وجه", variant: "success" as const, icon: <ArrowDownLeft size={13} /> }
                  : statusMap[eff] || { label: p.status, variant: "default" as const, icon: <Clock size={13} /> };
                const refundMeta = p.refundStatus ? refundStatusMap[p.refundStatus] : null;

                return (
                  <div key={p.id} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 hover:border-blue-500/40 transition-all card-lift">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isRefund ? "bg-emerald-500/15 text-emerald-400" : "bg-blue-500/15 text-blue-400"
                        }`}>
                          {isRefund ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                        </div>
                        <div className="min-w-0">
                          <Link href={`/client/requests/${p.requestId}`} onClick={playClickTick} className="font-bold text-xs sm:text-sm text-white truncate hover:text-blue-400 block">
                            {p.requestTitle || p.requestId}
                          </Link>
                          <div className="text-[10px] text-zinc-400 mt-0.5">
                            {formatJalaliDate(p.paidAt || p.createdAt)}
                          </div>
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        <div className={`font-bold text-xs sm:text-sm ${isRefund ? "text-emerald-400" : "text-white"}`}>
                          {isRefund ? "+" : "-"}{formatToman(p.amount)}
                        </div>
                        <div className="flex items-center gap-1 justify-end mt-1">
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
      </main>
    </div>
  );
}
