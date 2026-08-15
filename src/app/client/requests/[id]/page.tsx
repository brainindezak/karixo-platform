"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  MapPin,
  Calendar,
  DollarSign,
  Star,
  CheckCircle,
  Lock,
  Phone,
  MessageSquare,
  Clock,
  ShieldCheck,
  AlertCircle,
  FileText,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { RequestWorkflowActions } from "@/components/workflow/RequestWorkflowActions";
import { authHeaders } from "@/components/auth/session";
import type { RequestStatus } from "@/core/workflows/requestStateMachine";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";

type StatusVariant = "default" | "success" | "warning" | "danger" | "info" | "accent";
const statusMap: Record<string, { label: string; variant: StatusVariant }> = {
  created: { label: "ایجاد شده", variant: "default" },
  waiting_for_offers: { label: "در انتظار پیشنهاد", variant: "warning" },
  offers_received: { label: "دریافت پیشنهاد", variant: "info" },
  specialist_selected: { label: "متخصص انتخاب شد", variant: "accent" },
  waiting_payment: { label: "در انتظار پرداخت", variant: "warning" },
  payment_confirmed: { label: "پرداخت تایید شد", variant: "success" },
  contact_unlocked: { label: "اطلاعات تماس آزاد", variant: "success" },
  service_started: { label: "خدمات آغاز شد", variant: "info" },
  service_completed: { label: "خدمات تکمیل شد", variant: "success" },
  customer_confirmed: { label: "تایید نهایی مشتری", variant: "success" },
  waiting_settlement: { label: "در انتظار تسویه", variant: "warning" },
  settled: { label: "تسویه شد", variant: "success" },
  disputed: { label: "مورد اختلاف", variant: "danger" },
  cancelled: { label: "لغو شد", variant: "danger" },
};

interface RequestData {
  id: string;
  title: string;
  description: string;
  categoryName: string;
  serviceName?: string;
  provinceName?: string;
  cityName?: string;
  address?: string;
  budgetMin?: number;
  budgetMax?: number;
  status: string;
  offerCount: number;
  attachments?: string[];
  isUrgent: boolean;
  createdAt: string;
  selectedSpecialistId?: string;
  selectedOffer?: {
    id: string;
    price: number;
    specialistName: string;
    specialistPhone?: string;
    estimatedDays: number;
  };
}

interface OfferData {
  id: string;
  specialistName: string;
  specialistRating: number;
  price: number;
  estimatedDays: number;
  description: string;
  status: string;
  createdAt: string;
}

