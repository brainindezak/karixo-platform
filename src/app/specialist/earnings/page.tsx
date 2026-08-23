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
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";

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
  held_in_escrow: { label: "در انتظار تسویه", variant: "info" },
  service_completed: { label: "تکمیل شده", variant: "warning" },
  release_requested: { label: "درخواست تسویه ثبت شد", variant: "warning" },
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
    playClickTick();
    try {
      const res = await fetch("/api/specialists/me/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ amount, cardId: selectedCard || undefined }),
      });
      const data = await res.json();
      if (res.ok) {
        playEscrowTick();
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
    <div className="min-h-screen w-full bg-[#050507] text-white flex flex-col">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Wallet size={16} className="text-emerald-400" />
            <span>تراکنش‌ها و تسویه متخصص</span>
          </div>
          <Link href="/specialist/bank-cards">
            <Button size="sm" variant="outline" className="text-xs border-zinc-800">
              <CreditCard size={13} className="ml-1" />
              کارت‌های بانکی
            </Button>
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full min-w-0">
        {loading ? (
          <div className="text-zinc-500 text-xs text-center py-10">در حال بارگذاری اطلاعات مالی...</div>
        ) : earnings ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-2 bg-gradient-to-br from-emerald-950/30 to-zinc-900/80 border border-emerald-500/30 rounded-3xl p-6 shadow-xl">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 flex items-center justify-center text-emerald-400">
                    <DollarSign size={22} />
                  </div>
                  <div>
                    <div className="text-xs text-zinc-400">مبالغ تسویه‌شده (قابل واریز به شبا)</div>
                    <div className="text-2xl font-bold text-emerald-400" dir="ltr">
                      {formatToman(earnings.wallet.availableBalance)}
                    </div>
                  </div>
                </div>

                <Button
                  className="w-full cta-shine bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-2xl py-3 text-xs shadow-lg shadow-emerald-600/20"
                  size="sm"
                  disabled={verifiedCards.length === 0 || earnings.wallet.availableBalance < 50000}
                  onClick={() => setWithdrawOpen(true)}
                >
                  <Wallet size={14} className="ml-1" />
                  درخواست تسویه و برداشت به حساب بانکی
                </Button>
                {verifiedCards.length === 0 && (
                  <p className="text-[10px] text-zinc-500 mt-2 text-center">
                    برای برداشت، ابتدا یک کارت بانکی تاییدشده ثبت کنید
                  </p>
                )}
              </div>

              {[
                { label: "درآمد ثبت‌شده", value: earnings.totals.totalEarnings, icon: <TrendingUp size={18} />, color: "text-blue-400" },
                { label: "در انتظار تسویه", value: earnings.totals.escrowBalance, icon: <PiggyBank size={18} />, color: "text-cyan-400" },
                { label: "برداشت شده", value: earnings.totals.withdrawnAmount, icon: <CheckCircle size={18} />, color: "text-emerald-400" },
                { label: "در انتظار واریز", value: earnings.totals.pendingWithdrawals, icon: <Clock size={18} />, color: "text-amber-400" },
              ].map((s, i) => (
                <div key={i} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 card-lift">
                  <div className={`${s.color} mb-1.5`}>{s.icon}</div>
                  <div className="text-base font-bold text-white" dir="ltr">{formatToman(s.value)}</div>
                  <div className="text-[10px] text-zinc-400 mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>

            <Tabs
              tabs={[
                { id: "escrows", label: "پروژه‌ها و مبالغ قرارداد", count: earnings.escrows.length },
                { id: "withdrawals", label: "تاریخچه برداشت‌ها", count: earnings.withdrawals.length },
              ]}
              activeTab={activeTab}
              onChange={setActiveTab}
            >
              {activeTab === "escrows" ? (
                earnings.escrows.length === 0 ? (
                  <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center text-xs text-zinc-500">
                    هنوز تراکنش قراردادی برای نمایش وجود ندارد.
                  </div>
                ) : (
                  <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl overflow-hidden mt-4">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                            <th className="text-right px-4 py-3 font-medium">عنوان پروژه</th>
                            <th className="text-right px-4 py-3 font-medium">کارفرما</th>
                            <th className="text-right px-4 py-3 font-medium">مبلغ ناخالص</th>
                            <th className="text-right px-4 py-3 font-medium">کمیسیون</th>
                            <th className="text-right px-4 py-3 font-medium">سهم خالص</th>
                            <th className="text-right px-4 py-3 font-medium">وضعیت</th>
                            <th className="text-right px-4 py-3 font-medium">تاریخ</th>
                          </tr>
                        </thead>
                        <tbody>
                          {earnings.escrows.map((t) => {
                            const status = escrowStatusMap[t.status] || { label: t.status, variant: "default" as const };
                            return (
                              <tr key={t.id} className="border-b border-zinc-800/60 hover:bg-zinc-900/80 transition-colors">
                                <td className="px-4 py-3 font-bold text-white max-w-[180px] truncate">
                                  <Link href={`/specialist/opportunities/${t.requestId}`} className="hover:text-blue-400">
                                    {t.requestTitle || t.requestId}
                                  </Link>
                                </td>
                                <td className="px-4 py-3 text-zinc-300">{t.clientName || "—"}</td>
                                <td className="px-4 py-3 text-zinc-400">{formatToman(t.amount)}</td>
                                <td className="px-4 py-3 text-red-400">-{formatToman(t.commissionAmount)}</td>
                                <td className="px-4 py-3 font-bold text-emerald-400">+{formatToman(t.settlementAmount)}</td>
                                <td className="px-4 py-3">
                                  <Badge variant={status.variant} size="sm">{status.label}</Badge>
                                </td>
                                <td className="px-4 py-3 text-zinc-500">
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
              ) : (
                <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl overflow-hidden mt-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-zinc-800 bg-zinc-950/60 text-zinc-400">
                          <th className="text-right px-4 py-3 font-medium">شناسه</th>
                          <th className="text-right px-4 py-3 font-medium">مبلغ</th>
                          <th className="text-right px-4 py-3 font-medium">کارت مقصد</th>
                          <th className="text-right px-4 py-3 font-medium">وضعیت</th>
                          <th className="text-right px-4 py-3 font-medium">تاریخ درخواست</th>
                        </tr>
                      </thead>
                      <tbody>
                        {earnings.withdrawals.map((w) => {
                          const status = withdrawalStatusMap[w.status] || { label: w.status, variant: "default" as const };
                          const bank = (w.bankInfo ?? {}) as Record<string, string>;
                          return (
                            <tr key={w.id} className="border-b border-zinc-800/60 hover:bg-zinc-900/80 transition-colors">
                              <td className="px-4 py-3 text-zinc-500">{String(w.id).slice(0, 8)}</td>
                              <td className="px-4 py-3 font-bold text-emerald-400">{formatToman(w.amount)}</td>
                              <td className="px-4 py-3 text-zinc-300">
                                {bank.bankName || "بانک"}
                                <span className="text-zinc-500" dir="ltr"> {bank.maskedPan || ""}</span>
                              </td>
                              <td className="px-4 py-3">
                                <Badge variant={status.variant} size="sm">{status.label}</Badge>
                              </td>
                              <td className="px-4 py-3 text-zinc-500">{formatJalaliDate(w.createdAt)}</td>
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
          <div className="p-8 text-center text-xs text-zinc-500">اطلاعات مالی در دسترس نیست.</div>
        )}
      </main>

      {/* Withdrawal Modal */}
      <Modal open={withdrawOpen} onClose={() => setWithdrawOpen(false)} title="درخواست تسویه به حساب بانکی" size="sm">
        <div className="space-y-4 py-2">
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-3 flex items-center justify-between text-xs">
            <span className="text-zinc-400">مبالغ تسویه‌شده:</span>
            <span className="font-bold text-emerald-400" dir="ltr">{formatToman(earnings?.wallet.availableBalance ?? 0)}</span>
          </div>

          <Input
            label="مبلغ درخواستی (تومان)"
            type="number"
            placeholder="۵۰۰,۰۰۰"
            value={withdrawAmount}
            onChange={(e) => setWithdrawAmount(e.target.value)}
            dir="ltr"
            min={50000}
            className="bg-zinc-950"
          />

          <div className="flex gap-2 pt-2">
            <Button
              className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-xs font-bold"
              loading={submitting}
              disabled={verifiedCards.length === 0}
              onClick={submitWithdrawal}
            >
              ثبت درخواست واریز
            </Button>
            <Button variant="outline" className="border-zinc-800 text-xs" onClick={() => setWithdrawOpen(false)}>انصراف</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
