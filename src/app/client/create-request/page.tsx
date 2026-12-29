"use client";

import { useState, useRef, useEffect, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Save, Paperclip, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { Checkbox } from "@/components/ui/Checkbox";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { PageHeader } from "@/components/ui/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { AppPage } from "@/components/layout/AppPage";
import { showToast } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
// The picker reads the ACTIVE public catalog from the DB (/api/catalog/active) —
// the runtime selection path is DB-authoritative, never the seed file.
interface CatalogSpecialty { id: string; slug: string; name: string; }
interface CatalogSubcategory { id: string; slug: string; name: string; specialties: CatalogSpecialty[]; }
interface CatalogCategory { id: string; slug: string; name: string; icon: string | null; subcategories: CatalogSubcategory[]; }
import { canUploadDirect, uploadDirect } from "@/core/utils/direct-upload";
import { processImage, uploadImageDetailed, type ProcessedImage } from "@/core/utils/image";
import { friendlyUploadFailure } from "@/core/utils/upload-error";
import { validateUploadFile } from "@/services/storage/file-limits";
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";

function CreateRequestForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [attachments, setAttachments] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; description?: string; service?: string }>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadAttachment = async (file: File) => {
    const validationError = validateUploadFile(file);
    if (validationError) {
      showToast("error", validationError);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setUploading(true);
    try {
      let url: string | null = null;
      let failureMessage: string | null = null;
      if (file.type.startsWith("image/")) {
        let processed: ProcessedImage;
        try {
          processed = await processImage(file, { maxDimension: 1280, quality: 0.82 });
        } catch (cause) {
          showToast("error", cause instanceof Error && cause.message ? cause.message : "فایل تصویر معتبر نیست");
          return;
        }
        const uploaded = await uploadImageDetailed(processed.blob, "requests", authHeaders);
        url = uploaded.url;
        failureMessage = uploaded.message;
      } else if (canUploadDirect(file, "requests")) {
        url = await uploadDirect(file, "requests", authHeaders);
        if (!url) failureMessage = "بارگذاری مستقیم فایل انجام نشد؛ دوباره تلاش کنید";
      } else {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("folder", "requests");
        const res = await fetch("/api/files/upload", {
          method: "POST",
          headers: authHeaders(),
          body: formData,
        });
        // Gateway HTML pages (405/502/503) are not the JSON API envelope.
        const data = await res.json().catch(() => null) as {
          success?: boolean; message?: string; error?: string; data?: { url?: string };
        } | null;
        if (res.ok && data?.success && typeof data.data?.url === "string") {
          url = data.data.url;
        } else {
          failureMessage = friendlyUploadFailure(res.status, data?.message, data?.error);
        }
      }
      if (url) {
        setAttachments((prev) => (prev.includes(url) ? prev : [...prev, url]));
        showToast("success", "فایل با موفقیت پیوست شد");
      } else {
        showToast("error", failureMessage || "بارگذاری فایل انجام نشد؛ دوباره تلاش کنید");
      }
    } catch {
      showToast("error", "اتصال به سرور برقرار نشد؛ اتصال اینترنت را بررسی و دوباره تلاش کنید");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Deep links (e.g. the public service cards on /services/<category>) carry
  // the exact service as a name-encoded `service` param. It is resolved against
  // the DB catalog once it loads (see effect below) so the exact specialty is
  // carried into the request — never just the title.
  const rawServiceParam = searchParams.get("service");
  const rawQParam = searchParams.get("q");
  const deepLinkedService = (rawServiceParam || rawQParam || "").trim();
  const [catalog, setCatalog] = useState<CatalogCategory[] | null>(null);

  const [form, setForm] = useState({
    title: searchParams.get("title") || rawQParam || rawServiceParam || "",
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
    visibility: "public" as "public" | "invite_only" | "mixed",
  });

  // DB-authoritative catalog (active rows only, three-level rule enforced
  // server-side). Until it loads, pickers render with no options.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/catalog/active")
      .then((r) => r.json())
      .then((d) => {
        if (cancelled || !d?.success) return;
        const tree = (d.data.categories ?? []) as CatalogCategory[];
        setCatalog(tree);
        // Resolve the deep-linked service against the LIVE catalog (name or slug).
        if (deepLinkedService) {
          for (const cat of tree) {
            for (const sub of cat.subcategories) {
              const hit = sub.specialties.find(
                (sp) => sp.name === deepLinkedService || sp.slug === deepLinkedService
              );
              if (hit) {
                setForm((prev) => ({
                  ...prev,
                  categoryId: prev.categoryId || cat.id,
                  subcategoryId: prev.subcategoryId || sub.id,
                  specialtyId: prev.specialtyId || hit.slug,
                }));
                return;
              }
            }
          }
        }
      })
      .catch(() => !cancelled && setCatalog([]));
    return () => {
      cancelled = true;
    };
  }, [deepLinkedService]);

  // ONE searchable service menu (like the specialist «نحوه ارائه خدمت»
  // selector): every active service from the DB catalog in a single list.
  // The option id is the service slug; selecting it binds the real service
  // (the server resolves slug → services.id and validates ancestors), and
  // the category/subcategory ids are derived from the catalog path so the
  // existing POST contract is unchanged.
  const serviceOptions = useMemo(
    () =>
      (catalog ?? []).flatMap((cat) =>
        cat.subcategories.flatMap((sub) =>
          sub.specialties.map((sp) => ({
            id: sp.slug,
            label: sp.name,
            sublabel: `${cat.name} › ${sub.name}`,
          }))
        )
      ),
    [catalog]
  );

  const servicePathBySlug = useMemo(() => {
    const map = new Map<string, { categoryId: string; subcategoryId: string }>();
    for (const cat of catalog ?? []) {
      for (const sub of cat.subcategories) {
        for (const sp of sub.specialties) {
          if (!map.has(sp.slug)) map.set(sp.slug, { categoryId: cat.id, subcategoryId: sub.id });
        }
      }
    }
    return map;
  }, [catalog]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: typeof errors = {};
    if (!form.specialtyId) nextErrors.service = "خدمت مورد نیاز را انتخاب کنید";
    if (!form.title.trim()) nextErrors.title = "عنوان درخواست الزامی است";
    if (!form.description.trim()) nextErrors.description = "توضیحات درخواست الزامی است";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      showToast("error", nextErrors.service || nextErrors.title || nextErrors.description || "فرم را کامل کنید");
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
          visibility: form.visibility,
          attachments,
        }),
      });
      const data = await res.json();
      if (res.ok) {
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

  const steps = [
    { n: "۱", title: "دسته‌بندی و حوزه خدمت" },
    { n: "۲", title: "شرح درخواست و جزئیات کار" },
    { n: "۳", title: "بازه بودجه پیشنهادی" },
    { n: "۴", title: "استان و شهر محل اجرا" },
  ];

  return (
    <AppPage maxWidth="3xl">
      <form onSubmit={handleSubmit} className="space-y-6">
        <PageHeader
          backHref="/client/dashboard"
          backLabel="بازگشت به میز کار"
          title="ثبت سفارش پروژه"
          description="نیاز خود را شفاف بنویسید تا متخصصان واجد شرایط پیشنهاد دقیق بدهند."
        />

        <Alert tone="info" title="پرداخت و قرارداد شفاف">
          هزینه خدمت مستقیماً به متخصص پرداخت می‌شود و مبلغی از این بابت وارد کاریکسو نمی‌گردد. مبلغ توافق‌شده و کارمزد شفاف در قرارداد ثبت و قابل پیگیری است.
        </Alert>

        <div className="hidden gap-2 sm:grid sm:grid-cols-4">
          {steps.map((step) => (
            <div key={step.n} className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted px-3 py-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent/15 text-[11px] font-bold text-accent">
                {step.n}
              </span>
              <span className="truncate text-[11px] text-text-secondary">{step.title}</span>
            </div>
          ))}
        </div>

        <section className="surface-card space-y-4 p-5 sm:p-6">
          <h2 className="text-sm font-bold text-text-secondary">۱. خدمت مورد نیاز</h2>
          <SearchPicker
            options={serviceOptions}
            value={form.specialtyId || null}
            onChange={(opt) => {
              const path = opt ? servicePathBySlug.get(opt.id) : undefined;
              setForm({
                ...form,
                categoryId: path?.categoryId || "",
                subcategoryId: path?.subcategoryId || "",
                specialtyId: opt?.id || "",
              });
              setErrors((prev) => ({ ...prev, service: undefined }));
            }}
            placeholder={catalog === null ? "در حال بارگذاری فهرست رسمی خدمات..." : "جستجو و انتخاب خدمت..."}
            searchPlaceholder="نام خدمت، دسته یا زیرشاخه را جستجو کنید..."
            emptyMessage="خدمتی یافت نشد؛ عبارت دیگری را امتحان کنید"
            label="خدمت مورد نیاز"
            error={errors.service}
            required
          />
          <p className="text-[11px] leading-relaxed text-text-faint">
            همه خدمات فعال کاریکسو در یک فهرست قابل جستجو هستند؛ کافی است نام خدمت را بنویسید و انتخاب کنید.
          </p>
        </section>

        <section className="surface-card space-y-4 p-5 sm:p-6">
          <h2 className="text-sm font-bold text-text-secondary">۲. شرح درخواست و جزئیات کار</h2>
          <Input
            label="عنوان درخواست"
            placeholder="مثلا: سرویس و تعمیر پکیج دیواری ایران رادیاتور"
            value={form.title}
            onChange={(e) => {
              setForm({ ...form, title: e.target.value });
              setErrors((prev) => ({ ...prev, title: undefined }));
            }}
            required
            error={errors.title}
          />
          <Textarea
            label="توضیحات تکمیلی"
            value={form.description}
            onChange={(e) => {
              setForm({ ...form, description: e.target.value });
              setErrors((prev) => ({ ...prev, description: undefined }));
            }}
            rows={4}
            placeholder="توضیح دهید به چه خدمتی نیاز دارید، چه مواردی باید انجام شود و چه زمان‌بندی مدنظرتان است..."
            required
            error={errors.description}
          />
        </section>

        <section className="surface-card space-y-4 p-5 sm:p-6">
          <h2 className="text-sm font-bold text-text-secondary">۳. بازه بودجه پیشنهادی (تومان - اختیاری)</h2>
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="حداقل بودجه"
              placeholder="۵۰۰,۰۰۰"
              value={form.budgetMin}
              onChange={(e) => setForm({ ...form, budgetMin: e.target.value })}
              type="number"
              dir="ltr"
            />
            <Input
              label="حداکثر بودجه"
              placeholder="۲,۰۰۰,۰۰۰"
              value={form.budgetMax}
              onChange={(e) => setForm({ ...form, budgetMax: e.target.value })}
              type="number"
              dir="ltr"
            />
          </div>
        </section>

        <section className="surface-card space-y-4 p-5 sm:p-6">
          <h2 className="text-sm font-bold text-text-secondary">۴. استان و شهر محل اجرا</h2>
          <LocationPicker
            provinceSlug={form.provinceId}
            citySlug={form.cityId}
            onChange={({ provinceSlug, citySlug }) =>
              setForm({ ...form, provinceId: provinceSlug, cityId: citySlug })
            }
          />
        </section>

        <Checkbox
          label="سفارش فوری (زیر ۲۴ ساعت)"
          description="سفارش شما با برچسب فوری در اولویت پیشنهادات متخصصان قرار می‌گیرد"
          checked={form.isUrgent}
          onChange={(e) => setForm({ ...form, isUrgent: e.target.checked })}
        />

        <section className="surface-card space-y-3 p-5 sm:p-6">
          <h2 className="text-sm font-bold text-text-secondary">چه کسانی این درخواست را ببینند؟</h2>
          <label className="block text-xs text-text-secondary" htmlFor="request-visibility">
            دامنه نمایش درخواست
          </label>
          <select
            id="request-visibility"
            value={form.visibility}
            onChange={(e) => setForm({ ...form, visibility: e.target.value as "public" | "invite_only" | "mixed" })}
            className="w-full rounded-xl border border-border bg-transparent px-3 py-2.5 text-sm"
          >
            <option value="public">عمومی در بازار آزاد</option>
            <option value="mixed">عمومی + دعوت مستقیم متخصصان منتخب</option>
            <option value="invite_only">فقط متخصصان دعوت‌شده</option>
          </select>
          <p className="text-xs leading-6 text-text-secondary">
            در حالت «فقط متخصصان دعوت‌شده»، درخواست در بازار آزاد نمایش داده نمی‌شود و فقط متخصصانی که مشخصاً دعوت می‌کنید می‌توانند پیشنهاد ثبت کنند.
          </p>
        </section>

        <section className="surface-card space-y-4 p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-text-secondary">تصاویر و فایل‌های پیوست (اختیاری)</h2>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-accent hover:underline">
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
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {attachments.map((url) => (
                <div key={url} className="group relative overflow-hidden rounded-2xl border border-border bg-surface-muted">
                  {url.toLowerCase().endsWith(".pdf") ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-24 flex-col items-center justify-center gap-1 text-text-muted hover:text-text"
                    >
                      <Paperclip size={20} />
                      <span className="text-[10px]" dir="ltr">
                        فایل سند PDF
                      </span>
                    </a>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img loading="lazy" decoding="async" src={url} alt="پیوست درخواست" className="h-24 w-full object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((a) => a !== url))}
                    aria-label="حذف پیوست"
                    className="absolute top-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/80 text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="flex gap-3 pt-2">
          <Button type="submit" size="lg" loading={loading} className="cta-shine flex-1">
            <Save size={18} />
            ثبت و انتشار رایگان پروژه در بازار
          </Button>
          <Link href="/client/dashboard">
            <Button type="button" variant="outline" size="lg">
              انصراف
            </Button>
          </Link>
        </div>
      </form>
    </AppPage>
  );
}

export default function CreateRequestPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-bg text-text-muted">در حال بارگذاری...</div>}>
      <CreateRequestForm />
    </Suspense>
  );
}
