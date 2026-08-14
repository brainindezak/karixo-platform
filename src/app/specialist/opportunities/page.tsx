"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, ChevronLeft, Search, X, Sparkles, MapPin, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { CATEGORIES, getSubcategoriesByCategory } from "@/db/taxonomy";
import { PROVINCES, getCitiesByProvince } from "@/db/geography";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";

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

const TIME_OPTIONS = [
  { id: "", label: "هر زمانی / هر ددلاین" },
  { id: "urgent", label: "فوری - ضربتی" },
  { id: "multi_day", label: "چند روزه (تا ۷ روز)" },
  { id: "long_term", label: "بلندمدت / منعطف" },
];

export default function OpportunitiesListPage() {
  const searchParams = useSearchParams();
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [subcategoryFilter, setSubcategoryFilter] = useState("");
  const [provinceFilter, setProvinceFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [timeFilter, setTimeFilter] = useState("");
  const [recommended, setRecommended] = useState(searchParams.get("recommended") === "1");
  const [showFilters, setShowFilters] = useState(true);

  const cityOptions = useMemo(
    () =>
      (provinceFilter ? getCitiesByProvince(provinceFilter) : []).map((c) => ({
        id: c.slug,
        label: c.name,
        sublabel: c.countyName !== c.name ? `شهرستان ${c.countyName}` : undefined,
      })),
    [provinceFilter]
  );

  const subcategoryOptions = useMemo(
    () =>
      getSubcategoriesByCategory(categoryFilter).map((sub) => ({
        id: sub.slug,
        label: sub.name,
      })),
    [categoryFilter]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (search) params.set("search", search);
        if (categoryFilter) {
          params.set("categoryId", categoryFilter);
        }
        if (subcategoryFilter) {
          // Subcategory filtering: if subcategory selected we use search term for specialization
          // Since DB has only top categories, we also add search for subcategory name to narrow.
          const sub = getSubcategoriesByCategory(categoryFilter).find((s) => s.slug === subcategoryFilter);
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
        if (timeFilter) params.set("requiredTime", timeFilter);
        if (recommended) params.set("recommended", "1");

        const res = await fetch(`/api/requests?${params.toString()}`, { headers: authHeaders() });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.message || "خطا در دریافت فرصت‌ها");
        }
        if (active && data.success) setOpportunities(data.data.requests || []);
      } catch (e: any) {
        if (active) setError(e.message || "خطا در ارتباط با سرور");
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
    timeFilter,
    recommended,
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
    setTimeFilter("");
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
    timeFilter,
    recommended ? "r" : "",
  ].filter(Boolean).length;

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-border sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <div className="flex items-center gap-2">
            <h1 className="font-bold text-sm">فرصت‌های شغلی — بازار متخصص</h1>
            <Badge variant="info" size="sm">
              ۳۱ استان
            </Badge>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setShowFilters((v) => !v)}>
            {showFilters ? <X size={16} className="ml-1" /> : <Search size={16} className="ml-1" />}
            فیلترها
            {activeFilterCount > 0 && (
              <span className="mr-1 w-5 h-5 rounded-full bg-accent text-white text-[10px] flex items-center justify-center">
                {activeFilterCount.toLocaleString("fa-IR")}
              </span>
            )}
          </Button>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {/* Filters — production-grade, dependent province→city */}
        <div className="bg-surface border border-border rounded-3xl p-4 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Input
              placeholder="جستجو: عنوان، توضیحات، مهارت..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search size={16} />}
            />
            <SearchPicker
              options={CATEGORIES.map((c) => ({ id: c.slug, label: c.name, icon: c.icon }))}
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
              placeholder="همه استان‌ها (۳۱ استان کامل)"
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
                  placeholder={provinceFilter ? `شهرهای ${PROVINCES.find((p) => p.slug === provinceFilter)?.name || ""}` : "ابتدا استان"}
                  searchPlaceholder="جستجوی شهر..."
                  disabled={!provinceFilter}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="حداقل بودجه (تومان)"
                    type="number"
                    dir="ltr"
                    value={budgetMin}
                    onChange={(e) => setBudgetMin(e.target.value)}
                  />
                  <Input
                    placeholder="حداکثر بودجه (تومان)"
                    type="number"
                    dir="ltr"
                    value={budgetMax}
                    onChange={(e) => setBudgetMax(e.target.value)}
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent text-text-secondary"
                >
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent text-text-secondary"
                >
                  {TYPE_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <select
                  value={timeFilter}
                  onChange={(e) => setTimeFilter(e.target.value)}
                  className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent text-text-secondary"
                >
                  {TIME_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setRecommended((v) => !v)}
                  className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors ${
                    recommended
                      ? "bg-warning/15 border-warning/30 text-warning"
                      : "bg-bg border-border text-text-secondary hover:text-text"
                  }`}
                >
                  <Sparkles size={16} />
                  فقط درخواست‌های مناسب من
                </button>
              </>
            )}
          </div>

          {showFilters && activeFilterCount > 0 && (
            <div className="mt-4 pt-3 border-t border-border flex flex-wrap gap-2 justify-between items-center">
              <div className="flex flex-wrap gap-2">
                {categoryFilter && <Badge variant="info">{CATEGORIES.find((c) => c.slug === categoryFilter)?.name}</Badge>}
                {provinceFilter && <Badge variant="default">{PROVINCES.find((p) => p.slug === provinceFilter)?.name}</Badge>}
                {budgetMin || budgetMax ? <Badge variant="default">محدوده بودجه</Badge> : null}
                {statusFilter && <Badge variant="warning">{STATUS_OPTIONS.find((o) => o.id === statusFilter)?.label}</Badge>}
              </div>
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                <X size={14} className="ml-1" />
                حذف همه فیلترها
              </Button>
            </div>
          )}

          <p className="mt-3 text-[11px] text-text-faint leading-relaxed">
            منبع جغرافیا: ۳۱ استان ایران با شهرهای مرتبط — single source of truth از src/db/geography.ts. وابستگی استان → شهر رعایت شده و با تغییر استان، شهر نامعتبر reset می‌شود.
          </p>
        </div>

        {/* Results with loading / empty / error */}
        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : error ? (
          <div className="bg-surface border border-danger/30 rounded-3xl p-10 text-center">
            <AlertCircle size={40} className="mx-auto text-danger mb-4" />
            <h3 className="font-bold mb-2">خطا در دریافت فرصت‌ها</h3>
            <p className="text-sm text-text-muted mb-4">{error}</p>
            <Button variant="outline" size="sm" onClick={() => setError(null)}>
              تلاش مجدد
            </Button>
          </div>
        ) : opportunities.length === 0 ? (
          <EmptyState
            icon={<Search size={40} />}
            title={recommended ? "فرصت مناسب‌تری یافت نشد" : "فرصتی یافت نشد"}
            description={
              recommended
                ? "فیلتر 'درخواست‌های مناسب من' را بردارید یا فیلتر استان/شهر و بودجه را تغییر دهید"
                : "فیلترها را تغییر دهید، دسته‌بندی یا استان دیگری انتخاب کنید یا بعدا دوباره بررسی کنید. درخواست‌های باز فقط در وضعیت‌های waiting_for_offers و offers_received نمایش داده می‌شوند."
            }
            action={<Button variant="outline" onClick={resetFilters}>حذف فیلترها</Button>}
          />
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <p className="text-sm text-text-secondary">
                <span className="font-bold text-text">{opportunities.length.toLocaleString("fa-IR")}</span> فرصت یافت شد
                {provinceFilter && ` در ${PROVINCES.find((p) => p.slug === provinceFilter)?.name || ""}`}
                {cityFilter && ` — ${cityOptions.find((c) => c.id === cityFilter)?.label || cityFilter}`}
              </p>
              {recommended && (
                <Badge variant="warning">
                  <Sparkles size={12} className="ml-1" />
                  درخواست‌های مناسب شما (بر اساس مهارت و استان)
                </Badge>
              )}
            </div>

            {opportunities.map((opp) => (
              <Link
                key={opp.id}
                href={`/specialist/opportunities/${opp.id}`}
                className="block bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all hover:shadow-md group"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <h3 className="font-bold text-sm group-hover:text-accent transition-colors">{opp.title}</h3>
                      {opp.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                      {opp.offerCount === 0 && <Badge variant="success" size="sm">بدون پیشنهاد — شانس بالا</Badge>}
                    </div>
                    <p className="text-xs text-text-secondary line-clamp-2 mb-3 leading-relaxed">{opp.description}</p>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge variant="info" size="sm">{opp.categoryName}</Badge>
                      <span className="text-xs text-text-muted">
                        بودجه: {formatToman(opp.budgetMin ?? 0)} — {formatToman(opp.budgetMax ?? 0)}
                      </span>
                      <span className="text-xs text-text-muted flex items-center gap-1">
                        <MapPin size={12} />
                        {opp.provinceName || "نامشخص"}
                        {opp.cityName ? `، ${opp.cityName}` : ""}
                      </span>
                      <span className="text-xs text-text-muted">
                        {opp.offerCount.toLocaleString("fa-IR")} پیشنهاد
                      </span>
                      <span className="text-[11px] text-text-faint">{formatRelativeTime(opp.createdAt)}</span>
                    </div>
                  </div>
                  <ChevronLeft size={18} className="text-text-faint shrink-0 mt-1 group-hover:text-accent transition-colors" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
