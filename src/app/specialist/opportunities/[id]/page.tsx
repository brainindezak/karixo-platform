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
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDate, formatToman } from "@/core/utils/jalali";
import { processImage, uploadImage } from "@/core/utils/image";

// ─── KARIXO OPPORTUNITY DETAIL (SPECIALIST) ────────────────────────────────
// One page for the whole proposal lifecycle:
//   marketplace  → offer form (price / days / description / attachments)
//   my offer     → pending state + edit + cancel
//   accepted     → project state + chat + settlement request
//   expired      → explanation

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
            // When arriving with ?edit=1, pre-fill the form with the offer.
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
        showToast("success", "پیشنهاد شما ثبت شد. منتظر پاسخ مشتری باشید.");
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

  const isMarketplace = ["waiting_for_offers", "offers_received"].includes(opportunity.status);
  const isAccepted = myOffer?.status === "accepted";
  const isExpired = myOffer?.status === "expired";
  const isPending = myOffer?.status === "pending";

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
              <Badge variant="default">
                {opportunity.offerCount.toLocaleString("fa-IR")} پیشنهاد
              </Badge>
              {isAccepted && (
                <Badge variant="success">
                  <CheckCircle size={12} className="ml-1" />
                  پیشنهاد شما پذیرفته شد
                </Badge>
              )}
              {isPending && (
                <Badge variant="warning">
                  <Clock size={12} className="ml-1" />
                  در انتظار بررسی مشتری
                </Badge>
              )}
              {isExpired && (
                <Badge variant="danger">
                  <XCircle size={12} className="ml-1" />
                  پیشنهاد منقضی شده
                </Badge>
              )}
            </div>
            <h1 className="text-xl font-bold mb-3">{opportunity.title}</h1>
            <p className="text-sm text-text-secondary leading-relaxed">{opportunity.description}</p>

            {opportunity.attachments && opportunity.attachments.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {opportunity.attachments.map((url) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-accent hover:underline"
                  >
                    <Paperclip size={12} className="inline ml-1" />
                    پیوست درخواست
                  </a>
                ))}
              </div>
            )}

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
                    {formatToman(opportunity.budgetMin ?? 0)} - {formatToman(opportunity.budgetMax ?? 0)}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-bg flex items-center justify-center text-warning">
                  <Calendar size={18} />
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
                  <div className="text-sm font-medium text-text-muted">
                    {isAccepted ? "پس از پرداخت مشتری آزاد می‌شود" : "پس از پذیرش پیشنهاد"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* My offer status panel */}
          {isAccepted && (
            <div className="bg-success/10 border border-success/20 rounded-3xl p-5">
              <div className="flex items-start gap-3">
                <ShieldCheck size={20} className="text-success shrink-0 mt-0.5" />
                <div className="text-sm text-text-secondary">
                  <p className="font-medium text-text mb-1">پیشنهاد شما پذیرفته شده است 🎉</p>
                  <p className="text-xs">
                    مبلغ {formatToman(myOffer.price)} با زمان‌بندی {myOffer.estimatedDays?.toLocaleString("fa-IR")} روز.
                    گفتگو با مشتری در بخش پیام‌ها فعال است.
                  </p>
                  <div className="flex items-center gap-2 mt-3 flex-wrap">
                    <Link href="/chat">
                      <Button size="sm">
                        <MessageSquare size={14} />
                        گفتگو با مشتری
                      </Button>
                    </Link>
                    <Link href="/specialist/projects">
                      <Button variant="outline" size="sm">پروژه‌های من</Button>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}

          {isExpired && (
            <div className="bg-danger/10 border border-danger/20 rounded-3xl p-5">
              <div className="flex items-start gap-3">
                <XCircle size={20} className="text-danger shrink-0 mt-0.5" />
                <div className="text-sm text-text-secondary">
                  <p className="font-medium text-text mb-1">این پیشنهاد منقضی شده است</p>
                  <p className="text-xs">
                    درخواست از بازار خارج شده (متخصص دیگری انتخاب شده یا لغو شده است).
                    برای فرصت‌های جدید به بازار مراجعه کنید.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Guide */}
          {isMarketplace && !myOffer && (
            <div className="bg-accent/10 border border-accent/20 rounded-3xl p-5">
              <div className="flex items-start gap-3">
                <AlertCircle size={20} className="text-accent shrink-0 mt-0.5" />
                <div className="text-sm text-text-secondary">
                  <p className="font-medium text-text mb-1">راهنمای ثبت پیشنهاد موفق</p>
                  <ul className="space-y-1 text-xs">
                    <li>✓ قیمت رقابتی و متناسب با بودجه مشتری پیشنهاد دهید</li>
                    <li>✓ توضیحات شامل: کیفیت خدمات، گارانتی، و ابزار مورد استفاده</li>
                    <li>✓ زمان‌بندی واقع‌بینانه ارائه دهید</li>
                    <li>✓ پس از پذیرش، گفتگو با مشتری فعال می‌شود</li>
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Offer form / my offer */}
        <div className="lg:sticky lg:top-24 h-fit">
          {!myOffer && isMarketplace ? (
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

              {/* Attachments */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium text-text-secondary">پیوست‌ها</label>
                  <label className="text-xs text-accent cursor-pointer hover:underline flex items-center gap-1">
                    <Paperclip size={12} />
                    افزودن فایل
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      disabled={uploading}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void uploadAttachment(file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </div>
                {uploading && <p className="text-xs text-text-muted mb-1">در حال بارگذاری...</p>}
                {attachments.length > 0 && (
                  <div className="space-y-1.5">
                    {attachments.map((url) => (
                      <div key={url} className="flex items-center justify-between gap-2 bg-bg border border-border rounded-xl px-3 py-2">
                        <span className="text-xs text-text-secondary truncate" dir="ltr">{url.split("/").pop()}</span>
                        <button
                          type="button"
                          onClick={() => setAttachments((prev) => prev.filter((a) => a !== url))}
                          className="text-danger hover:opacity-70"
                          aria-label="حذف پیوست"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-[10px] text-text-muted mt-1">تصویر یا PDF — حداکثر ۵ مگابایت</p>
              </div>

              <Button type="submit" className="w-full" size="lg" loading={submitting}>
                <Send size={16} />
                ارسال پیشنهاد
              </Button>

              <p className="text-xs text-text-muted text-center">
                با ارسال پیشنهاد، قوانین کاریکسو را می‌پذیرید
              </p>
            </form>
          ) : myOffer && isPending ? (
            <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-lg">پیشنهاد من</h3>
                <Badge variant="warning">
                  <Clock size={12} className="ml-1" />
                  در انتظار بررسی
                </Badge>
              </div>

              {editMode ? (
                <form onSubmit={handleUpdate} className="space-y-4">
                  <Input
                    label="قیمت (تومان)"
                    type="number"
                    value={offer.price}
                    onChange={(e) => setOffer({ ...offer, price: e.target.value })}
                    dir="ltr"
                    required
                  />
                  <Input
                    label="زمان انجام (روز)"
                    type="number"
                    value={offer.estimatedDays}
                    onChange={(e) => setOffer({ ...offer, estimatedDays: e.target.value })}
                    dir="ltr"
                    required
                  />
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1.5">توضیحات</label>
                    <textarea
                      value={offer.description}
                      onChange={(e) => setOffer({ ...offer, description: e.target.value })}
                      rows={4}
                      className="w-full bg-bg border border-border rounded-xl px-4 py-3 text-sm outline-none focus:border-accent resize-none"
                      required
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" loading={submitting} className="flex-1">
                      <Pencil size={14} />
                      ذخیره تغییرات
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setEditMode(false)}>
                      انصراف
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-text-muted">مبلغ پیشنهادی</span>
                      <span className="font-bold text-success">{formatToman(myOffer.price)}</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-text-muted">زمان انجام</span>
                      <span>{myOffer.estimatedDays?.toLocaleString("fa-IR")} روز</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-text-muted">تاریخ ارسال</span>
                      <span>{formatJalaliDate(myOffer.createdAt)}</span>
                    </div>
                    {myOffer.attachments && myOffer.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {myOffer.attachments.map((url) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-accent hover:underline"
                          >
                            <Paperclip size={12} className="inline ml-1" />
                            پیوست
                          </a>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-text-secondary leading-relaxed bg-bg rounded-xl p-3">
                      {myOffer.description}
                    </p>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button variant="outline" className="flex-1" onClick={() => {
                      setEditMode(true);
                      setOffer({
                        price: String(myOffer.price),
                        estimatedDays: String(myOffer.estimatedDays ?? ""),
                        description: myOffer.description ?? "",
                      });
                      setAttachments(myOffer.attachments || []);
                    }}>
                      <Pencil size={14} />
                      ویرایش
                    </Button>
                    <Button variant="danger" className="flex-1" onClick={() => setCancelTarget(true)}>
                      <XCircle size={14} />
                      لغو پیشنهاد
                    </Button>
                  </div>
                </>
              )}
            </div>
          ) : myOffer && isAccepted && ["service_completed", "customer_confirmed"].includes(opportunity.status) ? (
            <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
              <h3 className="font-bold text-lg">تسویه پروژه</h3>
              <p className="text-xs text-text-secondary leading-relaxed">
                مشتری پایان کار را تایید کرده. با ثبت درخواست تسویه، مبلغ
                <span className="font-bold text-success"> {formatToman(myOffer.price)} </span>
                از صندوق امانت به کیف پول شما منتقل می‌شود.
              </p>
              <Button className="w-full" onClick={() => setReleaseTarget(true)}>
                <Send size={14} />
                درخواست آزادسازی وجه
              </Button>
              <Link href="/specialist/earnings" className="block">
                <Button variant="outline" className="w-full">درآمد و تسویه</Button>
              </Link>
            </div>
          ) : myOffer && isAccepted ? (
            <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
              <h3 className="font-bold text-lg">پیشنهاد من</h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-text-muted">مبلغ</span>
                  <span className="font-bold text-success">{formatToman(myOffer.price)}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-text-muted">زمان انجام</span>
                  <span>{myOffer.estimatedDays?.toLocaleString("fa-IR")} روز</span>
                </div>
              </div>
              <Link href="/chat" className="block">
                <Button className="w-full">
                  <MessageSquare size={14} />
                  گفتگو با مشتری
                </Button>
              </Link>
            </div>
          ) : (
            <div className="bg-surface border border-border rounded-3xl p-6 text-center space-y-3">
              <AlertCircle size={28} className="mx-auto text-text-muted" />
              <p className="text-sm text-text-secondary">
                {isExpired
                  ? "پیشنهاد شما منقضی شده و امکان ویرایش ندارد."
                  : "این درخواست دیگر امکان دریافت پیشنهاد ندارد."}
              </p>
              <Link href="/specialist/opportunities" className="block">
                <Button variant="outline" className="w-full">بازگشت به فرصت‌ها</Button>
              </Link>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={cancelTarget}
        onClose={() => setCancelTarget(false)}
        onConfirm={handleCancelOffer}
        title="لغو پیشنهاد"
        description="پیشنهاد شما از بررسی مشتری خارج می‌شود. در صورت نیاز می‌توانید دوباره پیشنهاد جدید ثبت کنید."
        confirmText="لغو پیشنهاد"
        variant="danger"
      />
      <ConfirmDialog
        open={releaseTarget}
        onClose={() => setReleaseTarget(false)}
        onConfirm={handleRelease}
        loading={releasing}
        title="درخواست آزادسازی وجه"
        description="پس از تایید تیم مالی، مبلغ پروژه از صندوق امانت به کیف پول شما منتقل می‌شود."
        confirmText="ثبت درخواست"
        variant="success"
      />
    </div>
  );
}
