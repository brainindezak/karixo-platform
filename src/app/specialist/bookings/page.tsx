"use client";

import { useState, useEffect } from "react";
import { authHeaders } from "@/components/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { Calendar } from "lucide-react";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";
import { showToast } from "@/components/ui/Toast";
import { ContractAmountPanel } from "@/components/finance/ContractAmountPanel";
import { ContractCancellationPanel } from "@/components/requests/ContractCancellationPanel";
import { Modal } from "@/components/ui/Modal";
import { classifyBookingOrder } from "@/core/orders/orderClassification";

interface Booking {
  id: string;
  serviceId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: string;
  price: string;
  contractId: string | null;
  contractCurrency: "TOMAN" | "IRR" | null;
  contractAmountMinor?: number | null;
  contractWorkflowVersion?: "v1_escrow" | "v2_direct" | null;
  clientNotes?: string;
  createdAt: string;
}

const statusMap: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  pending: { label: "در انتظار بررسی شما", variant: "warning" },
  confirmed: { label: "تایید شده توسط شما", variant: "info" },
  payment_pending: { label: "در انتظار پرداخت مشتری", variant: "warning" },
  paid: { label: "پرداخت ثبت‌شده", variant: "success" },
  in_progress: { label: "در حال اجرا", variant: "info" },
  waiting_confirmation: { label: "پایان خدمت اعلام شد — در انتظار تایید مشتری", variant: "warning" },
  completed: { label: "تکمیل و تسویه شده", variant: "success" },
  customer_confirmed: { label: "تایید نهایی مشتری", variant: "success" },
  waiting_settlement: { label: "در انتظار تسویه مالی", variant: "success" },
  settled: { label: "تسویه شد", variant: "success" },
  cancelled: { label: "لغو شد", variant: "danger" },
  rejected: { label: "رد شد", variant: "danger" },
  expired: { label: "منقضی شد", variant: "default" },
  disputed: { label: "اختلاف ثبت شد", variant: "danger" },
};

/** v2_direct wording: no deposit/escrow settlement through Karixo. */
const statusMapV2: Partial<typeof statusMap> = {
  waiting_confirmation: { label: "پایان خدمت اعلام شد", variant: "success" },
  completed: { label: "پایان خدمت اعلام شد", variant: "success" },
  customer_confirmed: { label: "پروژه نهایی شد", variant: "success" },
  settled: { label: "پروژه نهایی شد", variant: "success" },
};

