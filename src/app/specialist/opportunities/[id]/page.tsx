"use client";

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import {
  ArrowRight,
  MapPin,
  Calendar,
  DollarSign,
  Send,
  Clock,
  Lock,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDate } from "@/core/utils/jalali";

interface OpportunityData {
  id: string;
  title: string;
  description: string;
  categoryName: string;
  provinceName?: string;
  cityName?: string;
  budgetMin?: number;
  budgetMax?: number;
  isUrgent: boolean;
  offerCount: number;
  createdAt: string;
}

export default function OpportunityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user } = useCurrentUser();

  const [opportunity, setOpportunity] = useState<OpportunityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [offer, setOffer] = useState({
    price: "",
    estimatedDays: "",
    description: "",
  });

  useEffect(() => {
    fetch(`/api/requests/${id}`, { headers: authHeaders() })
      .then((r) => r.json())
      .then((data) => {
        if (data.success) setOpportunity(data.data);
      })
      .catch(() => showToast("error", "خطا در دریافت اطلاعات"))
      .finally(() => setLoading(false));
  }, [id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offer.price || !offer.description) {
      showToast("error", "قیمت و توضیحات الزامی هستند");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          requestId: id,
          price: Number(offer.price),
          estimatedDays: Number(offer.estimatedDays) || 1,
          description: offer.description,
          specialistName: user?.firstName ? `${user.firstName} ${user.lastName || ""}`.trim() : "متخصص",
          specialistRating: 4.7,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "پیشنهاد شما ثبت شد. منتظر پاسخ مشتری باشید.");
        setTimeout(() => router.push("/specialist/dashboard"), 1000);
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
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="text-text-secondary">در حال بارگذاری...</div>
      </div>
    );
  }

  if (!opportunity) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center flex-col gap-4">
        <span className="text-6xl">❌</span>
        <p className="text-text-secondary">فرصت یافت نشد</p>
        <Link href="/specialist/dashboard">
          <Button>بازگشت به داشبورد</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">جزئیات فرصت</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Details */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-surface border border-border rounded-3xl p-6">
            <div className="flex items-center gap-2 flex-wrap mb-3">
              <Badge variant="info">{opportunity.categoryName}</Badge>
              {opportunity.isUrgent && <Badge variant="danger">فوری</Badge>}
              <Badge variant="default">{opportunity.offerCount.toLocaleString("fa-IR")} پیشنهاد دیگر</Badge>
            </div>
            <h1 className="text-xl font-bold mb-3">{opportunity.title}</h1>
            <p className="text-sm text-text-secondary leading-relaxed">{opportunity.description}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6 pt-6 border-t border-border">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-accent">
                  <MapPin size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">موقعیت</div>
                  <div className="text-sm font-medium">
                    {opportunity.provinceName} {opportunity.cityName && `- ${opportunity.cityName}`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-success">
                  <DollarSign size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">بودجه پیشنهادی</div>
                  <div className="text-sm font-medium">
                    {opportunity.budgetMin?.toLocaleString("fa-IR")} - {opportunity.budgetMax?.toLocaleString("fa-IR")} تومان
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
                    {formatJalaliDate(opportunity.createdAt)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-warning/10 flex items-center justify-center text-warning">
                  <Lock size={18} />
                </div>
                <div>
                  <div className="text-xs text-text-muted">اطلاعات تماس</div>
                  <div className="text-sm font-medium text-text-muted">پس از پذیرش پیشنهاد</div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-accent/10 border border-accent/20 rounded-3xl p-5">
            <div className="flex items-start gap-3">
              <AlertCircle size={20} className="text-accent shrink-0 mt-0.5" />
              <div className="text-sm text-text-secondary">
                <p className="font-medium text-text mb-1">راهنمای ثبت پیشنهاد موفق</p>
                <ul className="space-y-1 text-xs">
                  <li>✓ قیمت رقابتی و متناسب با بودجه مشتری پیشنهاد دهید</li>
                  <li>✓ توضیحات شامل: کیفیت خدمات، گارانتی، و ابزار مورد استفاده</li>
                  <li>✓ زمان‌بندی واقع‌بینانه ارائه دهید</li>
                  <li>✓ پس از پذیرش، اطلاعات تماس مشتری برای شما آزاد می‌شود</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Offer Form */}
        <div className="lg:sticky lg:top-24 h-fit">
          <form onSubmit={handleSubmit} className="bg-surface border border-border rounded-3xl p-6 space-y-4">
            <h3 className="font-bold text-lg mb-2">ثبت پیشنهاد</h3>

            <Input
              label="قیمت (تومان)"
              type="number"
              placeholder="۳۰۰,۰۰۰"
              value={offer.price}
              onChange={(e) => setOffer({ ...offer, price: e.target.value })}
              dir="ltr"
              required
            />

            <Input
              label="زمان انجام (روز)"
              type="number"
              placeholder="۱"
              value={offer.estimatedDays}
              onChange={(e) => setOffer({ ...offer, estimatedDays: e.target.value })}
              dir="ltr"
              required
            />

            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                توضیحات پیشنهاد <span className="text-danger">*</span>
              </label>
              <textarea
                value={offer.description}
                onChange={(e) => setOffer({ ...offer, description: e.target.value })}
                rows={5}
                placeholder="توضیح دهید چه خدماتی ارائه می‌دهید، چه گارانتی می‌دهید، و چرا مشتری باید شما را انتخاب کند..."
                className="w-full bg-bg border border-border rounded-xl px-4 py-3 text-sm outline-none focus:border-accent resize-none"
                required
              />
            </div>

            <Button type="submit" className="w-full" size="lg" loading={submitting}>
              <Send size={16} />
              ارسال پیشنهاد
            </Button>

            <p className="text-xs text-text-muted text-center">
              با ارسال پیشنهاد، قوانین کاریکسو را می‌پذیرید
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
