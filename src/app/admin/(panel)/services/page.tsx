"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Edit, Trash2, Search, Layers } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { HighlightMatch } from "@/components/ui/HighlightMatch";
import { matchesQuery } from "@/core/utils/persianSearch";
import { CATEGORIES, ALL_SPECIALTIES, getSubcategorySpecialties } from "@/db/taxonomy";
import { SPECIALTY_BY_SLUG } from "@/db/taxonomy";
import { playClickTick } from "@/core/sound/soundEngine";

export default function AdminServicesPage() {
  const [activeCategorySlug, setActiveCategorySlug] = useState(CATEGORIES[0].slug);
  const [search, setSearch] = useState("");

  const category = CATEGORIES.find((c) => c.slug === activeCategorySlug) || CATEGORIES[0];
  // Flat specialties carry the 4th-level group name (serviceName) when the
  // specialty lives under a service group — via the taxonomy map (single
  // source of truth), not a parallel hardcoded list.
  const allSpecialties = ALL_SPECIALTIES.filter((s) => s.categorySlug === category.slug);
  const filtered = allSpecialties.filter((s) => matchesQuery(s.name, search));
  const specialtyMeta = (slug: string) => SPECIALTY_BY_SLUG.get(slug);

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
              <ArrowRight size={16} />
              <span>پنل مدیریت</span>
            </Link>
            <span className="text-zinc-700">|</span>
            <h1 className="font-bold text-sm text-white">مدیریت ۲۵ دسته‌بندی و صدها تخصص فعال</h1>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/admin/seo" className="text-xs text-blue-300 hover:underline">فهرست سئو و محتوای عمومی</Link>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-4 gap-6 flex-1 w-full">
        {/* Categories sidebar */}
        <aside className="lg:col-span-1">
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-3 space-y-1 sticky top-24 max-h-[calc(100vh-120px)] overflow-y-auto">
            {CATEGORIES.map((cat) => {
              const specCount = cat.subcategories.reduce((sum, s) => sum + getSubcategorySpecialties(s).length, 0);
              const isActive = activeCategorySlug === cat.slug;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => {
                    playClickTick();
                    setActiveCategorySlug(cat.slug);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-bold text-right transition-all cursor-pointer ${
                    isActive
                      ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                      : "text-zinc-400 hover:text-white hover:bg-zinc-900"
                  }`}
                >
                  <span className="text-base">{cat.icon}</span>
                  <span className="flex-1 truncate">{cat.name}</span>
                  <Badge variant={isActive ? "default" : "info"} size="sm">{specCount}</Badge>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Services / Specialties */}
        <main className="lg:col-span-3 space-y-4">
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-2xl shrink-0">
                {category.icon}
              </div>
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <span>دسته‌بندی {category.name}</span>
                  {category.nameEn && <span className="text-xs text-zinc-400 font-normal">({category.nameEn})</span>}
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {category.subcategories.length} زیرشاخه تخصصی • {allSpecialties.length.toLocaleString("fa-IR")} تخصص فعال
                </p>
              </div>
            </div>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-3">
            <Input
              placeholder={`جستجو در تخصص‌های دسته ${category.name}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search size={15} />}
              className="bg-zinc-950"
            />
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl overflow-hidden shadow-xl">
            {filtered.map((specialty, i) => (
              <div
                key={specialty.slug}
                className={`flex items-center justify-between px-5 py-3.5 ${
                  i < filtered.length - 1 ? "border-b border-zinc-800/60" : ""
                } hover:bg-zinc-900/80 transition-colors`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-base">{category.icon}</span>
                  <div>
                    <div className="font-bold text-xs text-white">
                      <HighlightMatch text={specialty.name} query={search} />
                    </div>
                    <div className="text-[10px] text-zinc-500 mt-0.5 flex items-center gap-1.5" dir="ltr">
                      <span>{specialty.slug}</span>
                      {(() => {
                        const meta = specialtyMeta(specialty.slug);
                        const serviceName = meta?.serviceName;
                        return serviceName ? (
                          <span className="text-amber-400/80" dir="rtl">({serviceName})</span>
                        ) : null;
                      })()}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="success" size="sm">فعال در بازار</Badge>
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}