export default function SpecialistBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  // Bucket tabs (core/orders/orderClassification): finished bookings leave
  // the active list and stay reachable as history — never deleted.
  const [filter, setFilter] = useState<string>("active");
  const [completeTarget, setCompleteTarget] = useState<Booking | null>(null);
  const [completing, setCompleting] = useState(false);
  const [directReceiptConfirmed, setDirectReceiptConfirmed] = useState(false);

  const openCompleteModal = (booking: Booking) => {
    setDirectReceiptConfirmed(false);
    setCompleteTarget(booking);
  };

  const completeService = async () => {
    if (!completeTarget) return;
    if (!directReceiptConfirmed) {
      showToast("error", "دریافت مستقیم مبلغ از مشتری را تأیید کنید");
      return;
    }
    setCompleting(true);
    playClickTick();
    try {
      const res = await fetch(`/api/bookings/${completeTarget.id}`, {
        method: "PATCH",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete_service",
          directReceiptConfirmed: true,
        }),
      });
      const json = await res.json();
      if (json.success) {
        playSuccessChime();
        setCompleteTarget(null);
        const commission = json.data?.commission as
          | { status?: string; invoiceId?: string; amountMinor?: string }
          | undefined;
        if (commission?.status === "issued") {
          showToast(
            "success",
            `پایان خدمت ثبت شد؛ کمیسیون ${commission.amountMinor ? formatToman(Number(commission.amountMinor)) : ""} صادر شده و برای پرداخت آن به درگاه هدایت می‌شوید`,
          );
          setTimeout(() => {
            window.location.assign(
              commission.invoiceId
                ? `/specialist/commission?invoiceId=${encodeURIComponent(commission.invoiceId)}`
                : "/specialist/commission",
            );
          }, 600);
        } else if (commission?.status === "exempt") {
          showToast("success", "پایان خدمت ثبت شد؛ این پروژه مشمول کمیسیون نیست");
          setBookings((prev) => prev.map((b) => (b.id === completeTarget.id ? { ...b, status: json.data.status } : b)));
        } else {
          showToast("success", json.message || "پایان خدمت ثبت شد");
          setBookings((prev) => prev.map((b) => (b.id === completeTarget.id ? { ...b, status: json.data.status } : b)));
        }
      } else {
        showToast("error", json.message || "خطا در ثبت پایان خدمت");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setCompleting(false);
    }
  };

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/bookings", { headers: authHeaders() });
        const json = await res.json();
        if (json.success) setBookings(json.data);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const bucketOf = (b: Booking) => classifyBookingOrder(b.status, b.contractWorkflowVersion);
  const countOf = (tab: string) => bookings.filter((b) => {
    if (tab === "all") return true;
    if (tab === "active") {
      const bucket = bucketOf(b);
      return bucket === "active" || bucket === "disputed";
    }
    return bucketOf(b) === tab;
  }).length;
  const visibleBookings = bookings.filter((b) => {
    if (filter === "all") return true;
    if (filter === "active") {
      const bucket = bucketOf(b);
      return bucket === "active" || bucket === "disputed";
    }
    return bucketOf(b) === filter;
  });

  const handleAction = async (id: string, action: string) => {
    playClickTick();
    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: "PATCH",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (json.success) {
        playSuccessChime();
        setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, status: json.data.status } : b)));
      } else {
        showToast("error", json.message || "خطا در انجام عملیات");
      }
    } catch {}
  };

  return (
    <AppPage maxWidth="5xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/dashboard"
          backLabel="بازگشت به میز کار"
          title="مدیریت رزروهای تقویمی"
        />

        <div className="flex flex-wrap gap-2">
          {[
            { key: "active", label: `فعال (${countOf("active").toLocaleString("fa-IR")})` },
            { key: "completed", label: `تکمیل‌شده (${countOf("completed").toLocaleString("fa-IR")})` },
            { key: "cancelled", label: `لغوشده (${countOf("cancelled").toLocaleString("fa-IR")})` },
            { key: "all", label: "همه رزروها" },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => {
                playClickTick();
                setFilter(f.key);
              }}
              className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                filter === f.key
                  ? "bg-accent text-white shadow-sm"
                  : "border border-border bg-surface text-text-muted hover:text-text"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3"><CardSkeleton /><CardSkeleton /></div>
        ) : visibleBookings.length === 0 ? (
          <div className="surface-card">
            <EmptyState icon={<Calendar size={32} />} title="رزروی در این وضعیت یافت نشد" />
          </div>
        ) : (
          <div className="space-y-3">
            {visibleBookings.map((b) => {
              const isV2 = b.contractWorkflowVersion === "v2_direct";
              const meta = (isV2 ? statusMapV2[b.status] : undefined) || statusMap[b.status] || { label: b.status, variant: "default" as const };
              // Post-acceptance v2 bookings cancel only through the mutual
              // cancellation panel below; the direct button remains for
              // pre-approval reservations and legacy v1 bookings.
              const directCancelOk = b.status === "pending" || (b.status === "confirmed" && !isV2);
              return (
                <div key={b.id} className="surface-card surface-card-hover p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="mb-1 text-sm font-bold text-text">{b.bookingDate} — از ساعت {b.startTime} تا {b.endTime}</div>
                      <div className="text-xs text-text-secondary">مبلغ توافق‌شده: <span className="font-bold text-success">{formatToman(Number(b.price))}</span></div>
                      {b.clientNotes && <div className="mt-1 text-xs text-text-muted">یادداشت کارفرما: {b.clientNotes}</div>}
                      <div className="mt-2 text-[11px] text-text-faint">ثبت درخواست: {formatJalaliDate(b.createdAt)}</div>
                    </div>
                    <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
                    {b.status === "pending" && (
                      <>
                        <Button size="sm" variant="success" onClick={() => handleAction(b.id, "approve")}>تایید و پذیرش رزرو</Button>
                        <Button size="sm" variant="outline" onClick={() => handleAction(b.id, "reject")}>رد رزرو</Button>
                      </>
                    )}
                    {b.status === "confirmed" && (
                      <Button size="sm" onClick={() => handleAction(b.id, "start_service")}>شروع خدمت</Button>
                    )}
                    {b.status === "in_progress" && (
                      <Button size="sm" variant="success" onClick={() => openCompleteModal(b)}>تأیید پایان خدمت</Button>
                    )}
                    {directCancelOk && (
                      <Button size="sm" variant="outline" className="text-danger" onClick={() => handleAction(b.id, "cancel_by_specialist")}>لغو رزرو</Button>
                    )}
                  </div>
                  {b.contractId && <div className="mt-5"><ContractCancellationPanel contractId={b.contractId} /></div>}
                  {b.contractId && !isV2 && <div className="mt-4"><ContractAmountPanel contractId={b.contractId} currency={b.contractCurrency ?? "TOMAN"} participantRole="specialist" /></div>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={completeTarget !== null}
        onClose={() => setCompleteTarget(null)}
        title="تأیید پایان خدمت"
        size="sm"
      >
        <div className="space-y-4 py-2">
          <p className="text-xs leading-relaxed text-text-secondary">
            مبلغ قرارداد هنگام ثبت رزرو تثبیت شده و قابل تغییر نیست. با ثبت پایان خدمت،
            کمیسیون پروژه (در صورت شمول) بلافاصله محاسبه می‌شود و شما برای پرداخت آن به صفحه پرداخت کمیسیون هدایت می‌شوید؛
            اولین پروژه تکمیل‌شده هر متخصص بدون کمیسیون است.
          </p>
          <div className="rounded-xl border border-border bg-surface-muted px-3 py-2">
            <span className="mb-1 block text-xs font-bold text-text">مبلغ قرارداد (تومان) — تثبیت‌شده هنگام رزرو</span>
            <span className="text-sm font-bold text-success" dir="ltr">
              {formatToman(Number(completeTarget?.contractAmountMinor ?? completeTarget?.price ?? 0))}
            </span>
          </div>
          <label className="flex items-start gap-2 text-xs leading-relaxed text-text-secondary">
            <input
              type="checkbox"
              checked={directReceiptConfirmed}
              onChange={(e) => setDirectReceiptConfirmed(e.target.checked)}
              className="mt-0.5"
              aria-label="تأیید دریافت مستقیم مبلغ"
            />
            تأیید می‌کنم خدمت را کامل انجام داده‌ام و مبلغ قرارداد را مستقیماً از مشتری دریافت کرده‌ام.
          </label>
          <div className="flex gap-2">
            <Button className="flex-1" variant="success" onClick={completeService} loading={completing}>
              ثبت پایان خدمت
            </Button>
            <Button variant="outline" onClick={() => setCompleteTarget(null)}>
              انصراف
            </Button>
          </div>
        </div>
      </Modal>
    </AppPage>
  );
}
