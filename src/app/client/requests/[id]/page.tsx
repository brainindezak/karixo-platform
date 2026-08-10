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
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { RequestWorkflowActions } from "@/components/workflow/RequestWorkflowActions";
import { authHeaders } from "@/components/auth/session";
import { EscrowTracker } from "@/components/workflow/EscrowTracker";
import type { RequestStatus } from "@/core/workflows/requestStateMachine";
import { formatJalaliDate } from "@/core/utils/jalali";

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

  // Customer confirms the work is done → customer_confirmed.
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
        showToast("success", "پایان کار تایید شد");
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

  // M14: the refund record comes from PostgreSQL (GET /api/refunds?requestId=)
  // — never from localStorage.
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
        showToast("success", data.message);
        setConfirmModal(false);
        // Advance the request to `specialist_selected` so the payment step is
        // reachable in the workflow (previously the request stayed in
        // waiting_for_offers/offers_received forever). Non-fatal on failure.
        try {
          await fetch("/api/workflows/request-transition", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: JSON.stringify({
              requestId: id,
              currentStatus: request?.status,
              action: "select_specialist",
            }),
          });
        } catch {
          /* transition failure does not block the payment navigation */
        }
        // Navigate to payment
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
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="text-text-secondary">در حال بارگذاری...</div>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center flex-col gap-4">
        <span className="text-6xl">❌</span>
        <p className="text-text-secondary">درخواست یافت نشد</p>
        <Link href="/client/dashboard">
          <Button>بازگشت به داشبورد</Button>
        </Link>
      </div>
    );
  }

  const status = statusMap[request.status];
  const isPaid = ["payment_confirmed", "contact_unlocked", "service_started", "service_completed", "customer_confirmed", "waiting_settlement", "settled"].includes(request.status);
  const canAcceptOffer = ["waiting_for_offers", "offers_received"].includes(request.status);

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">جزئیات درخواست</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Request Card */}
        <div className="bg-surface border border-border rounded-3xl p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <Badge variant={status.variant}>{status.label}</Badge>
                {request.isUrgent && <Badge variant="danger">فوری</Badge>}
                <Badge variant="default">{request.categoryName}</Badge>
              </div>
              <h1 className="text-xl font-bold mb-2">{request.title}</h1>
              <p className="text-sm text-text-secondary leading-relaxed">{request.description}</p>

              {/* Attachments (M14.1) — uploaded via the shared WebP pipeline */}
              {request.attachments && request.attachments.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
                  {request.attachments.map((url: string) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="block bg-bg border border-border rounded-2xl overflow-hidden hover:border-border-light transition-colors"
                    >
                      {url.toLowerCase().endsWith(".pdf") ? (
                        <div className="flex items-center justify-center h-20 gap-1 text-text-secondary text-xs">
                          <FileText size={16} />
                          PDF
                        </div>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={url} alt="پیوست درخواست" className="w-full h-20 object-cover" />
                      )}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Meta info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-border">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-accent">
                <MapPin size={18} />
              </div>
              <div>
                <div className="text-xs text-text-muted">موقعیت</div>
                <div className="text-sm font-medium">
                  {request.provinceName} {request.cityName && `- ${request.cityName}`}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-success">
                <DollarSign size={18} />
              </div>
              <div>
                <div className="text-xs text-text-muted">بودجه</div>
                <div className="text-sm font-medium">
                  {request.budgetMin?.toLocaleString("fa-IR")} - {request.budgetMax?.toLocaleString("fa-IR")} تومان
                </div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-warning">
                <Clock size={18} />
              </div>
              <div>
                <div className="text-xs text-text-muted">تاریخ ثبت</div>
                <div className="text-sm font-medium">
                  {formatJalaliDate(request.createdAt)}
                </div>
              </div>
            </div>
          </div>

          {/* Contact info (locked/unlocked) */}
          {request.address && (
            <div className="mt-4 pt-4 border-t border-border">
              <div className="flex items-center gap-3">
                {isPaid ? (
                  <>
                    <div className="w-10 h-10 rounded-xl bg-success/10 flex items-center justify-center text-success">
                      <CheckCircle size={18} />
                    </div>
                    <div>
                      <div className="text-xs text-text-muted">آدرس کامل (بعد از پرداخت)</div>
                      <div className="text-sm font-medium">{request.address}</div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-10 h-10 rounded-xl bg-warning/10 flex items-center justify-center text-warning">
                      <Lock size={18} />
                    </div>
                    <div>
                      <div className="text-xs text-text-muted">آدرس کامل</div>
                      <div className="text-sm font-medium text-text-muted">
                        🔒 پس از پرداخت نمایش داده می‌شود
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Refund option while funds are still in escrow */}
        {["payment_confirmed", "contact_unlocked", "service_started", "service_completed", "customer_confirmed", "waiting_settlement"].includes(
          request.status
        ) && (
          <div className="bg-surface border border-border rounded-3xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-sm mb-1">از خدمات ناراضی هستید؟</h3>
              <p className="text-xs text-text-secondary">
                تا قبل از تسویه نهایی می‌توانید درخواست بازگشت وجه ثبت کنید.
              </p>
            </div>
            <Link href={`/client/requests/${request.id}/refund`} className="shrink-0">
              <Button variant="outline">درخواست بازگشت وجه</Button>
            </Link>
          </div>
        )}

        {/* Refund timeline — real DB record (statuses from the refunds table) */}
        {refundRecord && (
          <div className="bg-surface border border-border rounded-3xl p-5">
            <h3 className="font-bold text-sm mb-4">روند درخواست بازگشت وجه</h3>
            <div className="space-y-3">
              {(() => {
                const status = refundRecord.status;
                const rejected = status === "rejected";
                const steps = [
                  { label: "درخواست ثبت شد", done: true, time: refundRecord.createdAt, danger: false },
                  {
                    label: "در حال بررسی",
                    done: !["requested", "rejected"].includes(status) || rejected,
                    time: status !== "requested" ? refundRecord.reviewedAt : null,
                    danger: false,
                  },
                  {
                    label: rejected ? "رد شد" : "تایید شد",
                    done: rejected || ["approved", "completed"].includes(status),
                    time: refundRecord.reviewedAt,
                    danger: rejected,
                  },
                  {
                    label: "بازگشت وجه انجام شد",
                    done: status === "completed",
                    time: refundRecord.completedAt,
                    danger: false,
                  },
                ];
                return steps.map((step, i) => (
                  <div key={step.label} className="flex items-start gap-3">
                    <div className="flex flex-col items-center">
                      <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                        step.done
                          ? step.danger ? "bg-danger/20 text-danger" : "bg-success/20 text-success"
                          : "bg-surface-hover text-text-faint"
                      }`}>
                        {step.done ? <CheckCircle size={13} aria-hidden="true" /> : <span className="text-[10px]">{i + 1}</span>}
                      </div>
                      {i < 3 && <div className={`w-0.5 h-6 ${step.done ? (step.danger ? "bg-danger/40" : "bg-success/40") : "bg-surface-hover"}`} />}
                    </div>
                    <div className="text-sm">
                      <div className={step.done ? "font-medium" : "text-text-muted"}>{step.label}</div>
                      {step.time && <div className="text-[10px] text-text-faint">{formatJalaliDate(step.time)}</div>}
                    </div>
                  </div>
                ));
              })()}
            </div>
            {refundRecord.reviewNote && (
              <div className="mt-3 p-3 bg-bg border border-border rounded-xl text-xs text-text-secondary">
                <span className="font-medium">توضیح بررسی: </span>
                {refundRecord.reviewNote}
              </div>
            )}
          </div>
        )}

        {/* Selected Specialist (if paid) */}
        {isPaid && request.selectedOffer && (
          <div className="bg-gradient-to-br from-success/10 to-transparent border border-success/20 rounded-3xl p-6">
            <div className="flex items-center gap-3 mb-4">
              <ShieldCheck size={24} className="text-success" />
              <div>
                <h2 className="font-bold">پرداخت انجام شد - اطلاعات تماس آزاد شد</h2>
                <p className="text-xs text-text-secondary mt-0.5">با متخصص در ارتباط باشید</p>
              </div>
            </div>
            <div className="bg-surface rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <div className="font-bold">{request.selectedOffer.specialistName}</div>
                  <div className="text-xs text-text-muted">متخصص انتخاب شده</div>
                </div>
                <div className="text-left">
                  <div className="font-bold text-accent">
                    {request.selectedOffer.price.toLocaleString("fa-IR")} تومان
                  </div>
                  <div className="text-xs text-text-muted">مبلغ پرداختی</div>
                </div>
              </div>
              {request.selectedOffer.specialistPhone && (
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-border">
                  <a
                    href={`tel:${request.selectedOffer.specialistPhone}`}
                    className="flex items-center justify-center gap-2 px-4 py-2 bg-success hover:bg-[#16a34a] rounded-xl text-white text-sm font-medium transition-colors"
                  >
                    <Phone size={16} />
                    تماس
                  </a>
                  <Link
                    href={`/chat?with=${request.selectedSpecialistId}`}
                    className="flex items-center justify-center gap-2 px-4 py-2 bg-accent hover:bg-accent-hover rounded-xl text-white text-sm font-medium transition-colors"
                  >
                    <MessageSquare size={16} />
                    چت
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Offers */}
        {canAcceptOffer && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold">
                پیشنهادات دریافت شده ({offers.length.toLocaleString("fa-IR")})
              </h2>
              <div className="text-xs text-text-muted flex items-center gap-1">
                <Lock size={12} />
                اطلاعات تماس پس از پرداخت
              </div>
            </div>

            {offers.length === 0 ? (
              <div className="bg-surface border border-border rounded-3xl p-10 text-center">
                <span className="text-4xl block mb-3">⏳</span>
                <h3 className="font-bold mb-1">در انتظار پیشنهاد متخصصین</h3>
                <p className="text-sm text-text-muted">به محض دریافت پیشنهاد به شما اطلاع می‌دهیم</p>
              </div>
            ) : (
              <div className="space-y-3">
                {offers.map((offer) => (
                  <div
                    key={offer.id}
                    className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
                  >
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold">
                          {offer.specialistName?.[0] || "م"}
                        </div>
                        <div>
                          <div className="font-bold text-sm">{offer.specialistName}</div>
                          <div className="flex items-center gap-1 text-xs text-text-secondary">
                            <Star size={12} className="fill-warning text-warning" />
                            {offer.specialistRating.toFixed(1)}
                            <span className="text-text-muted mr-2">• متخصص تایید شده</span>
                          </div>
                        </div>
                      </div>
                      <div className="text-left">
                        <div className="text-lg font-bold text-accent">
                          {offer.price.toLocaleString("fa-IR")}
                        </div>
                        <div className="text-xs text-text-muted">تومان</div>
                      </div>
                    </div>
                    <p className="text-sm text-text-secondary mb-4 leading-relaxed">{offer.description}</p>
                    <div className="flex items-center justify-between pt-3 border-t border-border">
                      <div className="text-xs text-text-muted flex items-center gap-1">
                        <Clock size={12} />
                        زمان انجام: {offer.estimatedDays.toLocaleString("fa-IR")} روز
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm">
                          <MessageSquare size={14} />
                          چت با متخصص
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setSelectedOfferId(offer.id);
                            setConfirmModal(true);
                          }}
                        >
                          <CheckCircle size={14} />
                          پذیرفتن
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Workflow engine actions */}
        <RequestWorkflowActions
          requestId={request.id}
          status={request.status as RequestStatus}
          role="client"
          onTransitioned={(nextStatus) =>
            setRequest((prev) => (prev ? { ...prev, status: nextStatus } : prev))
          }
        />

        {/* Action buttons for completed/in-progress states */}
        {request.status === "service_completed" && (
          <div className="bg-surface border border-border rounded-3xl p-6 text-center">
            <h3 className="font-bold mb-2">خدمات به پایان رسید</h3>
            <p className="text-sm text-text-secondary mb-4">
              اگر از انجام کار راضی هستید، پایان کار را تایید کنید تا مراحل پایانی انجام شود
            </p>
            <div className="flex flex-col sm:flex-row gap-2 justify-center">
              <Button className="w-full sm:w-auto" onClick={handleConfirmCompletion} loading={completing}>
                <CheckCircle size={16} aria-hidden="true" />
                تایید پایان کار
              </Button>
              <Link href={`/client/requests/${request.id}/dispute`}>
                <Button variant="danger" className="w-full sm:w-auto">
                  ثبت شکایت
                </Button>
              </Link>
            </div>
          </div>
        )}

        {request.status === "customer_confirmed" && (
          <div className="bg-surface border border-border rounded-3xl p-6 text-center">
            <h3 className="font-bold mb-2">پایان کار تایید شد</h3>
            <p className="text-sm text-text-secondary mb-4">لطفا نظر خود را ثبت کنید و به متخصص امتیاز دهید</p>
            <div className="flex flex-col sm:flex-row gap-2 justify-center">
              <Link href={`/client/requests/${request.id}/review`}>
                <Button className="w-full sm:w-auto">ثبت نظر و امتیاز</Button>
              </Link>
              <Link href={`/client/requests/${request.id}/dispute`}>
                <Button variant="danger" className="w-full sm:w-auto">
                  ثبت شکایت
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Confirm Modal */}
      <Modal
        open={confirmModal}
        onClose={() => setConfirmModal(false)}
        title="تایید پذیرش پیشنهاد"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-4 bg-warning/10 border border-warning/20 rounded-2xl">
            <AlertCircle size={20} className="text-warning shrink-0 mt-0.5" />
            <div className="text-sm text-text-secondary">
              با پذیرش این پیشنهاد، سایر پیشنهادات به‌طور خودکار رد می‌شوند. پس از پرداخت،
              اطلاعات تماس متخصص برای شما نمایش داده می‌شود.
            </div>
          </div>

          {selectedOfferId &&
            (() => {
              const offer = offers.find((o) => o.id === selectedOfferId);
              if (!offer) return null;
              return (
                <div className="bg-bg rounded-2xl p-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-text-secondary">متخصص:</span>
                    <span className="font-medium">{offer.specialistName}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-text-secondary">مبلغ:</span>
                    <span className="font-bold text-accent">
                      {offer.price.toLocaleString("fa-IR")} تومان
                    </span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-text-secondary">زمان انجام:</span>
                    <span className="font-medium">{offer.estimatedDays} روز</span>
                  </div>
                </div>
              );
            })()}

          <div className="flex gap-2">
            <Button className="flex-1" loading={processing} onClick={handleAcceptOffer}>
              پذیرش و پرداخت
            </Button>
            <Button variant="secondary" onClick={() => setConfirmModal(false)}>
              انصراف
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
