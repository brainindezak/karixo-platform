"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  MapPin,
  Clock,
  FileText,
  AlertCircle,
  Send,
  CheckCircle,
  Briefcase,
  Calendar,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { formatRelativeTime, formatJalaliDate } from "@/core/utils/jalali";

interface PublicRequest {
  id: string;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string | null;
  provinceName: string | null;
  cityName: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  isUrgent: boolean;
  offerCount: number;
  status: string;
  createdAt: string;
  preferredDate: string | null;
}

function formatBudget(min: number | null, max: number | null): string {
  if (min == null && max == null) return "توافقی";
  if (min != null && max != null && min === max) return `${min.toLocaleString("fa-IR")} تومان`;
  return `${(min ?? 0).toLocaleString("fa-IR")} - ${(max ?? 0).toLocaleString("fa-IR")} تومان`;
}

export default function PublicRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user, isAuthenticated } = useCurrentUser();

  const [request, setRequest] = useState<PublicRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Offer form state (specialist flow)
  const [offerOpen, setOfferOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [days, setDays] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch(`/api/explore/requests/${id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setRequest(d.data);
        else setNotFound(true);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [id]);

  // Owner detection: the public API never returns userId, so ownership is
  // confirmed by calling the private request API (returns 200 only for the
  // owner). Non-owners get 403 → isOwner stays false.
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    if (!isAuthenticated || user?.role !== "client") return;
    fetch(`/api/requests/${id}`, { headers: authHeaders() })
      .then((r) => r.ok)
      .then(setIsOwner)
      .catch(() => setIsOwner(false));
  }, [id, isAuthenticated, user?.role]);
  const canOffer =
    isAuthenticated && user?.role === "specialist" && request?.status === "waiting_for_offers";

  const submitOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!price || !description) {
      showToast("error", "قیمت و توضیحات پیشنهاد الزامی هستند");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          requestId: id,
          price: Number(price),
          estimatedDays: Number(days) || 1,
          description,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "پیشنهاد شما با موفقیت ثبت شد");
        setTimeout(() => router.push("/specialist/offers"), 900);
      } else {
        showToast("error", data.message || "خطا در ثبت پیشنهاد");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <div className="flex-1 flex items-center justify-center text-text-secondary">در حال بارگذاری...</div>
        <Footer />
      </div>
    );
  }

  if (notFound || !request) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <div className="flex-1 flex items-center justify-center flex-col gap-4">
          <AlertCircle size={48} className="text-text-muted" aria-hidden="true" />
          <p className="text-text-secondary">درخواست یافت نشد یا دیگر در بازار فعال نیست</p>
          <Link href="/explore">
            <Button>بازگشت به بازار</Button>
          </Link>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <ToastContainer />
      <Navbar />

      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 py-8 w-full">
        <Link href="/explore" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text mb-6">
          <ArrowRight size={16} aria-hidden="true" />
          بازگشت به بازار
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
          {/* Main column */}
          <div className="space-y-6">
            {/* Header */}
            <div className="bg-surface border border-border rounded-3xl p-6">
              <div className="flex items-center gap-2 flex-wrap mb-3">
                {request.categoryName && <Badge variant="info">{request.categoryName}</Badge>}
                {request.isUrgent && <Badge variant="danger">فوری</Badge>}
                <Badge variant={request.status === "offers_received" ? "success" : "warning"}>
                  {request.status === "offers_received" ? "دریافت پیشنهاد" : "در انتظار پیشنهاد"}
                </Badge>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black mb-4">{request.title}</h1>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-border text-sm">
                <div className="flex items-center gap-2 text-text-muted">
                  <MapPin size={15} aria-hidden="true" />
                  {request.cityName ?? request.provinceName ?? "—"}
                </div>
                <div className="flex items-center gap-2 text-text-muted">
                  <Clock size={15} aria-hidden="true" />
                  {formatRelativeTime(request.createdAt)}
                </div>
                <div className="flex items-center gap-2 text-text-muted">
                  <FileText size={15} aria-hidden="true" />
                  {request.offerCount.toLocaleString("fa-IR")} پیشنهاد
                </div>
                <div className="flex items-center gap-2 text-text-muted">
                  <Calendar size={15} aria-hidden="true" />
                  {request.preferredDate ? formatJalaliDate(request.preferredDate) : "زمان توافقی"}
                </div>
              </div>
            </div>

            {/* Description */}
            <div className="bg-surface border border-border rounded-3xl p-6">
              <h2 className="font-bold mb-3">توضیحات درخواست</h2>
              <p className="text-sm text-text-secondary leading-relaxed whitespace-pre-line">
                {request.description}
              </p>
            </div>
          </div>

          {/* Sidebar */}
          <div className="space-y-4">
            {/* Budget */}
            <div className="bg-surface border border-border rounded-3xl p-5">
              <div className="text-xs text-text-muted mb-1">بودجه پروژه</div>
              <div className="text-xl font-black text-accent">{formatBudget(request.budgetMin, request.budgetMax)}</div>
            </div>

            {/* Marketplace action */}
            {canOffer && (
              <div className="bg-accent/10 border border-accent/20 rounded-3xl p-5">
                {!offerOpen ? (
                  <>
                    <h3 className="font-bold mb-1">متخصص هستید؟</h3>
                    <p className="text-xs text-text-secondary mb-4">برای این درخواست پیشنهاد ارسال کنید</p>
                    <Button className="w-full" onClick={() => setOfferOpen(true)}>
                      <Send size={16} aria-hidden="true" />
                      ارسال پیشنهاد
                    </Button>
                  </>
                ) : (
                  <form onSubmit={submitOffer} className="space-y-3">
                    <h3 className="font-bold">ثبت پیشنهاد</h3>
                    <Input
                      label="قیمت (تومان)"
                      type="number"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      dir="ltr"
                      required
                    />
                    <Input
                      label="زمان انجام (روز)"
                      type="number"
                      value={days}
                      onChange={(e) => setDays(e.target.value)}
                      dir="ltr"
                    />
                    <Textarea
                      label="توضیحات پیشنهاد"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={4}
                      required
                    />
                    <Button type="submit" className="w-full" loading={submitting}>
                      تایید و ارسال
                    </Button>
                    <button
                      type="button"
                      onClick={() => setOfferOpen(false)}
                      className="w-full text-xs text-text-muted hover:text-text"
                    >
                      انصراف
                    </button>
                  </form>
                )}
              </div>
            )}

            {!isAuthenticated && (
              <div className="bg-surface border border-border rounded-3xl p-5 text-center">
                <p className="text-sm text-text-secondary mb-3">متخصص هستید؟ برای ارسال پیشنهاد وارد شوید</p>
                <Link href={`/login?next=/requests/${request.id}`}>
                  <Button variant="outline" className="w-full">ورود متخصصین</Button>
                </Link>
              </div>
            )}

            {isOwner && (
              <div className="bg-success/10 border border-success/20 rounded-3xl p-5">
                <div className="flex items-center gap-2 font-bold text-sm mb-2">
                  <CheckCircle size={16} className="text-success" aria-hidden="true" />
                  این درخواست شماست
                </div>
                <p className="text-xs text-text-secondary mb-4">
                  {request.offerCount.toLocaleString("fa-IR")} پیشنهاد دریافت کرده‌اید
                </p>
                <Link href={`/client/requests/${request.id}`}>
                  <Button className="w-full" variant="secondary">
                    <Briefcase size={16} aria-hidden="true" />
                    مشاهده پیشنهادها
                  </Button>
                </Link>
              </div>
            )}

            {/* Similar category link */}
            <Link
              href={`/explore?category=${request.categoryId}`}
              className="block bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all text-sm text-text-secondary"
            >
              مشاهده درخواست‌های مشابه در {request.categoryName ?? "این دسته"} ←
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
