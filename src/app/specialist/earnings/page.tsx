"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle,
  Clock,
  CreditCard,
  DollarSign,
  TrendingUp,
  Wallet,
  Landmark,
  PiggyBank,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";

// ─── KARIXO SPECIALIST FINANCIAL CENTER ────────────────────────────────────
// Wallet overview + escrow transactions + withdrawal requests, all computed
// from PostgreSQL (wallets / escrows / settlements). No mock figures.

interface Earnings {
  wallet: { availableBalance: number; lockedBalance: number };
  totals: {
    totalEarnings: number;
    escrowBalance: number;
    pendingWithdrawals: number;
    withdrawnAmount: number;
    commissionTotal: number;
    monthlyEarnings: number;
  };
  escrows: Array<{
    id: string;
    requestId: string;
    requestTitle: string | null;
    clientName: string | null;
    amount: number;
    commissionAmount: number;
    settlementAmount: number;
    status: string;
    releasedAt: string | null;
    createdAt: string;
  }>;
  withdrawals: Array<{
    id: string;
    amount: number;
    status: string;
    bankInfo: Record<string, unknown>;
    processedAt: string | null;
    createdAt: string;
  }>;
}

interface BankCard {
  id: string;
  bankName: string;
  cardHolderName: string;
  maskedPan: string;
  iban: string;
  verificationStatus: string;
  isDefault: boolean;
}

const escrowStatusMap: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" | "info" }> = {
  held_in_escrow: { label: "در صندوق امانت", variant: "info" },
  service_completed: { label: "تکمیل شده", variant: "warning" },
  release_requested: { label: "در انتظار آزادسازی", variant: "warning" },
  settled: { label: "تسویه شده", variant: "success" },
  refunded: { label: "بازگشت وجه", variant: "danger" },
  disputed: { label: "اختلاف", variant: "danger" },
  cancelled: { label: "لغو شده", variant: "default" },
};

const withdrawalStatusMap: Record<string, { label: string; variant: "success" | "warning" | "danger" | "default" }> = {
  pending: { label: "در انتظار", variant: "default" },
  processing: { label: "در حال پردازش", variant: "warning" },
  completed: { label: "پرداخت شد", variant: "success" },
  failed: { label: "رد شد", variant: "danger" },
};

