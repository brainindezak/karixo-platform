"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Save, MapPin, Calendar, Image as ImageIcon, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { CATEGORIES, getSubcategoriesByCategory } from "@/db/taxonomy";

function CreateRequestForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);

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
        headers: { "Content-Type": "application/json" },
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
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "درخواست شما با موفقیت ثبت شد");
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
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />
      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa] transition-colors">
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
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 space-y-5">
            <h2 className="font-bold text-sm text-[#a1a1aa]">دسته‌بندی خدمات</h2>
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
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 space-y-5">
            <h2 className="font-bold text-sm text-[#a1a1aa]">جزئیات درخواست</h2>
            <Input
              label="عنوان درخواست"
              placeholder="مثلا: تعمیر کولر گازی ال‌جی ۲۴۰۰۰"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
            <div>
              <label className="block text-sm font-medium text-[#a1a1aa] mb-1.5">
                توضیحات <span className="text-[#ef4444]">*</span>
              </label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={4}
                placeholder="توضیح دهید چه خدماتی نیاز دارید، چه مشکلاتی وجود دارد، و چه انتظاراتی دارید..."
                className="w-full bg-[#09090b] border border-[#27272a] rounded-xl px-4 py-3 text-sm text-[#fafafa] 
                  placeholder:text-[#52525b] outline-none focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/20
                  transition-all resize-none"
                required
              />
            </div>
          </div>

          {/* Budget */}
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 space-y-5">
            <h2 className="font-bold text-sm text-[#a1a1aa]">بودجه (اختیاری)</h2>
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
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6 space-y-5">
            <h2 className="font-bold text-sm text-[#a1a1aa]">موقعیت</h2>
            <LocationPicker
              provinceSlug={form.provinceId}
              citySlug={form.cityId}
              onChange={({ provinceSlug, citySlug }) =>
                setForm({ ...form, provinceId: provinceSlug, cityId: citySlug })
              }
            />
          </div>

          {/* Urgency */}
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-6">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isUrgent}
                onChange={(e) => setForm({ ...form, isUrgent: e.target.checked })}
                className="w-5 h-5 rounded-lg border-[#3f3f46] bg-[#09090b] text-[#3b82f6] focus:ring-[#3b82f6]"
              />
              <div>
                <span className="text-sm font-medium">درخواست فوری</span>
                <p className="text-xs text-[#71717a] mt-0.5">درخواست شما با اولویت بالاتر به متخصصین نمایش داده می‌شود</p>
              </div>
            </label>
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
      <div className="min-h-screen bg-[#09090b] flex items-center justify-center">
        <div className="text-[#a1a1aa]">در حال بارگذاری...</div>
      </div>
    }>
      <CreateRequestForm />
    </Suspense>
  );
}
