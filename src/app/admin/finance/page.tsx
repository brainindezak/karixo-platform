"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle,
  CreditCard,
  DollarSign,
  ShieldCheck,
  TrendingUp,
  XCircle,
  Wallet,
  RotateCcw,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";

// ─── KARIXO ADMIN FINANCE CENTER (final completion) ─────────────────────────
// Every figure comes from PostgreSQL (GET /api/admin/finance). Refund and
// withdrawal processing are real, staff-only actions.

interface FinanceData {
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
    settlementAmount: number;
    status: string;
    gatewayRef: string | null;
    paidAt: string | null;
    createdAt: string;
  }>;
  escrows: Array<{
    id: string;
    requestId: string;
    requestTitle: string | null;
    clientName: string | null;
    specialistName: string | null;
    amount: number;
    commissionAmount: number;
    settlementAmount: number;
    status: string;
    createdAt: string;
  }>;
  refunds: Array<{
    id: string;
    requestId: string;
    requestTitle: string | null;
    customerName: string | null;
    amount: number;
    reason: string;
    status: string;
    reviewNote: string | null;
    createdAt: string;
  }>;
  withdrawals: Array<{
    id: string;
    specialistName: string | null;
    amount: number;
    status: string;
    processedAt: string | null;
    createdAt: string;
  }>;
}

const escrowLabels: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" | "info" }> = {
  held_in_escrow: { label: "در صندوق امانت", variant: "info" },
  service_completed: { label: "تکمیل شده", variant: "warning" },
  release_requested: { label: "در انتظار آزادسازی", variant: "warning" },
  settled: { label: "تسویه شده", variant: "success" },
  refunded: { label: "بازگشت وجه", variant: "danger" },
  disputed: { label: "اختلاف", variant: "danger" },
};

const refundLabels: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" | "info" }> = {
  requested: { label: "درخواست شده", variant: "warning" },
  under_review: { label: "در حال بررسی", variant: "warning" },
  approved: { label: "تایید شده", variant: "info" },
  rejected: { label: "رد شده", variant: "danger" },
  completed: { label: "تکمیل شد", variant: "success" },
};

const withdrawalLabels: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  pending: { label: "در انتظار", variant: "default" },
  processing: { label: "در حال پردازش", variant: "warning" },
  completed: { label: "پرداخت شد", variant: "success" },
  failed: { label: "رد شد", variant: "danger" },
};

