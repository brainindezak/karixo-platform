"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search, Target } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { ErrorState } from "@/components/ui/ErrorState";
import { AppPage } from "@/components/layout/AppPage";
import { RequestCard } from "@/components/marketplace/RequestCard";
import { authHeaders } from "@/components/auth/session";
import { useCatalog } from "@/components/catalog/useCatalog";
import { PROVINCES, getCitiesByProvince } from "@/db/geography";
import { playClickTick } from "@/core/sound/soundEngine";

interface Opportunity {
  id: string;
  title: string;
  description: string;
  categoryName: string;
  categoryId: string;
  budgetMin: number;
  budgetMax: number;
  offerCount: number;
  isUrgent: boolean;
  provinceName?: string;
  cityName?: string;
  createdAt: string;
}

const STATUS_OPTIONS = [
  { id: "", label: "همه وضعیت‌ها" },
  { id: "new", label: "جدید (۲۴ ساعت اخیر)" },
  { id: "waiting_for_offers", label: "در انتظار پیشنهاد" },
  { id: "no_offers", label: "بدون متخصص (بدون پیشنهاد)" },
];

const TYPE_OPTIONS = [
  { id: "", label: "همه انواع" },
  { id: "urgent", label: "فوری" },
  { id: "normal", label: "عادی" },
];