export default function EarningsPage() {
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [cards, setCards] = useState<BankCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("escrows");
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [selectedCard, setSelectedCard] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    Promise.all([
      fetch("/api/specialists/me/earnings", { headers: authHeaders() }).then((r) => r.json()),
      fetch("/api/specialists/me/cards", { headers: authHeaders() }).then((r) => r.json()),
    ])
      .then(([earn, cardsData]) => {
        if (earn.success) setEarnings(earn.data);
        if (cardsData.success) {
          setCards(cardsData.data || []);
          const def = (cardsData.data || []).find((c: BankCard) => c.isDefault);
          setSelectedCard(def?.id || (cardsData.data || [])[0]?.id || "");
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const submitWithdrawal = async () => {
    const amount = Number(withdrawAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast("error", "مبلغ معتبر وارد کنید");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/specialists/me/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ amount, cardId: selectedCard || undefined }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message || "درخواست برداشت ثبت شد");
        setWithdrawOpen(false);
        setWithdrawAmount("");
        load();
      } else {
        showToast("error", data.message || "خطا در ثبت درخواست");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  const verifiedCards = cards.filter((c) => c.verificationStatus === "approved");

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">درآمد و تسویه</h1>
          <Link href="/specialist/bank-cards">
            <Button size="sm" variant="outline">
              <CreditCard size={14} />
              کارت‌های بانکی
            </Button>
          </Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Overview */}
        {loading ? (
          <div className="text-text-secondary text-sm">در حال بارگذاری...</div>
        ) : earnings ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-2 bg-gradient-to-br from-accent/20 to-accent/5 border border-accent/20 rounded-3xl p-6">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-12 h-12 rounded-2xl bg-accent/20 flex items-center justify-center text-accent">
                    <DollarSign size={22} />
                  </div>
                  <div>
                    <div className="text-xs text-text-secondary">موجودی قابل برداشت</div>
                    <div className="text-2xl font-bold" dir="ltr">
                      {formatToman(earnings.wallet.availableBalance)}
                    </div>
                  </div>
                </div>
                <Button
                  className="w-full"
                  size="sm"
                  disabled={verifiedCards.length === 0 || earnings.wallet.availableBalance < 50000}
                  onClick={() => setWithdrawOpen(true)}
                >
                  <Wallet size={14} />
                  درخواست برداشت
                </Button>
                {verifiedCards.length === 0 && (
                  <p className="text-[10px] text-text-muted mt-2 text-center">
                    برای برداشت ابتدا یک کارت بانکی تاییدشده ثبت کنید
                  </p>
                )}
                {earnings.wallet.availableBalance < 50000 && verifiedCards.length > 0 && (
                  <p className="text-[10px] text-text-muted mt-2 text-center">
                    حداقل مبلغ برداشت ۵۰,۰۰۰ تومان است
                  </p>
                )}
              </div>

              {[
                { label: "درآمد کل", value: earnings.totals.totalEarnings, icon: <TrendingUp size={20} />, color: "text-accent" },
                { label: "در صندوق امانت", value: earnings.totals.escrowBalance, icon: <PiggyBank size={20} />, color: "text-info" },
                { label: "برداشت شده", value: earnings.totals.withdrawnAmount, icon: <CheckCircle size={20} />, color: "text-success" },
                { label: "در انتظار پردازش", value: earnings.totals.pendingWithdrawals, icon: <Clock size={20} />, color: "text-warning" },
                { label: "کمیسیون کاریکسو", value: earnings.totals.commissionTotal, icon: <TrendingUp size={20} />, color: "text-danger" },
                { label: "درآمد ۳۰ روز اخیر", value: earnings.totals.monthlyEarnings, icon: <DollarSign size={20} />, color: "text-success" },
              ].map((s, i) => (
                <div key={i} className="bg-surface border border-border rounded-3xl p-5">
                  <div className={`${s.color} mb-2`}>{s.icon}</div>
                  <div className="text-lg font-bold" dir="ltr">{formatToman(s.value)}</div>
                  <div className="text-xs text-text-muted mt-1">{s.label}</div>
                </div>
              ))}
            </div>

            {/* Tabs: escrow transactions / withdrawals */}
            <Tabs
              tabs={[
                { id: "escrows", label: "پروژه‌ها و صندوق امانت", count: earnings.escrows.length },
                { id: "withdrawals", label: "برداشت‌ها", count: earnings.withdrawals.length },
              ]}
              activeTab={activeTab}
              onChange={setActiveTab}
            >
              {activeTab === "escrows" ? (
                earnings.escrows.length === 0 ? (
                  <EmptyState
                    icon={<Wallet size={40} />}
                    title="تراکنش پروژه‌ای ثبت نشده"
                    description="پس از پرداخت مشتری، مبلغ پروژه به صندوق امانت منتقل و در اینجا نمایش داده می‌شود."
                  />
                ) : (
                  <div className="bg-surface border border-border rounded-3xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-border">
                            <th className="text-right px-4 py-3 font-medium text-text-secondary">پروژه</th>
                            <th className="text-right px-4 py-3 font-medium text-text-secondary">مشتری</th>
                            <th className="text-right px-4 py-3 font-medium text-text-secondary">مبلغ ناخالص</th>
                            <th className="text-right px-4 py-3 font-medium text-text-secondary">کمیسیون</th>
                            <th className="text-right px-4 py-3 font-medium text-text-secondary">سهم شما</th>
                            <th className="text-right px-4 py-3 font-medium text-text-secondary">وضعیت</th>
                            <th className="text-right px-4 py-3 font-medium text-text-secondary">تاریخ</th>
                          </tr>
                        </thead>
                        <tbody>
                          {earnings.escrows.map((t) => {
                            const status = escrowStatusMap[t.status] || { label: t.status, variant: "default" as const };
                            return (
                              <tr key={t.id} className="border-b border-border hover:bg-[#1c1c1f]">
                                <td className="px-4 py-3 max-w-[180px] truncate">
                                  <Link href={`/specialist/opportunities/${t.requestId}`} className="hover:text-accent">
                                    {t.requestTitle || t.requestId}
                                  </Link>
                                </td>
                                <td className="px-4 py-3 text-text-secondary">{t.clientName || "—"}</td>
                                <td className="px-4 py-3 font-mono text-xs">{formatToman(t.amount)}</td>
                                <td className="px-4 py-3 text-danger font-mono text-xs">-{formatToman(t.commissionAmount)}</td>
                                <td className="px-4 py-3 font-bold text-success font-mono text-xs">+{formatToman(t.settlementAmount)}</td>
                                <td className="px-4 py-3">
                                  <Badge variant={status.variant} size="sm">{status.label}</Badge>
                                </td>
                                <td className="px-4 py-3 text-text-secondary font-mono text-xs">
                                  {formatJalaliDate(t.releasedAt || t.createdAt)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )
              ) : earnings.withdrawals.length === 0 ? (
                <EmptyState
                  icon={<CreditCard size={40} />}
                  title="برداشتی ثبت نشده"
                  description="از دکمه «درخواست برداشت» برای انتقال موجودی به کارت بانکی اقدام کنید."
                />
              ) : (
                <div className="bg-surface border border-border rounded-3xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border">
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">شناسه</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">مبلغ</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">کارت مقصد</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">وضعیت</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">تاریخ درخواست</th>
                          <th className="text-right px-4 py-3 font-medium text-text-secondary">پردازش</th>
                        </tr>
                      </thead>
                      <tbody>
                        {earnings.withdrawals.map((w) => {
                          const status = withdrawalStatusMap[w.status] || { label: w.status, variant: "default" as const };
                          const bank = (w.bankInfo ?? {}) as Record<string, string>;
                          return (
                            <tr key={w.id} className="border-b border-border hover:bg-[#1c1c1f]">
                              <td className="px-4 py-3 font-mono text-xs text-text-muted">{String(w.id).slice(0, 8)}</td>
                              <td className="px-4 py-3 font-bold font-mono text-xs">{formatToman(w.amount)}</td>
                              <td className="px-4 py-3 text-xs text-text-secondary">
                                {bank.bankName || "—"}
                                <span className="text-text-muted font-mono" dir="ltr"> {bank.maskedPan || ""}</span>
                              </td>
                              <td className="px-4 py-3">
                                <Badge variant={status.variant} size="sm">{status.label}</Badge>
                              </td>
                              <td className="px-4 py-3 text-text-secondary font-mono text-xs">{formatJalaliDate(w.createdAt)}</td>
                              <td className="px-4 py-3 text-text-secondary font-mono text-xs">
                                {w.processedAt ? formatJalaliDate(w.processedAt) : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </Tabs>
          </>
        ) : (
          <EmptyState icon={<Wallet size={40} />} title="خطا در دریافت اطلاعات مالی" />
        )}
      </div>

      {/* Withdrawal modal */}
      <Modal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        title="درخواست برداشت وجه"
        size="md"
      >
        <div className="space-y-4">
          <div className="bg-accent/10 border border-accent/20 rounded-2xl p-4 flex items-center justify-between">
            <div className="text-sm text-text-secondary">موجودی قابل برداشت</div>
            <div className="font-bold" dir="ltr">{formatToman(earnings?.wallet.availableBalance ?? 0)}</div>
          </div>

          <Input
            label="مبلغ (تومان)"
            type="number"
            placeholder="۵۰۰,۰۰۰"
            value={withdrawAmount}
            onChange={(e) => setWithdrawAmount(e.target.value)}
            dir="ltr"
            min={50000}
          />

          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">کارت مقصد</label>
            {verifiedCards.length === 0 ? (
              <div className="bg-warning/10 border border-warning/20 rounded-xl p-3 text-xs text-warning">
                کارت تاییدشده‌ای ندارید. ابتدا از بخش کارت‌های بانکی یک کارت ثبت و تایید کنید.
              </div>
            ) : (
              <div className="space-y-2">
                {verifiedCards.map((card) => (
                  <button
                    key={card.id}
                    onClick={() => setSelectedCard(card.id)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl border text-right transition-colors ${
                      selectedCard === card.id
                        ? "border-accent bg-accent/10"
                        : "border-border bg-bg hover:border-border-light"
                    }`}
                  >
                    <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center text-accent">
                      <Landmark size={18} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium">{card.bankName}</div>
                      <div className="text-xs text-text-muted font-mono" dir="ltr">{card.maskedPan}</div>
                    </div>
                    {card.isDefault && <Badge variant="info" size="sm">پیش‌فرض</Badge>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-2 pt-2">
            <Button
              className="flex-1"
              loading={submitting}
              disabled={verifiedCards.length === 0}
              onClick={submitWithdrawal}
            >
              <Wallet size={14} />
              ثبت درخواست
            </Button>
            <Button variant="outline" onClick={() => setWithdrawOpen(false)}>انصراف</Button>
          </div>
          <p className="text-[10px] text-text-muted text-center">
            پس از ثبت، مبلغ از موجودی شما کسر و پس از پردازش تیم مالی به کارت واریز می‌شود
          </p>
        </div>
      </Modal>
    </div>
  );
}