export default function AdminFinancePage() {
  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("payments");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const load = () => {
    fetch("/api/admin/finance", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setData(d.data);
      })
      .catch(() => showToast("error", "خطا در دریافت اطلاعات مالی"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const runRefundAction = async (id: string, action: string) => {
    setProcessingId(`${id}:${action}`);
    try {
      const res = await fetch(`/api/refunds/${id}/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action }),
      });
      const d = await res.json();
      if (res.ok) {
        showToast("success", d.message || "انجام شد");
        load();
      } else {
        showToast("error", d.message || "خطا");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setProcessingId(null);
    }
  };

  const runWithdrawalAction = async (id: string, action: string) => {
    setProcessingId(`${id}:${action}`);
    try {
      const res = await fetch(`/api/finance/withdrawals/${id}/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ action }),
      });
      const d = await res.json();
      if (res.ok) {
        showToast("success", d.message || "انجام شد");
        load();
      } else {
        showToast("error", d.message || "خطا");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">مدیریت مالی</h1>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {loading ? (
          <div className="space-y-4">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : data ? (
          <>
            {/* Financial Summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
              {[
                { label: "پرداخت‌های موفق", value: formatToman(data.summary.totalAmount), hint: `${data.summary.totalPayments.toLocaleString("fa-IR")} تراکنش`, icon: <DollarSign size={20} />, color: "text-accent" },
                { label: "کمیسیون کاریکسو", value: formatToman(data.summary.totalCommission), hint: "۱۰٪ از پرداخت‌ها", icon: <TrendingUp size={20} />, color: "text-success" },
                { label: "در صندوق امانت", value: formatToman(data.summary.escrowHeldAmount), hint: `${data.summary.escrowHeldCount.toLocaleString("fa-IR")} پروژه فعال`, icon: <ShieldCheck size={20} />, color: "text-warning" },
                { label: "برداشت متخصصان", value: formatToman(data.summary.withdrawnAmount), hint: `${data.summary.pendingWithdrawals.toLocaleString("fa-IR")} در انتظار`, icon: <Wallet size={20} />, color: "text-info" },
                { label: "بازگشت وجه", value: formatToman(data.summary.refundedAmount), hint: `${data.summary.activeRefunds.toLocaleString("fa-IR")} درخواست فعال`, icon: <RotateCcw size={20} />, color: "text-danger" },
                { label: "تسویه صندوق‌ها", value: formatToman(data.summary.escrowSettledAmount), hint: "آزادسازی‌شده", icon: <CheckCircle size={20} />, color: "text-success" },
              ].map((s, i) => (
                <div key={i} className="bg-surface border border-border rounded-3xl p-5">
                  <div className={`${s.color} mb-2`}>{s.icon}</div>
                  <div className="text-lg font-bold truncate" dir="ltr">{s.value}</div>
                  <div className="text-xs text-text-muted mt-1">{s.label}</div>
                  <div className="text-[10px] text-text-faint mt-0.5">{s.hint}</div>
                </div>
              ))}
            </div>

            {/* Tabs: payments / escrows / refunds / withdrawals */}
            <Tabs
              tabs={[
                { id: "payments", label: "پرداخت‌ها", count: data.payments.length },
                { id: "escrows", label: "صندوق امانت", count: data.escrows.length },
                { id: "refunds", label: "بازگشت وجه", count: data.refunds.length },
                { id: "withdrawals", label: "برداشت‌ها", count: data.withdrawals.length },
              ]}
              activeTab={activeTab}
              onChange={setActiveTab}
            >
              {activeTab === "payments" && (
                data.payments.length === 0 ? (
                  <EmptyState icon={<CreditCard size={40} />} title="پرداختی ثبت نشده" />
                ) : (
                  <div className="bg-surface border border-border rounded-3xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[720px]">
                      <thead>
                        <tr className="border-b border-border">
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">درخواست</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">مشتری</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">مبلغ</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">کمیسیون</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">وضعیت</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">تاریخ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.payments.map((p) => (
                          <tr key={p.id} className="border-b border-border hover:bg-[#1c1c1f]">
                            <td className="px-4 py-3 max-w-[220px] truncate">
                              <Link href={`/requests/${p.requestId}`} className="hover:text-accent">{p.requestTitle || p.requestId}</Link>
                            </td>
                            <td className="px-4 py-3 text-text-secondary">{p.customerName || "—"}</td>
                            <td className="px-4 py-3 font-bold font-mono text-xs">{formatToman(p.amount)}</td>
                            <td className="px-4 py-3 text-danger font-mono text-xs">-{formatToman(p.commissionAmount)}</td>
                            <td className="px-4 py-3">
                              <Badge variant="success" size="sm">{p.status === "paid" ? "پرداخت شد" : p.status}</Badge>
                            </td>
                            <td className="px-4 py-3 text-text-secondary font-mono text-xs">{formatJalaliDate(p.paidAt || p.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {activeTab === "escrows" && (
                data.escrows.length === 0 ? (
                  <EmptyState icon={<ShieldCheck size={40} />} title="صندوق امانتی ثبت نشده" />
                ) : (
                  <div className="bg-surface border border-border rounded-3xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[760px]">
                      <thead>
                        <tr className="border-b border-border">
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">درخواست</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">مشتری</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">متخصص</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">مبلغ</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">سهم متخصص</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">وضعیت</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.escrows.map((e) => {
                          const meta = escrowLabels[e.status] || { label: e.status, variant: "default" as const };
                          return (
                            <tr key={e.id} className="border-b border-border hover:bg-[#1c1c1f]">
                              <td className="px-4 py-3 max-w-[200px] truncate">
                                <Link href={`/requests/${e.requestId}`} className="hover:text-accent">{e.requestTitle || e.requestId}</Link>
                              </td>
                              <td className="px-4 py-3 text-text-secondary">{e.clientName || "—"}</td>
                              <td className="px-4 py-3 text-text-secondary">{e.specialistName || "—"}</td>
                              <td className="px-4 py-3 font-mono text-xs">{formatToman(e.amount)}</td>
                              <td className="px-4 py-3 font-bold text-success font-mono text-xs">{formatToman(e.settlementAmount)}</td>
                              <td className="px-4 py-3">
                                <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )
              )}

              {activeTab === "refunds" && (
                data.refunds.length === 0 ? (
                  <EmptyState icon={<RotateCcw size={40} />} title="درخواست بازگشت وجهی ثبت نشده" />
                ) : (
                  <div className="space-y-3">
                    {data.refunds.map((r) => {
                      const meta = refundLabels[r.status] || { label: r.status, variant: "default" as const };
                      const actionable = ["requested", "under_review"].includes(r.status);
                      return (
                        <div key={r.id} className="bg-surface border border-border rounded-2xl p-4">
                          <div className="flex items-start justify-between gap-4 flex-wrap">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                <Link href={`/client/requests/${r.requestId}`} className="font-bold text-sm hover:text-accent">
                                  {r.requestTitle || r.requestId}
                                </Link>
                                <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                              </div>
                              <p className="text-xs text-text-secondary">{r.customerName} • {r.reason}</p>
                              <p className="text-[10px] text-text-muted mt-0.5">{formatJalaliDate(r.createdAt)} • {formatToman(r.amount)}</p>
                              {r.reviewNote && (
                                <p className="text-[10px] text-text-muted mt-1">یادداشت: {r.reviewNote}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {actionable && (
                                <>
                                  <Button size="sm" variant="success" loading={processingId === `${r.id}:approve`} onClick={() => void runRefundAction(r.id, "approve")}>
                                    <CheckCircle size={14} />
                                    تایید
                                  </Button>
                                  <Button size="sm" variant="danger" loading={processingId === `${r.id}:reject`} onClick={() => void runRefundAction(r.id, "reject")}>
                                    <XCircle size={14} />
                                    رد
                                  </Button>
                                </>
                              )}
                              {r.status === "approved" && (
                                <Button size="sm" loading={processingId === `${r.id}:complete`} onClick={() => void runRefundAction(r.id, "complete")}>
                                  <RotateCcw size={14} />
                                  اجرای بازگشت وجه
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {activeTab === "withdrawals" && (
                data.withdrawals.length === 0 ? (
                  <EmptyState icon={<Wallet size={40} />} title="درخواست برداشتی ثبت نشده" />
                ) : (
                  <div className="space-y-3">
                    {data.withdrawals.map((w) => {
                      const meta = withdrawalLabels[w.status] || { label: w.status, variant: "default" as const };
                      const actionable = ["pending", "processing"].includes(w.status);
                      return (
                        <div key={w.id} className="bg-surface border border-border rounded-2xl p-4">
                          <div className="flex items-start justify-between gap-4 flex-wrap">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                <span className="font-bold text-sm">{w.specialistName || "متخصص"}</span>
                                <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                              </div>
                              <p className="text-xs text-text-secondary font-mono">{formatToman(w.amount)}</p>
                              <p className="text-[10px] text-text-muted mt-0.5">{formatJalaliDate(w.createdAt)}{w.processedAt ? ` • پردازش: ${formatJalaliDate(w.processedAt)}` : ""}</p>
                            </div>
                            {actionable && (
                              <div className="flex items-center gap-2 shrink-0">
                                <Button size="sm" variant="success" loading={processingId === `${w.id}:approve`} onClick={() => void runWithdrawalAction(w.id, "approve")}>
                                  <CheckCircle size={14} />
                                  پرداخت شد
                                </Button>
                                <Button size="sm" variant="danger" loading={processingId === `${w.id}:reject`} onClick={() => void runWithdrawalAction(w.id, "reject")}>
                                  <XCircle size={14} />
                                  رد
                                </Button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </Tabs>
          </>
        ) : (
          <EmptyState icon={<DollarSign size={40} />} title="خطا در دریافت اطلاعات مالی" />
        )}
      </div>
    </div>
  );
}
