"use client";

import { useState, useEffect, useMemo, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Search, Star, CheckCircle, MapPin, Briefcase, SlidersHorizontal } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { FavoriteButton } from "@/components/ui/FavoriteButton";
import { HighlightMatch } from "@/components/ui/HighlightMatch";
import { CATEGORIES, getSubcategoriesByCategory } from "@/db/taxonomy";
import { PROVINCES, getCitiesByProvince } from "@/db/geography";

interface Specialist {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  bio: string;
  rating: number;
  totalReviews: number;
  completedJobs: number;
  skills: string[];
  categoryNames: string[];
  primaryCategoryIcon: string;
  provinceName: string;
  cityName: string;
  isVerified: boolean;
  experienceYears: number;
}

function SpecialistsContent() {
  const searchParams = useSearchParams();

  const [specialists, setSpecialists] = useState<Specialist[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters are initialised from the URL so deep links from global search
  // (e.g. /specialists?province=fars&specialty=water-plumbing) work.
  const [search, setSearch] = useState(searchParams.get("q") ?? "");
  const [category, setCategory] = useState(searchParams.get("category") ?? "");
  const [subcategory, setSubcategory] = useState(searchParams.get("subcategory") ?? "");
  const [specialty, setSpecialty] = useState(searchParams.get("specialty") ?? "");
  const [province, setProvince] = useState(searchParams.get("province") ?? "");
  const [city, setCity] = useState(searchParams.get("city") ?? "");

  // ── Dependent option lists, all derived from the single sources ──────
  const categoryOptions = useMemo(
    () => CATEGORIES.map((c) => ({ id: c.slug, label: c.name, icon: c.icon })),
    []
  );

  const subcategoryOptions = useMemo(
    () =>
      getSubcategoriesByCategory(category).map((sub) => ({
        id: sub.slug,
        label: sub.name,
      })),
    [category]
  );

  const specialtyOptions = useMemo(() => {
    const cat = CATEGORIES.find((c) => c.slug === category);
    if (!cat) return [];
    const subs = subcategory
      ? cat.subcategories.filter((s) => s.slug === subcategory)
      : cat.subcategories;
    return subs.flatMap((sub) =>
      sub.specialties.map((s) => ({ id: s.slug, label: s.name, sublabel: sub.name }))
    );
  }, [category, subcategory]);

  const provinceOptions = useMemo(
    () => PROVINCES.map((p) => ({ id: p.slug, label: p.name })),
    []
  );

  const cityOptions = useMemo(
    () =>
      getCitiesByProvince(province).map((c) => ({
        id: c.slug,
        label: c.name,
        sublabel: c.countyName !== c.name ? `شهرستان ${c.countyName}` : undefined,
      })),
    [province]
  );

  // ── Live query against the specialist registry ───────────────────────
  const fetchSpecialists = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (category) params.set("category", category);
      if (subcategory) params.set("subcategory", subcategory);
      if (specialty) params.set("specialty", specialty);
      if (province) params.set("province", province);
      if (city) params.set("city", city);

      const res = await fetch(`/api/specialists?${params}`);
      const data = await res.json();
      if (data.success) setSpecialists(data.data);
    } finally {
      setLoading(false);
    }
  }, [search, category, subcategory, specialty, province, city]);

  // Debounced so typing feels instant without hammering the endpoint.
  useEffect(() => {
    const timer = setTimeout(fetchSpecialists, 250);
    return () => clearTimeout(timer);
  }, [fetchSpecialists]);

  const hasFilters = Boolean(
    search || category || subcategory || specialty || province || city
  );

  const resetFilters = () => {
    setSearch("");
    setCategory("");
    setSubcategory("");
    setSpecialty("");
    setProvince("");
    setCity("");
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <section className="border-b border-[#18181b] bg-gradient-to-b from-[#3b82f6]/5 to-transparent">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
          <h1 className="text-3xl font-black mb-3">متخصصین کاریکسو</h1>
          <p className="text-[#a1a1aa] mb-8">
            جستجو در میان متخصصین احراز هویت شده بر اساس تخصص، استان و شهر
          </p>

          <div className="space-y-3">
            <Input
              placeholder="مثلا: لوله‌کش در شیراز"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search size={18} />}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <SearchPicker
                options={categoryOptions}
                value={category}
                onChange={(opt) => {
                  // Changing category invalidates its children.
                  setCategory(opt?.id ?? "");
                  setSubcategory("");
                  setSpecialty("");
                }}
                placeholder="همه دسته‌بندی‌ها"
                searchPlaceholder="جستجوی دسته‌بندی..."
                emptyMessage="دسته‌بندی یافت نشد"
              />

              <SearchPicker
                options={subcategoryOptions}
                value={subcategory}
                onChange={(opt) => {
                  setSubcategory(opt?.id ?? "");
                  setSpecialty("");
                }}
                placeholder={category ? "همه زیرشاخه‌ها" : "ابتدا دسته‌بندی"}
                searchPlaceholder="جستجوی زیرشاخه..."
                emptyMessage="زیرشاخه‌ای یافت نشد"
                disabled={!category}
              />

              <SearchPicker
                options={specialtyOptions}
                value={specialty}
                onChange={(opt) => setSpecialty(opt?.id ?? "")}
                placeholder={category ? "همه تخصص‌ها" : "ابتدا دسته‌بندی"}
                searchPlaceholder="جستجوی تخصص..."
                emptyMessage="تخصصی یافت نشد"
                disabled={!category}
              />

              <SearchPicker
                options={provinceOptions}
                value={province}
                onChange={(opt) => {
                  // Province drives city — always reset the city.
                  setProvince(opt?.id ?? "");
                  setCity("");
                }}
                placeholder="همه استان‌ها"
                searchPlaceholder="جستجوی استان..."
                emptyMessage="استانی یافت نشد"
              />

              <SearchPicker
                options={cityOptions}
                value={city}
                onChange={(opt) => setCity(opt?.id ?? "")}
                placeholder={province ? "همه شهرها" : "ابتدا استان"}
                searchPlaceholder="جستجوی شهر..."
                emptyMessage="شهری یافت نشد"
                disabled={!province}
              />

              {hasFilters && (
                <Button variant="outline" onClick={resetFilters} className="h-[42px]">
                  <SlidersHorizontal size={16} />
                  پاک کردن فیلترها
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-12">
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : specialists.length === 0 ? (
          <EmptyState
            icon="🔍"
            title="متخصصی یافت نشد"
            description="عبارت جستجو یا فیلترها را تغییر دهید"
            action={
              hasFilters ? (
                <Button onClick={resetFilters}>پاک کردن فیلترها</Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <p className="text-sm text-[#a1a1aa] mb-4">
              {specialists.length.toLocaleString("fa-IR")} متخصص یافت شد
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {specialists.map((spc) => (
                <div
                  key={spc.id}
                  className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all"
                >
                  <div className="flex items-start gap-3 mb-3">
                    <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] flex items-center justify-center text-white text-xl font-bold shrink-0">
                      {spc.firstName[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-sm">
                          <HighlightMatch text={spc.fullName} query={search} />
                        </h3>
                        {spc.isVerified && (
                          <CheckCircle size={14} className="text-[#22c55e]" />
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#a1a1aa] mt-1">
                        <Star size={12} className="fill-[#f59e0b] text-[#f59e0b]" />
                        {spc.rating.toFixed(1)}
                        <span className="text-[#71717a]">
                          ({spc.totalReviews.toLocaleString("fa-IR")} نظر)
                        </span>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-[#a1a1aa] line-clamp-2 mb-3 leading-relaxed">
                    {spc.bio}
                  </p>

                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {spc.skills.slice(0, 3).map((skill) => (
                      <Badge key={skill} variant="default" size="sm">
                        <HighlightMatch text={skill} query={search} />
                      </Badge>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[#27272a] text-xs text-[#71717a]">
                    <span className="flex items-center gap-1">
                      <MapPin size={12} />
                      <HighlightMatch
                        text={`${spc.cityName}، ${spc.provinceName}`}
                        query={search}
                      />
                    </span>
                    <span className="flex items-center gap-1">
                      <Briefcase size={12} />
                      {spc.completedJobs.toLocaleString("fa-IR")} کار موفق
                    </span>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <Link
                      href={`/specialists/${spc.id}`}
                      className="flex-1 flex items-center justify-center rounded-xl border border-[#27272a] px-4 py-2 text-sm font-medium text-[#a1a1aa] transition-all hover:border-[#3b82f6]/50 hover:text-[#3b82f6]"
                    >
                      مشاهده پروفایل
                    </Link>
                    <FavoriteButton specialistId={spc.id} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <Footer />
    </div>
  );
}

export default function SpecialistsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#09090b]" />}>
      <SpecialistsContent />
    </Suspense>
  );
}
