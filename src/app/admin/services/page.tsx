"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Edit, Trash2, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { HighlightMatch } from "@/components/ui/HighlightMatch";
import { matchesQuery } from "@/core/utils/persianSearch";
import { SEED_CATEGORIES } from "@/db/seed";

export default function AdminServicesPage() {
  const [activeCategory, setActiveCategory] = useState(SEED_CATEGORIES[0].slug);
  const [search, setSearch] = useState("");

  const category = SEED_CATEGORIES.find((c) => c.slug === activeCategory);
  const filtered = category?.services.filter((s) => matchesQuery(s, search)) || [];

  return (
    <div className="min-h-screen bg-[#09090b]">
      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-[#52525b]">|</span>
            <h1 className="font-bold">مدیریت دسته‌بندی و خدمات</h1>
          </div>
          <Button size="sm">
            <Plus size={14} />
            دسته جدید
          </Button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Categories sidebar */}
        <aside className="lg:col-span-1">
          <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-3 space-y-1 sticky top-24">
            {SEED_CATEGORIES.map((cat) => (
              <button
                key={cat.slug}
                onClick={() => setActiveCategory(cat.slug)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-right transition-all ${
                  activeCategory === cat.slug
                    ? "bg-[#3b82f6]/10 text-[#3b82f6]"
                    : "text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#27272a]"
                }`}
              >
                <span className="text-lg">{cat.icon}</span>
                <span className="flex-1 truncate">{cat.name}</span>
                <Badge variant="default" size="sm">{cat.services.length}</Badge>
              </button>
            ))}
          </div>
        </aside>

        {/* Services */}
        <main className="lg:col-span-3">
          {category && (
            <>
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <span className="text-2xl">{category.icon}</span>
                    {category.name}
                  </h2>
                  <p className="text-sm text-[#71717a] mt-1">
                    {category.services.length.toLocaleString("fa-IR")} خدمت
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm">
                    <Edit size={14} />
                    ویرایش دسته
                  </Button>
                  <Button size="sm">
                    <Plus size={14} />
                    خدمت جدید
                  </Button>
                </div>
              </div>

              <div className="mb-4">
                <Input
                  placeholder="جستجو در خدمات..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  icon={<Search size={16} />}
                />
              </div>

              <div className="bg-[#18181b] border border-[#27272a] rounded-3xl overflow-hidden">
                {filtered.map((service, i) => (
                  <div
                    key={service}
                    className={`flex items-center justify-between px-5 py-4 ${
                      i < filtered.length - 1 ? "border-b border-[#27272a]" : ""
                    } hover:bg-[#1c1c1f] transition-colors`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{category.icon}</span>
                      <div>
                        <div className="font-medium text-sm">
                          <HighlightMatch text={service} query={search} />
                        </div>
                        <div className="text-xs text-[#71717a]">فعال • ۱۲ متخصص</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="success" size="sm">فعال</Badge>
                      <button className="p-1.5 rounded-lg hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#fafafa]">
                        <Edit size={14} />
                      </button>
                      <button className="p-1.5 rounded-lg hover:bg-[#27272a] text-[#a1a1aa] hover:text-[#ef4444]">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
