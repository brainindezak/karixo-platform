"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, Filter, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { SearchPicker } from "@/components/ui/SearchPicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { CATEGORIES } from "@/db/taxonomy";
import { PROVINCES } from "@/db/geography";

interface Opportunity {
  id: string;
  title: string;
  description: string;
  categoryName: string;
  budgetMin: number;
  budgetMax: number;
  offerCount: number;
  isUrgent: boolean;
  provinceName?: string;
  cityName?: string;
  createdAt: string;
}

export default function OpportunitiesListPage() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [provinceFilter, setProvinceFilter] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [r1, r2] = await Promise.all([
          fetch("/api/requests?status=waiting_for_offers", { headers: authHeaders() }).then((r) => r.json()),
          fetch("/api/requests?status=offers_received", { headers: authHeaders() }).then((r) => r.json()),
        ]);
        if (active) setOpportunities([...(r1.data?.requests || []), ...(r2.data?.requests || [])]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filtered = opportunities.filter((o) => {
    if (search && !o.title.includes(search) && !o.description.includes(search)) return false;

    // Category / province pickers previously collected values but never applied them.
    const categoryName = CATEGORIES.find((c) => c.slug === categoryFilter)?.name;
    if (categoryFilter && categoryName && o.categoryName !== categoryName) return false;

    const provinceName = PROVINCES.find((p) => p.slug === provinceFilter)?.name;
    if (provinceFilter && provinceName && o.provinceName !== provinceName) return false;

    return true;
  });

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">فرصت‌های شغلی</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {/* Filters */}
        <div className="bg-surface border border-border rounded-3xl p-4 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Input
              placeholder="جستجو در فرصت‌ها..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search size={16} />}
            />
            <SearchPicker
              options={CATEGORIES.map((c) => ({ id: c.slug, label: c.name, icon: c.icon }))}
              value={categoryFilter}
              onChange={(opt) => setCategoryFilter(opt?.id || "")}
              placeholder="همه دسته‌بندی‌ها"
            />
            <SearchPicker
              options={PROVINCES.map((p) => ({ id: p.slug, label: p.name }))}
              value={provinceFilter}
              onChange={(opt) => setProvinceFilter(opt?.id || "")}
              placeholder="همه استان‌ها"
            />
          </div>
        </div>

        {/* Results */}
        {loading ? (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Search size={40} />} title="فرصتی یافت نشد" description="فیلترها را تغییر دهید یا بعدا بررسی کنید" />
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">{filtered.length.toLocaleString("fa-IR")} فرصت یافت شد</p>
            {filtered.map((opp) => (
              <Link
                key={opp.id}
                href={`/specialist/opportunities/${opp.id}`}
                className="block bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <h3 className="font-bold text-sm">{opp.title}</h3>
                      {opp.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                    </div>
                    <p className="text-xs text-text-secondary line-clamp-2 mb-3">{opp.description}</p>
                    <div className="flex items-center gap-3 flex-wrap">
                      <Badge variant="info" size="sm">{opp.categoryName}</Badge>
                      <span className="text-xs text-text-muted">
                        بودجه: {opp.budgetMin?.toLocaleString("fa-IR")} - {opp.budgetMax?.toLocaleString("fa-IR")} تومان
                      </span>
                      <span className="text-xs text-text-muted">
                        {opp.offerCount.toLocaleString("fa-IR")} پیشنهاد قبلی
                      </span>
                    </div>
                  </div>
                  <ChevronLeft size={18} className="text-text-faint shrink-0 mt-1" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
