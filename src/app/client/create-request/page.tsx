"use client";

import { useState, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Save, MapPin, Calendar, Paperclip, Trash2, Sparkles, ShieldCheck, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { CATEGORIES, getSubcategoriesByCategory } from "@/db/taxonomy";
import { processImage, uploadImage } from "@/core/utils/image";
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";

function CreateRequestForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadAttachment = async (file: File) => {
    setUploading(true);
    try {
      let url: string | null = null;
      if (file.type.startsWith("image/")) {
        const processed = await processImage(file, { maxDimension: 1280, quality: 0.82 });
        url = await uploadImage(processed.blob, "requests", authHeaders);
      } else {
        const form = new FormData();
        form.append("file", file);
        form.append("folder", "requests");
        const res = await fetch("/api/files/upload", {
          method: "POST",
          headers: authHeaders(),
          body: form,
        });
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
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const [form, setForm] = useState({
    title: searchParams.get("title") || searchParams.get("q") || searchParams.get("service") || "",
    description: "",
    categoryId: searchParams.get("category") || "",
    subcategoryId: searchParams.get("subcategory") || "",
    specialtyId: "",
    budgetMin: "",
    budgetMax: "",
    provinceId: "",
    cityId: "",
    address: "",
    preferredDate: "",
    isUrgent: false,
  });

  const categoryOptions = CATEGORIES.map((c) => ({
    id: c.slug,
    label: c.name,
    icon: c.icon,
  }));

  const subcategoryOptions = getSubcategoriesByCategory(form.categoryId).map((sub) => ({
    id: sub.slug,
    label: sub.name,
  }));

  const specialtyOptions = (() => {
    const category = CATEGORIES.find((c) => c.slug === form.categoryId);
    if (!category) return [];
    const subs = form.subcategoryId
      ? category.subcategories.filter((s) => s.slug === form.subcategoryId)
      : category.subcategories;
    return subs.flatMap((sub) =>
      sub.specialties.map((sp) => ({ id: sp.slug, label: sp.name, sublabel: sub.name }))
    );
  })();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      showToast("error", "عنوان درخواست الزامی است");
      return;
    }
    if (!form.description.trim()) {
      showToast("error", "توضیحات درخواست الزامی است");
      return;
    }
    setLoading(true);
    playClickTick();
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          categoryId: form.categoryId,
          subcategoryId: form.subcategoryId,
          specialtyId: form.specialtyId,
          budgetMin: form.budgetMin ? Number(form.budgetMin) : undefined,
          budgetMax: form.budgetMax ? Number(form.budgetMax) : undefined,
          provinceId: form.provinceId,
          cityId: form.cityId,
          isUrgent: form.isUrgent,
          attachments,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const created = data.data as { id: string };
        try {
          await fetch("/api/workflows/request-transition", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: JSON.stringify({
              requestId: created.id,
              currentStatus: "created",
              action: "publish",
              actorRole: "client",
            }),
          });
        } catch {
          /* publish failure is non-fatal */
        }
        playEscrowTick();
        showToast("success", "درخواست شما با موفقیت ثبت و در بازار منتشر شد");
        setTimeout(() => router.push("/client/dashboard"), 1000);
      } else {
        showToast("error", data.message || "خطا در ثبت درخواست");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col">
      <ToastContainer />
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Sparkles size={16} className="text-blue-400" />
            <span>ثبت سفارش پروژه در کاریکسو</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Trust Banner */}
          <div className="bg-gradient-to-r from-blue-950/40 via-zinc-900/60 to-blue-950/40 border border-blue-500/20 rounded-3xl p-5 flex items-center gap-4">
            <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">پوشش ۱۰۰٪ گارانتی صندوق امانت شاپرکی</h3>
              <p className="text-xs text-zinc-400 mt-0.5 leading-relaxed">
                وجه پروژه تا رضایت نهایی شما نزد کاریکسو محفوظ می‌ماند و پس از تایید کیفی کار تسویه خواهد شد.
              </p>
            </div>
          </div>

          {/* Category Selection */}
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4">
            <h2 className="font-bold text-sm text-zinc-300">۱. دسته‌بندی و حوزه خدمت</h2>
            <SearchPicker
              options={categoryOptions}
              value={form.categoryId}
              onChange={(opt) =>
                setForm({
                  ...form,
                  categoryId: opt?.id || "",
                  subcategoryId: "",
                  specialtyId: "",
                })
              }
              placeholder="انتخاب دسته‌بندی اصلی (۲۵ دسته)..."
              searchPlaceholder="جستجوی دسته‌بندی..."
              emptyMessage="دسته‌بندی یافت نشد"
              label="نوع خدمات"
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SearchPicker
                options={subcategoryOptions}
                value={form.subcategoryId}
                onChange={(opt) =>
                  setForm({ ...form, subcategoryId: opt?.id || "", specialtyId: "" })
                }
                label="زیرشاخه تخصصی"
                placeholder={form.categoryId ? "انتخاب زیرشاخه" : "ابتدا دسته‌بندی"}
                searchPlaceholder="جستجوی زیرشاخه..."
                emptyMessage="زیرشاخه‌ای یافت نشد"
                disabled={!form.categoryId}
              />
              <SearchPicker
                options={specialtyOptions}
                value={form.specialtyId}
                onChange={(opt) => setForm({ ...form, specialtyId: opt?.id || "" })}
                label="تخصص مورد نظر"
                placeholder={form.categoryId ? "انتخاب تخصص" : "ابتدا دسته‌بندی"}
                searchPlaceholder="جستجوی تخصص..."
                emptyMessage="تخصصی یافت نشد"
                disabled={!form.categoryId}
              />
            </div>
          </div>

          {/* Details */}
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4">
            <h2 className="font-bold text-sm text-zinc-300">۲. شرح درخواست و جزئیات کار</h2>
            <Input
              label="عنوان درخواست"
              placeholder="مثلا: سرویس و تعمیر پکیج دیواری ایران رادیاتور"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
              className="bg-zinc-950/60"
            />
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5" htmlFor="client-create-request-page-f1">
                توضیحات تکمیلی <span className="text-red-400">*</span>
              </label>
              <textarea id="client-create-request-page-f1"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={4}
                placeholder="توضیح دهید به چه خدمتی نیاز دارید، چه مواردی باید انجام شود و چه زمان‌بندی مدنظرتان است..."
                className="w-full bg-zinc-950/60 border border-zinc-800 rounded-2xl px-4 py-3 text-sm text-white 
                  placeholder:text-zinc-500 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20
                  transition-all resize-none"
                required
              aria-label="توضیح دهید به چه خدمتی نیاز دارید، چه مواردی باید انجام شود و چه زمان‌بندی مدنظرتان است" />
            </div>
          </div>

          {/* Budget */}
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4">
            <h2 className="font-bold text-sm text-zinc-300">۳. بازه بودجه پیشنهادی (تومان - اختیاری)</h2>
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="حداقل بودجه"
                placeholder="۵۰۰,۰۰۰"
                value={form.budgetMin}
                onChange={(e) => setForm({ ...form, budgetMin: e.target.value })}
                type="number"
                dir="ltr"
                className="bg-zinc-950/60"
              />
              <Input
                label="حداکثر بودجه"
                placeholder="۲,۰۰۰,۰۰۰"
                value={form.budgetMax}
                onChange={(e) => setForm({ ...form, budgetMax: e.target.value })}
                type="number"
                dir="ltr"
                className="bg-zinc-950/60"
              />
            </div>
          </div>

          {/* Location */}
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4">
            <h2 className="font-bold text-sm text-zinc-300">۴. استان و شهر محل اجرا</h2>
            <LocationPicker
              provinceSlug={form.provinceId}
              citySlug={form.cityId}
              onChange={({ provinceSlug, citySlug }) =>
                setForm({ ...form, provinceId: provinceSlug, cityId: citySlug })
              }
            />
          </div>

          {/* Urgency */}
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                aria-label="سفارش فوری (زیر ۲۴ ساعت)"
                checked={form.isUrgent}
                onChange={(e) => setForm({ ...form, isUrgent: e.target.checked })}
                className="w-5 h-5 rounded-lg border-zinc-700 bg-zinc-950 text-blue-500 focus:ring-blue-500"
              />
              <div>
                <span className="text-sm font-bold text-white">سفارش فوری (زیر ۲۴ ساعت)</span>
                <p className="text-xs text-zinc-400 mt-0.5">سفارش شما با برچسب فوری در اولویت پیشنهادات متخصصان قرار می‌گیرد</p>
              </div>
            </label>
          </div>

          {/* Attachments */}
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-zinc-300">تصاویر و فایل‌های پیوست (اختیاری)</h2>
              <label className="flex items-center gap-1.5 text-xs text-blue-400 cursor-pointer hover:underline font-bold">
                <Paperclip size={14} />
                {uploading ? "در حال بارگذاری..." : "افزودن تصویر / مدرک"}
                <input
                  ref={fileInputRef}
                  type="file"
                  aria-label="بارگذاری تصویر یا فایل سفارش"
                  accept="image/*,.pdf"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadAttachment(file);
                  }}
                />
              </label>
            </div>
            {attachments.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {attachments.map((url) => (
                  <div key={url} className="relative group bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden">
                    {url.toLowerCase().endsWith(".pdf") ? (
                      <a href={url} target="_blank" rel="noreferrer" className="flex flex-col items-center justify-center h-24 gap-1 text-zinc-400 hover:text-white">
                        <Paperclip size={20} />
                        <span className="text-[10px]" dir="ltr">فایل سند PDF</span>
                      </a>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={url} alt="پیوست درخواست" className="w-full h-24 object-cover" />
                    )}
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((a) => a !== url))}
                      aria-label="حذف پیوست"
                      className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-black/80 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Submit */}
          <div className="flex gap-3 pt-2">
            <Button type="submit" size="lg" loading={loading} className="flex-1 cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-2xl py-4 shadow-xl shadow-blue-600/30 text-sm">
              <Save size={18} className="ml-2" />
              ثبت و انتشار رایگان پروژه در بازار
            </Button>
            <Link href="/client/dashboard">
              <Button type="button" variant="outline" size="lg" className="rounded-2xl border-zinc-800 text-zinc-300">
                انصراف
              </Button>
            </Link>
          </div>
        </form>
      </main>
    </div>
  );
}

export default function CreateRequestPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#050507] flex items-center justify-center text-zinc-400">
          در حال بارگذاری...
        </div>
      }
    >
      <CreateRequestForm />
    </Suspense>
  );
}