export default function OpportunitiesListPage() {
  const searchParams = useSearchParams();
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Server-side match mode (slice): configured = filtered by this
  // specialist's real service-provision settings; legacy = skills fallback
  // (settings not configured yet); unavailable = account paused; all = unfiltered.
  const [matchMode, setMatchMode] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [subcategoryFilter, setSubcategoryFilter] = useState("");
  const [provinceFilter, setProvinceFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [recommended, setRecommended] = useState(searchParams.get("recommended") === "1");
  const [showFilters, setShowFilters] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const cityOptions = useMemo(
    () =>
      (provinceFilter ? getCitiesByProvince(provinceFilter) : []).map((c) => ({
        id: c.slug,
        label: c.name,
        sublabel: c.countyName !== c.name ? `شهرستان ${c.countyName}` : undefined,
      })),
    [provinceFilter]
  );

  // Live catalog from the DB — admin-created categories/subcategories included.
  const { categories } = useCatalog();

  const subcategoryOptions = useMemo(
    () =>
      (categories.find((c) => c.slug === categoryFilter)?.subcategories ?? []).map((sub) => ({
        id: sub.slug,
        label: sub.name,
      })),
    [categories, categoryFilter]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (search) params.set("search", search);
        if (categoryFilter) params.set("categoryId", categoryFilter);
        if (subcategoryFilter) {
          const sub = categories
            .find((c) => c.slug === categoryFilter)
            ?.subcategories.find((s) => s.slug === subcategoryFilter);
          if (sub) params.set("search", sub.name);
        }
        if (provinceFilter) params.set("provinceId", provinceFilter);
        if (cityFilter) params.set("cityId", cityFilter);
        if (budgetMin) params.set("budgetMin", budgetMin);
        if (budgetMax) params.set("budgetMax", budgetMax);
        if (typeFilter === "urgent") params.set("isUrgent", "1");
        if (typeFilter === "normal") params.set("isUrgent", "0");
        if (statusFilter === "new") params.set("newOnly", "1");
        if (statusFilter === "waiting_for_offers") params.set("status", "waiting_for_offers");
        if (statusFilter === "no_offers") params.set("noOffersOnly", "1");
        if (recommended) params.set("recommended", "1");

        const res = await fetch(`/api/requests?${params.toString()}`, { headers: authHeaders() });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.message || "خطا در دریافت فرصت‌ها");
        }
        if (active && data.success) {
          setOpportunities(data.data.requests || []);
          setMatchMode(data.data.matchMode ?? null);
        }
      } catch (e: unknown) {
        if (active) setError(e instanceof Error ? e.message : "خطا در ارتباط با سرور");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [
    search,
    categoryFilter,
    subcategoryFilter,
    provinceFilter,
    cityFilter,
    budgetMin,
    budgetMax,
    typeFilter,
    statusFilter,
    recommended,
    reloadKey,
    categories,
  ]);

  const resetFilters = () => {
    setSearch("");
    setCategoryFilter("");
    setSubcategoryFilter("");
    setProvinceFilter("");
    setCityFilter("");
    setBudgetMin("");
    setBudgetMax("");
    setTypeFilter("");
    setStatusFilter("");
    setRecommended(false);
  };

  const activeFilterCount = [
    search,
    categoryFilter,
    subcategoryFilter,
    provinceFilter,
    cityFilter,
    budgetMin,
    budgetMax,
    typeFilter,
    statusFilter,
    recommended ? "r" : "",
  ].filter(Boolean).length;

  return (
    <AppPage maxWidth="6xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/dashboard"
          backLabel="بازگشت به میز کار"
          title="فرصت‌های شغلی بازار کاریکسو"
          actions={
            <Button variant="ghost" size="sm" onClick={() => setShowFilters((v) => !v)}>
              {showFilters ? "بستن فیلترها" : "نمایش فیلترها"}
              {activeFilterCount > 0 && (
                <span className="mr-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-white">
                  {activeFilterCount.toLocaleString("fa-IR")}
                </span>
              )}
            </Button>
          }
        />

        {!loading && matchMode === "configured" && (
          <Alert tone="info" title="تطبیق هوشمند فرصت‌ها فعال است">
            فقط فرصت‌هایی نمایش داده می‌شوند که با خدمات انتخابی، محدوده فعالیت، شیوه ارائه خدمت و شرایط صلاحیت شما مطابقت دارند. برای تغییر،{" "}
            <Link href="/specialist/services" className="font-bold text-accent underline underline-offset-2">
              خدمات و محدوده فعالیت
            </Link>{" "}
            را مدیریت کنید.
          </Alert>
        )}
        {!loading && matchMode === "legacy" && (
          <Alert tone="warning" title="تنظیمات تطبیق فرصت‌ها کامل نیست">
            فرصت‌ها فعلاً بر اساس مهارت‌های ثبت‌شده نمایش داده می‌شوند. با تنظیم{" "}
            <Link href="/specialist/services" className="font-bold text-accent underline underline-offset-2">
              خدمات و محدوده فعالیت
            </Link>
            ، فقط پیشنهادهای کاملاً متناسب را دریافت خواهید کرد.
          </Alert>
        )}

        <div className="surface-card p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Input
              placeholder="جستجو: عنوان، شرح پروژه..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search size={15} />}
            />
            <SearchPicker
              options={categories.map((c) => ({ id: c.slug, label: c.name, icon: c.icon ?? undefined }))}
              value={categoryFilter}
              onChange={(opt) => {
                setCategoryFilter(opt?.id || "");
                setSubcategoryFilter("");
              }}
              placeholder="همه دسته‌بندی‌ها"
              searchPlaceholder="جستجوی دسته..."
            />
            <SearchPicker
              options={PROVINCES.map((p) => ({ id: p.slug, label: p.name }))}
              value={provinceFilter}
              onChange={(opt) => {
                setProvinceFilter(opt?.id || "");
                setCityFilter("");
              }}
              placeholder="همه استان‌ها (۳۱ استان)"
              searchPlaceholder="جستجوی استان..."
            />

            {showFilters && (
              <>
                <SearchPicker
                  options={subcategoryOptions}
                  value={subcategoryFilter}
                  onChange={(opt) => setSubcategoryFilter(opt?.id || "")}
                  placeholder={categoryFilter ? "همه زیر‌دسته‌ها" : "ابتدا دسته را انتخاب کنید"}
                  searchPlaceholder="زیر‌دسته..."
                  disabled={!categoryFilter}
                />
                <SearchPicker
                  options={cityOptions}
                  value={cityFilter}
                  onChange={(opt) => setCityFilter(opt?.id || "")}
                  placeholder={
                    provinceFilter
                      ? `شهرهای ${PROVINCES.find((p) => p.slug === provinceFilter)?.name || ""}`
                      : "ابتدا استان"
                  }
                  searchPlaceholder="جستجوی شهر..."
                  disabled={!provinceFilter}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="حداقل بودجه"
                    type="number"
                    dir="ltr"
                    value={budgetMin}
                    onChange={(e) => setBudgetMin(e.target.value)}
                  />
                  <Input
                    placeholder="حداکثر بودجه"
                    type="number"
                    dir="ltr"
                    value={budgetMax}
                    onChange={(e) => setBudgetMax(e.target.value)}
                  />
                </div>
                <Select
                  options={STATUS_OPTIONS}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="وضعیت فرصت"
                />
                <Select
                  options={TYPE_OPTIONS}
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  aria-label="نوع فرصت"
                />
                {matchMode !== "configured" && (
                <button
                  onClick={() => setRecommended((v) => !v)}
                  className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold transition-colors ${
                    recommended
                      ? "border-warning/30 bg-warning/15 text-warning"
                      : "border-border bg-surface-muted text-text-muted hover:text-text"
                  }`}
                >
                  <Target size={14} />
                  درخواست‌های متناسب با مهارت من
                </button>
                )}
              </>
            )}
          </div>
        </div>

        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : error ? (
          <ErrorState
            title="خطا در دریافت فرصت‌ها"
            description={error}
            onRetry={() => {
              setError(null);
              setReloadKey((k) => k + 1);
            }}
          />
        ) : opportunities.length === 0 ? (
          <div className="surface-card">
            {matchMode === "unavailable" ? (
              <EmptyState
                icon={<Search size={32} />}
                title="فرصت جدیدی برای نمایش وجود ندارد"
                description="در حال حاضر دریافت فرصت جدید برای حساب شما فعال نیست. با تکمیل پروفایل و فعال‌بودن حساب، فرصت‌های متناسب دوباره نمایش داده می‌شوند."
                action={
                  <Link href="/specialist/dashboard">
                    <Button variant="outline" size="sm">مشاهده وضعیت حساب</Button>
                  </Link>
                }
              />
            ) : matchMode === "configured" ? (
              <EmptyState
                icon={<Search size={32} />}
                title="فرصت متناسبی در بازار یافت نشد"
                description="فرصت‌ها فقط بر اساس خدمات انتخابی، محدوده فعالیت و شیوه ارائه شما نمایش داده می‌شوند. اگر فرصت مناسبی نمی‌بینید، فیلترها را حذف کنید یا در تنظیمات، خدمات و محدوده فعالیت خود را گسترش دهید."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Link href="/specialist/services">
                      <Button size="sm">مدیریت خدمات و محدوده فعالیت</Button>
                    </Link>
                    <Button variant="outline" size="sm" onClick={resetFilters}>
                      حذف فیلترها
                    </Button>
                  </div>
                }
              />
            ) : (
              <EmptyState
                icon={<Search size={32} />}
                title="فرصت شغلی جدیدی یافت نشد"
                description="فیلترها را تغییر دهید یا بعداً مجدداً بررسی فرمایید."
                action={
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    حذف فیلترها
                  </Button>
                }
              />
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-text-muted">
              {opportunities.length.toLocaleString("fa-IR")} پروژه در بازار فعال است
            </p>

            {opportunities.map((opp) => (
              <RequestCard
                key={opp.id}
                href={`/specialist/opportunities/${opp.id}`}
                title={opp.title}
                description={opp.description}
                categoryName={opp.categoryName}
                isUrgent={opp.isUrgent}
                offerCount={opp.offerCount}
                createdAt={opp.createdAt}
                budgetMin={opp.budgetMin}
                budgetMax={opp.budgetMax}
                location={[opp.provinceName, opp.cityName].filter(Boolean).join("، ") || "سراسر کشور"}
                onClick={playClickTick}
                footer={
                  opp.offerCount === 0 ? (
                    <span className="text-[11px] font-bold text-success">بدون آفر — شانس بالا</span>
                  ) : undefined
                }
              />
            ))}
          </div>
        )}
      </div>
    </AppPage>
  );
}
