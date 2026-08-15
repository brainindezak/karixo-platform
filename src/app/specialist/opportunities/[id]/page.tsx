"use client";

import { useState, useEffect, use } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  CheckCircle,
  XCircle,
  MessageSquare,
  Paperclip,
  Trash2,
  Pencil,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";
import { processImage, uploadImage } from "@/core/utils/image";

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
  attachments?: string[];
  status: string;
}

interface MyOffer {
  id: string;
  requestId: string;
  price: number;
  estimatedDays: number | null;
  description: string | null;
  attachments: string[];
  status: string;
  createdAt: string;
  updatedAt: string;
}

export default function OpportunityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useCurrentUser();

  const [opportunity, setOpportunity] = useState<OpportunityData | null>(null);
  const [myOffer, setMyOffer] = useState<MyOffer | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editMode, setEditMode] = useState(searchParams.get("edit") === "1");
  const [cancelTarget, setCancelTarget] = useState(false);
  const [releaseTarget, setReleaseTarget] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [offer, setOffer] = useState({
    price: "",
    estimatedDays: "",
    description: "",
  });
  const [attachments, setAttachments] = useState<string[]>([]);

  const load = () => {
    Promise.all([
      fetch(`/api/requests/${id}`, { headers: authHeaders() }).then((r) => r.json()),
      fetch(`/api/offers`, { headers: authHeaders() }).then((r) => r.json()),
    ])
      .then(([reqData, offersData]) => {
        if (reqData.success) {
          setOpportunity(reqData.data);
          setOffer({
            price: String(reqData.data.budgetMax ?? ""),
            estimatedDays: "",
            description: "",
          });
        }
        if (offersData.success) {
          const mine = (offersData.data.offers || []).find(
            (o: MyOffer) => o.requestId === id
          );
          if (mine) {
            setMyOffer(mine);
            setAttachments(mine.attachments || []);
            if (searchParams.get("edit") === "1") {
              setOffer({
                price: String(mine.price),
                estimatedDays: String(mine.estimatedDays ?? ""),
                description: mine.description ?? "",
              });
            }
          }
        }
      })
      .catch(() => showToast("error", "خطا در دریافت اطلاعات"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const uploadAttachment = async (file: File) => {
    setUploading(true);
    try {
      let url: string | null = null;
      if (file.type.startsWith("image/")) {
        const processed = await processImage(file, { maxDimension: 1280, quality: 0.82 });
        url = await uploadImage(processed.blob, "offers", authHeaders);
      } else {
        const form = new FormData();
        form.append("file", file);
        form.append("folder", "offers");
        const res = await fetch("/api/files/upload", { method: "POST", headers: authHeaders(), body: form });
        const data = await res.json();
        if (res.ok && data.success) url = data.data.url;
      }
      if (url) {
        setAttachments((prev) => (prev.includes(url) ? prev : [...prev, url]));
        showToast("success", "فایل با موفقیت پیوست شد");
      } else {
        showToast("error", "خطا در بارگذاری فایل");
      }
    } catch {
      showToast("error", "فایل نامعتبر است");
    } finally {
      setUploading(false);
    }
  };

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
          attachments,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "پیشنهاد شما با موفقیت ثبت شد. منتظر پاسخ کارفرما باشید.");
        setTimeout(() => router.push("/specialist/offers"), 1000);
      } else {
        showToast("error", data.message || "خطا در ثبت پیشنهاد");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myOffer) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/offers/${myOffer.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          price: Number(offer.price),
          estimatedDays: Number(offer.estimatedDays) || 1,
          description: offer.description,
          attachments,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "پیشنهاد ویرایش شد");
        setEditMode(false);
        load();
      } else {
        showToast("error", data.message || "خطا در ویرایش پیشنهاد");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOffer = async () => {
    if (!myOffer) return;
    try {
      const res = await fetch(`/api/offers/${myOffer.id}/cancel`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "پیشنهاد شما پس گرفته شد");
        setCancelTarget(false);
        load();
      } else {
        showToast("error", data.message || "خطا در لغو پیشنهاد");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    }
  };

  const handleRelease = async () => {
    setReleasing(true);
    try {
      const res = await fetch("/api/specialists/me/escrow-release", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ requestId: id }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message || "درخواست تسویه ثبت شد");
        setReleaseTarget(false);
        load();
      } else {
        showToast("error", data.message || "خطا در ثبت درخواست");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setReleasing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050507] flex items-center justify-center text-zinc-400 font-mono text-xs">
        در حال بارگذاری جزئیات پروژه...
      </div>
    );
  }

  if (!opportunity) {
    return (
      <div className="min-h-screen bg-[#050507] flex items-center justify-center flex-col gap-4 text-white">
        <span className="text-4xl">❌</span>
        <p className="text-zinc-400">فرصت شغلی یافت نشد</p>
        <Link href="/specialist/dashboard">
          <Button variant="outline" className="border-zinc-800">بازگشت به داشبورد</Button>
        </Link>
      </div>
    );
  }

  const isMarketplace = ["waiting_for_offers", "offers_received"].includes(opportunity.status);
  const isAccepted = myOffer?.status === "accepted";
  const isExpired = myOffer?.status === "expired";
  const isPending = myOffer?.status === "pending";

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/opportunities" className="flex items-center gap-2 text-xs font-mono text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به فرصت‌ها</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <span>جزئیات درخواست کارفرما</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 w-full">
        {/* Details Column */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6">
            <div className="flex items-center gap-2 flex-wrap mb-3 font-mono text-xs">
              <Badge variant="info">{opportunity.categoryName}</Badge>
              {opportunity.isUrgent && <Badge variant="danger">فوری</Badge>}
              <Badge variant="default">
                {opportunity.offerCount.toLocaleString("fa-IR")} پیشنهاد
              </Badge>
              {isAccepted && (
                <Badge variant="success">
                  <CheckCircle size={12} className="ml-1" />
                  پیشنهاد شما پذیرفته شد
                </Badge>
              )}
            </div>

            <h1 className="text-xl font-bold text-white mb-3">{opportunity.title}</h1>
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{opportunity.description}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-6 pt-6 border-t border-zinc-800/80 font-mono text-xs">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center">
                  <MapPin size={16} />
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">موقعیت مکانی</div>
                  <div className="font-bold text-white">
                    {opportunity.provinceName || "سراسر کشور"} {opportunity.cityName && `، ${opportunity.cityName}`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                  <DollarSign size={16} />
                </div>
                <div>
                  <div className="text-[10px] text-zinc-500">بودجه پیشنهادی</div>
                  <div className="font-bold text-emerald-400">
                    {formatToman(opportunity.budgetMin ?? 0)} — {formatToman(opportunity.budgetMax ?? 0)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Accepted Banner */}
          {isAccepted && (
            <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-3xl p-5">
              <div className="flex items-start gap-3">
                <ShieldCheck size={20} className="text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-white text-sm mb-1">پیشنهاد شما پذیرفته شده است 🎉</h4>
                  <p className="text-xs text-zinc-400 leading-relaxed font-mono">
                    مبلغ توافق: {formatToman(myOffer.price)} | مدت: {myOffer.estimatedDays} روز.
                  </p>
                  <div className="flex items-center gap-2 mt-3">
                    <Link href="/chat">
                      <Button size="sm" className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl">
                        <MessageSquare size={13} className="ml-1" />
                        گفتگو و هماهنگی
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Offer Form / Status Column */}
        <div className="lg:sticky lg:top-24 h-fit">
          {!myOffer && isMarketplace ? (
            <form onSubmit={handleSubmit} className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4">
              <h3 className="font-bold text-base text-white mb-2">ثبت پیشنهاد اختصاصی</h3>

              <Input
                label="قیمت پیشنهادی (تومان)"
                type="number"
                placeholder="۳۰۰,۰۰۰"
                value={offer.price}
                onChange={(e) => setOffer({ ...offer, price: e.target.value })}
                dir="ltr"
                required
                className="bg-zinc-950"
              />

              <Input
                label="زمان تخمینی انجام (روز)"
                type="number"
                placeholder="۱"
                value={offer.estimatedDays}
                onChange={(e) => setOffer({ ...offer, estimatedDays: e.target.value })}
                dir="ltr"
                required
                className="bg-zinc-950"
              />

              <div>
                <label className="block text-xs font-mono text-zinc-400 mb-1.5">
                  شرح و توضیحات پیشنهاد <span className="text-red-400">*</span>
                </label>
                <textarea
                  value={offer.description}
                  onChange={(e) => setOffer({ ...offer, description: e.target.value })}
                  rows={4}
                  placeholder="توضیح دهید کار چگونه انجام می‌شود و چه ضمانتی ارائه می‌دهید..."
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-xs text-white outline-none focus:border-blue-500 resize-none"
                  required
                />
              </div>

              <Button type="submit" className="w-full cta-shine bg-blue-600 hover:bg-blue-500 font-bold rounded-2xl py-3.5 shadow-lg shadow-blue-600/25 text-xs" size="lg" loading={submitting}>
                <Send size={15} className="ml-2" />
                ارسال پیشنهاد به کارفرما
              </Button>
            </form>
          ) : myOffer && isPending ? (
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4 font-mono text-xs">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
                <h3 className="font-bold text-sm text-white">پیشنهاد فعال شما</h3>
                <Badge variant="warning" size="sm">در انتظار بررسی</Badge>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-zinc-400">مبلغ پیشنهادی:</span>
                  <span className="font-bold text-emerald-400">{formatToman(myOffer.price)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">مدت اجرا:</span>
                  <span className="text-white">{myOffer.estimatedDays} روز</span>
                </div>
              </div>

              <Button variant="danger" size="sm" className="w-full rounded-xl" onClick={() => setCancelTarget(true)}>
                لغو و پس گرفتن پیشنهاد
              </Button>
            </div>
          ) : (
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 text-center space-y-3 text-xs font-mono text-zinc-400">
              <AlertCircle size={28} className="mx-auto text-zinc-500" />
              <p>این درخواست دیگر امکان دریافت پیشنهاد ندارد.</p>
              <Link href="/specialist/opportunities" className="block">
                <Button variant="outline" size="sm" className="w-full rounded-xl border-zinc-800">بازگشت به فرصت‌ها</Button>
              </Link>
            </div>
          )}
        </div>
      </main>

      <ConfirmDialog
        open={cancelTarget}
        onClose={() => setCancelTarget(false)}
        onConfirm={handleCancelOffer}
        title="لغو پیشنهاد"
        description="پیشنهاد شما از بررسی مشتری خارج می‌شود. آیا مطمئن هستید؟"
        confirmText="بله، لغو شود"
        variant="danger"
      />
    </div>
  );
}