export default function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const [request, setRequest] = useState<RequestData | null>(null);
  const [offers, setOffers] = useState<OfferData[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [completing, setCompleting] = useState(false);

  const handleConfirmCompletion = async () => {
    setCompleting(true);
    try {
      const res = await fetch("/api/workflows/request-transition", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          requestId: id,
          currentStatus: request?.status,
          action: "confirm_completion",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        showToast("success", "پایان کار با موفقیت تایید شد");
        setRequest((prev) => (prev ? { ...prev, status: "customer_confirmed" } : prev));
      } else {
        showToast("error", data.message || "خطا در تایید");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setCompleting(false);
    }
  };

  const [refundRecord, setRefundRecord] = useState<{
    id: string;
    requestId: string;
    reason: string;
    status: string;
    reviewNote: string | null;
    createdAt: string;
    reviewedAt: string | null;
    completedAt: string | null;
  } | null>(null);

  useEffect(() => {
    Promise.all([
      fetch(`/api/requests/${id}`, { headers: authHeaders() }).then((r) => r.json()),
      fetch(`/api/offers?requestId=${id}`, { headers: authHeaders() }).then((r) => r.json()),
      fetch(`/api/refunds?requestId=${id}`, { headers: authHeaders() }).then((r) => r.json()),
    ])
      .then(([reqData, offData, refundData]) => {
        if (reqData.success) setRequest(reqData.data);
        if (offData.success) setOffers(offData.data.offers || []);
        if (refundData.success && refundData.data?.length > 0) {
          setRefundRecord(refundData.data[0]);
        }
      })
      .catch(() => showToast("error", "خطا در دریافت اطلاعات"))
      .finally(() => setLoading(false));
  }, [id]);

  const handleAcceptOffer = async () => {
    if (!selectedOfferId) return;
    setProcessing(true);
    try {
      const res = await fetch(`/api/offers/${selectedOfferId}/accept`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message || "متخصص انتخاب شد");
        setConfirmModal(false);
        const offer = offers.find((o) => o.id === selectedOfferId);
        setTimeout(() => {
          router.push(`/client/payment?request=${id}&offer=${selectedOfferId}&amount=${offer?.price}`);
        }, 800);
      } else {
        showToast("error", data.message || "خطا در پذیرش پیشنهاد");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050507] flex items-center justify-center text-zinc-400 font-mono text-xs">
        در حال بارگذاری اطلاعات سفارش...
      </div>
    );
  }

  if (!request) {
    return (
      <div className="min-h-screen bg-[#050507] flex items-center justify-center flex-col gap-4 text-white">
        <span className="text-4xl">❌</span>
        <p className="text-zinc-400">سفارش یافت نشد</p>
        <Link href="/client/dashboard">
          <Button variant="outline" className="border-zinc-800">بازگشت به میز کار</Button>
        </Link>
      </div>
    );
  }

  const status = statusMap[request.status] || { label: request.status, variant: "default" as const };
  const isPaid = ["payment_confirmed", "contact_unlocked", "service_started", "service_completed", "customer_confirmed", "waiting_settlement", "settled"].includes(request.status);
  const canAcceptOffer = ["waiting_for_offers", "offers_received"].includes(request.status);

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/requests" className="flex items-center gap-2 text-xs font-mono text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به لیست سفارش‌ها</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <span>جزئیات و پیگیری سفارش</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        {/* Request Overview Card */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 flex-wrap mb-2 font-mono text-xs">
                <Badge variant={status.variant}>{status.label}</Badge>
                {request.isUrgent && <Badge variant="danger">فوری</Badge>}
                <Badge variant="default">{request.categoryName}</Badge>
              </div>
              <h1 className="text-xl font-bold text-white mb-2">{request.title}</h1>
              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{request.description}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-zinc-800/80 font-mono text-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center">
                <MapPin size={16} />
              </div>
              <div>
                <div className="text-[10px] text-zinc-500">موقعیت</div>
                <div className="font-bold text-white">
                  {request.provinceName || "سراسر کشور"} {request.cityName && `، ${request.cityName}`}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                <DollarSign size={16} />
              </div>
              <div>
                <div className="text-[10px] text-zinc-500">بازه بودجه</div>
                <div className="font-bold text-emerald-400">
                  {formatToman(request.budgetMin ?? 0)} — {formatToman(request.budgetMax ?? 0)}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
                <Clock size={16} />
              </div>
              <div>
                <div className="text-[10px] text-zinc-500">تاریخ ثبت</div>
                <div className="font-bold text-white">
                  {formatJalaliDate(request.createdAt)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Selected Specialist (if paid) */}
        {isPaid && request.selectedOffer && (
          <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-3xl p-6">
            <div className="flex items-center gap-3 mb-4">
              <ShieldCheck size={22} className="text-emerald-400" />
              <div>
                <h2 className="font-bold text-sm text-white">پرداخت در امانت انجام شد • اطلاعات تماس آزاد شد</h2>
                <p className="text-xs text-zinc-400 font-mono mt-0.5">پروژه تحت پوشش ۱۰۰٪ تضمین کیفیت کاریکسو قرار دارد</p>
              </div>
            </div>

            <div className="bg-zinc-950/80 border border-zinc-800 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="font-bold text-sm text-white">{request.selectedOffer.specialistName}</div>
                  <div className="text-[10px] text-zinc-400 font-mono">متخصص منتخب</div>
                </div>
                <div className="text-left font-mono">
                  <div className="font-bold text-emerald-400 text-sm">
                    {formatToman(request.selectedOffer.price)}
                  </div>
                  <div className="text-[10px] text-zinc-500">محفوظ در Escrow</div>
                </div>
              </div>

              {request.selectedOffer.specialistPhone && (
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-zinc-800">
                  <a
                    href={`tel:${request.selectedOffer.specialistPhone}`}
                    className="flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-white text-xs font-bold transition-colors"
                  >
                    <Phone size={14} />
                    تماس مستقیم
                  </a>
                  <Link
                    href={`/chat?with=${request.selectedSpecialistId}`}
                    className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl text-white text-xs font-bold transition-colors"
                  >
                    <MessageSquare size={14} />
                    چت درون‌برنامه
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Offers list */}
        {canAcceptOffer && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-white">
                پیشنهادهای دریافت شده ({offers.length.toLocaleString("fa-IR")})
              </h2>
            </div>

            {offers.length === 0 ? (
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center text-xs font-mono text-zinc-400">
                در انتظار ارسال پیشنهاد توسط متخصصان واجد شرایط...
              </div>
            ) : (
              <div className="space-y-3">
                {offers.map((offer) => (
                  <div
                    key={offer.id}
                    className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 hover:border-blue-500/40 transition-all card-lift"
                  >
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-sm">
                          {offer.specialistName?.[0] || "م"}
                        </div>
                        <div>
                          <div className="font-bold text-sm text-white">{offer.specialistName}</div>
                          <div className="flex items-center gap-1 text-xs text-amber-400 font-mono">
                            <Star size={11} className="fill-amber-400" />
                            {offer.specialistRating?.toFixed(1) || "۵.۰"}
                          </div>
                        </div>
                      </div>
                      <div className="text-left font-mono">
                        <div className="text-base font-bold text-emerald-400">
                          {formatToman(offer.price)}
                        </div>
                        <div className="text-[10px] text-zinc-500">مدت: {offer.estimatedDays} روز</div>
                      </div>
                    </div>

                    <p className="text-xs text-zinc-300 mb-4 leading-relaxed">{offer.description}</p>

                    <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800/80">
                      <Button
                        size="sm"
                        className="cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs"
                        onClick={() => {
                          setSelectedOfferId(offer.id);
                          setConfirmModal(true);
                        }}
                      >
                        <CheckCircle size={13} className="ml-1" />
                        پذیرش و پرداخت امن
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Workflow Action Buttons */}
        {request.status === "service_completed" && (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 text-center">
            <h3 className="font-bold text-sm text-white mb-1">خدمات به پایان رسید</h3>
            <p className="text-xs text-zinc-400 mb-4">
              در صورت رضایت کامل، پایان کار را تایید نمایید تا تسویه با متخصص انجام شود.
            </p>
            <div className="flex gap-2 justify-center">
              <Button className="bg-emerald-600 hover:bg-emerald-500 text-xs font-bold rounded-xl" onClick={handleConfirmCompletion} loading={completing}>
                <CheckCircle size={14} className="ml-1" />
                تایید نهایی پایان کار
              </Button>
              <Link href={`/client/requests/${request.id}/dispute`}>
                <Button variant="danger" size="sm" className="rounded-xl text-xs">
                  ثبت اختلاف و شکایت
                </Button>
              </Link>
            </div>
          </div>
        )}
      </main>

      {/* Confirm Modal */}
      <Modal open={confirmModal} onClose={() => setConfirmModal(false)} title="تایید پذیرش پیشنهاد" size="sm">
        <div className="space-y-4 py-2">
          <div className="text-xs text-zinc-300 leading-relaxed">
            با پذیرش این آفر، وارد درگاه پرداخت امن کاریکسو می‌شوید و وجه در صندوق امانت تا رضایت شما نگهداری خواهد شد.
          </div>
          <div className="flex gap-2">
            <Button className="flex-1 bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl" loading={processing} onClick={handleAcceptOffer}>
              تایید و انتقال به درگاه
            </Button>
            <Button variant="outline" className="border-zinc-800 text-xs rounded-xl" onClick={() => setConfirmModal(false)}>
              انصراف
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
