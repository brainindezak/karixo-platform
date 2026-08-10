"use client";

import { useState, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Save, MapPin, Calendar, Paperclip, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { CATEGORIES, getSubcategoriesByCategory } from "@/db/taxonomy";
import { processImage, uploadImage } from "@/core/utils/image";

function CreateRequestForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  // M14.1: attachments (images via the shared WebP pipeline, PDF raw).
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadAttachment = async (file: File) => {
    setUploading(true);
    try {
      let url: string | null = null;
      if (file.type.startsWith("image/")) {
        // Shared pipeline: validate → compress → WebP → upload → URL.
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
    title: searchParams.get("q") || "",
    description: "",
    categoryId: "",
    subcategoryId: "",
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

  // Subcategory + specialty options cascade from the chosen category.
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
        // Requests are created in the `created` state. Publish immediately so
        // the request becomes visible to specialists (the intended journey:
        // create → publish → receive offers). Uses the existing workflow
        // engine; failure to publish is non-fatal for the creation itself.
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
          /* publish failure is surfaced through the dashboard state */
        }
        showToast("success", "درخواست شما با موفقیت ثبت و منتشر شد");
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
    <div className="min-h-screen bg-bg">
      <ToastContainer />
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text transition-colors">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold">ثبت درخواست جدید</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Category */}
          <div className="bg-surface border border-border rounded-3xl p-6 space-y-5">
            <h2 className="font-bold text-sm text-text-secondary">دسته‌بندی خدمات</h2>
            <SearchPicker
              options={categoryOptions}
              value={form.categoryId}
              onChange={(opt) =>
                setForm({
                  ...form,
                  categoryId: opt?.id || "",
                  // Changing the category invalidates its children.
                  subcategoryId: "",
                  specialtyId: "",
                })
              }
              placeholder="انتخاب دسته‌بندی..."
              searchPlaceholder="جستجوی دسته‌بندی..."
              emptyMessage="دسته‌بندی یافت نشد"
              label="نوع خدمات"
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <SearchPicker
                options={subcategoryOptions}
                value={form.subcategoryId}
                onChange={(opt) =>
                  setForm({ ...form, subcategoryId: opt?.id || "", specialtyId: "" })
                }
                label="زیرشاخه"
                placeholder={form.categoryId ? "انتخاب زیرشاخه" : "ابتدا دسته‌بندی"}
                searchPlaceholder="جستجوی زیرشاخه..."
                emptyMessage="زیرشاخه‌ای یافت نشد"
                disabled={!form.categoryId}
              />
              <SearchPicker
                options={specialtyOptions}
                value={form.specialtyId}
                onChange={(opt) => setForm({ ...form, specialtyId: opt?.id || "" })}
                label="تخصص مورد نیاز"
                placeholder={form.categoryId ? "انتخاب تخصص" : "ابتدا دسته‌بندی"}
                searchPlaceholder="جستجوی تخصص..."
                emptyMessage="تخصصی یافت نشد"
                disabled={!form.categoryId}
              />
            </div>
          </div>

          {/* Details */}
          <div className="bg-surface border border-border rounded-3xl p-6 space-y-5">
            <h2 className="font-bold text-sm text-text-secondary">جزئیات درخواست</h2>
            <Input
              label="عنوان درخواست"
              placeholder="مثلا: تعمیر کولر گازی ال‌جی ۲۴۰۰۰"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-1.5">
                توضیحات <span className="text-danger">*</span>
              </label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={4}
                placeholder="توضیح دهید چه خدماتی نیاز دارید، چه مشکلاتی وجود دارد، و چه انتظاراتی دارید..."
                className="w-full bg-bg border border-border rounded-xl px-4 py-3 text-sm text-text 
                  placeholder:text-text-faint outline-none focus:border-accent focus:ring-2 focus:ring-accent/20
                  transition-all resize-none"
                required
              />
            </div>
          </div>

          {/* Budget */}
          <div className="bg-surface border border-border rounded-3xl p-6 space-y-5">
            <h2 className="font-bold text-sm text-text-secondary">بودجه (اختیاری)</h2>
            <div className="grid grid-cols-2 gap-4">
              <Input
                label="حداقل (تومان)"
                placeholder="۲۰۰,۰۰۰"
                value={form.budgetMin}
                onChange={(e) => setForm({ ...form, budgetMin: e.target.value })}
                type="number"
                dir="ltr"
              />
              <Input
                label="حداکثر (تومان)"
                placeholder="۵۰۰,۰۰۰"
                value={form.budgetMax}
                onChange={(e) => setForm({ ...form, budgetMax: e.target.value })}
                type="number"
                dir="ltr"
              />
            </div>
          </div>

          {/* Location */}
          <div className="bg-surface border border-border rounded-3xl p-6 space-y-5">
            <h2 className="font-bold text-sm text-text-secondary">موقعیت</h2>
            <LocationPicker
              provinceSlug={form.provinceId}
              citySlug={form.cityId}
              onChange={({ provinceSlug, citySlug }) =>
                setForm({ ...form, provinceId: provinceSlug, cityId: citySlug })
              }
            />
          </div>

          {/* Urgency */}
          <div className="bg-surface border border-border rounded-3xl p-6">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isUrgent}
                onChange={(e) => setForm({ ...form, isUrgent: e.target.checked })}
                className="w-5 h-5 rounded-lg border-border-light bg-bg text-accent focus:ring-accent"
              />
              <div>
                <span className="text-sm font-medium">درخواست فوری</span>
                <p className="text-xs text-text-muted mt-0.5">درخواست شما با اولویت بالاتر به متخصصین نمایش داده می‌شود</p>
              </div>
            </label>
          </div>

          {/* Attachments (M14.1) */}
          <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm text-text-secondary">تصاویر و پیوست‌ها (اختیاری)</h2>
              <label className="flex items-center gap-1.5 text-xs text-accent cursor-pointer hover:underline">
                <Paperclip size={12} />
                {uploading ? "در حال بارگذاری..." : "افزودن فایل"}
                <input
                  ref={fileInputRef}
                  type="file"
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
                  <div key={url} className="relative group bg-bg border border-border rounded-2xl overflow-hidden">
                    {url.toLowerCase().endsWith(".pdf") ? (
                      <a href={url} target="_blank" rel="noreferrer" className="flex flex-col items-center justify-center h-24 gap-1 text-text-secondary hover:text-accent">
                        <Paperclip size={20} />
                        <span className="text-[10px]" dir="ltr">PDF</span>
                      </a>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={url} alt="پیوست درخواست" className="w-full h-24 object-cover" />
                    )}
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((a) => a !== url))}
                      aria-label="حذف پیوست"
                      className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[10px] text-text-muted">
              تصویر یا PDF — حداکثر ۵ مگابایت؛ تصاویر به WebP فشرده می‌شوند
            </p>
          </div>

          {/* Submit */}
          <div className="flex gap-3">
            <Button type="submit" size="lg" loading={loading} className="flex-1">
              <Save size={18} />
              ثبت درخواست
            </Button>
            <Link href="/client/dashboard">
              <Button type="button" variant="secondary" size="lg">
                انصراف
              </Button>
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function CreateRequestPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="text-text-secondary">در حال بارگذاری...</div>
      </div>
    }>
      <CreateRequestForm />
    </Suspense>
  );
}
