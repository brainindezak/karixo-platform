"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, ChevronLeft, Search, X, Sparkles, MapPin, AlertCircle, Briefcase } from "lucide-react";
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
        if (categoryFilter) params.set("categoryId", categoryFilter);
        if (subcategoryFilter) {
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
    <div className="min-h-screen bg-[#050507] text-white flex flex-col">
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-xs font-mono text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Briefcase size={16} className="text-blue-400" />
            <span>فرصت‌های شغلی بازار کاریکسو</span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setShowFilters((v) => !v)} className="text-xs text-zinc-300">
            {showFilters ? <X size={14} className="ml-1" /> : <Search size={14} className="ml-1" />}
            فیلترها
            {activeFilterCount > 0 && (
              <span className="mr-1 w-4 h-4 rounded-full bg-blue-600 text-white text-[10px] flex items-center justify-center font-mono">
                {activeFilterCount.toLocaleString("fa-IR")}
              </span>
            )}
          </Button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full space-y-6">
        {/* Filters */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Input
              placeholder="جستجو: عنوان، شرح پروژه..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search size={15} />}
              className="bg-zinc-950/60"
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
                  placeholder={provinceFilter ? `شهرهای ${PROVINCES.find((p) => p.slug === provinceFilter)?.name || ""}` : "ابتدا استان"}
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
                    className="bg-zinc-950/60"
                  />
                  <Input
                    placeholder="حداکثر بودجه"
                    type="number"
                    dir="ltr"
                    value={budgetMax}
                    onChange={(e) => setBudgetMax(e.target.value)}
                    className="bg-zinc-950/60"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full bg-zinc-950/60 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-blue-500 text-zinc-300"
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
                  className="w-full bg-zinc-950/60 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-blue-500 text-zinc-300"
                >
                  {TYPE_OPTIONS.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => setRecommended((v) => !v)}
                  className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-mono font-medium transition-colors ${
                    recommended
                      ? "bg-amber-500/15 border-amber-500/30 text-amber-400"
                      : "bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-white"
                  }`}
                >
                  <Sparkles size={14} />
                  درخواست‌های متناسب با مهارت من
                </button>
              </>
            )}
          </div>
        </div>

        {/* Results */}
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : error ? (
          <div className="bg-zinc-900/60 border border-red-500/30 rounded-3xl p-8 text-center">
            <AlertCircle size={36} className="mx-auto text-red-400 mb-3" />
            <h3 className="font-bold mb-1">خطا در دریافت فرصت‌ها</h3>
            <p className="text-xs text-zinc-400 mb-4">{error}</p>
            <Button variant="outline" size="sm" onClick={() => setError(null)}>
              تلاش مجدد
            </Button>
          </div>
        ) : opportunities.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
            <EmptyState
              icon={<Search size={36} className="text-zinc-600" />}
              title="فرصت شغلی جدیدی یافت نشد"
              description="فیلترها را تغییر دهید یا بعداً مجدداً بررسی فرمایید."
              action={<Button variant="outline" size="sm" onClick={resetFilters} className="border-zinc-700 text-xs">حذف فیلترها</Button>}
            />
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs font-mono text-zinc-400">
              {opportunities.length.toLocaleString("fa-IR")} پروژه در بازار فعال است
            </p>

            {opportunities.map((opp) => (
              <Link
                key={opp.id}
                href={`/specialist/opportunities/${opp.id}`}
                className="block bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 hover:border-blue-500/40 hover:bg-zinc-900/90 transition-all card-lift"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                      <h3 className="font-bold text-sm text-white">{opp.title}</h3>
                      {opp.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                      {opp.offerCount === 0 && <Badge variant="success" size="sm">بدون آفر — شانس بالا</Badge>}
                    </div>
                    <p className="text-xs text-zinc-400 line-clamp-2 mb-3 leading-relaxed">{opp.description}</p>
                    <div className="flex items-center gap-3 flex-wrap text-xs text-zinc-400 font-mono">
                      <Badge variant="info" size="sm">{opp.categoryName}</Badge>
                      <span className="text-emerald-400">
                        بودجه: {formatToman(opp.budgetMin ?? 0)} — {formatToman(opp.budgetMax ?? 0)}
                      </span>
                      <span className="flex items-center gap-1 text-zinc-400">
                        <MapPin size={11} />
                        {opp.provinceName || "سراسر کشور"}
                        {opp.cityName ? `، ${opp.cityName}` : ""}
                      </span>
                      <span>{opp.offerCount.toLocaleString("fa-IR")} پیشنهاد</span>
                      <span className="text-zinc-500">{formatRelativeTime(opp.createdAt)}</span>
                    </div>
                  </div>
                  <ChevronLeft size={16} className="text-zinc-500 shrink-0 mt-1" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
