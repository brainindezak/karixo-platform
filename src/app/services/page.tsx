"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import {
  Search,
  Layers,
  ChevronLeft,
  Sparkles,
  ShieldCheck,
  Zap,
  ArrowLeft,
  CheckCircle2,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Badge } from "@/components/ui/Badge";
import { CATEGORIES, ALL_SPECIALTIES } from "@/db/taxonomy";
import { playClickTick } from "@/core/sound/soundEngine";

export default function ServicesListPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>("all");

  // Filtered categories and specialties based on search
  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CATEGORIES.filter((cat) => {
      if (selectedCategorySlug !== "all" && cat.slug !== selectedCategorySlug) {
        return false;
      }
      if (!q) return true;
      const matchCatName = cat.name.toLowerCase().includes(q);
      const matchCatKeywords = (cat.keywords || []).some((k) => k.toLowerCase().includes(q));
      const matchSub = cat.subcategories.some(
        (sub) =>
          sub.name.toLowerCase().includes(q) ||
          sub.specialties.some(
            (sp) =>
              sp.name.toLowerCase().includes(q) ||
              (sp.keywords || []).some((k) => k.toLowerCase().includes(q))
          )
      );
      return matchCatName || matchCatKeywords || matchSub;
    });
  }, [searchQuery, selectedCategorySlug]);

  const totalSpecialtiesCount = ALL_SPECIALTIES.length;

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-white">
      <Navbar />

      {/* Hero Header Section */}
      <section className="relative border-b border-zinc-800/80 bg-gradient-to-b from-blue-950/20 via-[#050507] to-transparent py-14 overflow-hidden">
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/4 w-80 h-80 bg-cyan-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <nav aria-label="breadcrumb" className="flex items-center gap-2 text-xs text-zinc-400 mb-5 font-medium">
            <Link href="/" className="hover:text-white transition-colors">خانه</Link>
            <span>/</span>
            <span className="text-blue-400 font-bold">دسته‌بندی جامع خدمات</span>
          </nav>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-bold text-blue-400 mb-4">
            <Layers size={14} />
            <span>پوشش کامل ۲۵ دسته‌بندی و بیش از {totalSpecialtiesCount.toLocaleString("fa-IR")} تخصص</span>
          </div>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white mb-3">
                دایرکتوری خدمات <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-cyan-300 to-white">کاریکسو</span>
              </h1>
              <p className="text-sm sm:text-base text-zinc-400 max-w-2xl leading-relaxed">
                تمام خدمات تخصصی مورد نیاز برای ساختمان، تاسیسات، خودرو، دیجیتال، زیبایی، آموزش و امور حقوقی با قرارداد شفاف و پرداخت قابل پیگیری.
              </p>
            </div>

            {/* Quick Stats Pill */}
            <div className="flex items-center gap-3 bg-zinc-900/80 border border-zinc-800/80 rounded-2xl px-5 py-3 shrink-0">
              <div className="text-right">
                <div className="text-xl font-black text-white">{CATEGORIES.length.toLocaleString("fa-IR")}</div>
                <div className="text-[11px] text-zinc-400">دسته‌بندی فعال</div>
              </div>
              <div className="h-8 w-px bg-zinc-800" />
              <div className="text-right">
                <div className="text-xl font-black text-blue-400">{totalSpecialtiesCount.toLocaleString("fa-IR")}</div>
                <div className="text-[11px] text-zinc-400">زیرخدمت تخصصی</div>
              </div>
            </div>
          </div>

          {/* Search bar inside header */}
          <div className="mt-8 relative max-w-2xl">
            <div className="relative flex items-center">
              <Search className="absolute right-4 text-zinc-500 pointer-events-none" size={18} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجوی سریع بین تمام تخصص‌ها (مثلا: تعمیر پکیج، وکیل ملکی، طراحی سایت، نقاشی ساختمان)..."
                className="w-full bg-zinc-900/90 border border-zinc-800/90 hover:border-zinc-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-2xl py-3.5 pr-11 pl-4 text-sm text-white placeholder:text-zinc-500 transition-all outline-none"
              aria-label="جستجوی سریع بین تمام تخصص‌ها (مثلا: تعمیر پکیج، وکیل ملکی، طراحی سایت، نقاشی ساختمان)" />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute left-3 text-xs text-zinc-400 hover:text-white px-2 py-1 rounded-lg bg-zinc-800"
                >
                  پاک‌سازی
                </button>
              )}
            </div>
          </div>

          {/* Category Filter Chips */}
          <div className="flex items-center gap-2 mt-6 overflow-x-auto pb-2 scrollbar-none">
            <button
              onClick={() => {
                playClickTick();
                setSelectedCategorySlug("all");
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                selectedCategorySlug === "all"
                  ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20"
                  : "bg-zinc-900/80 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
              }`}
            >
              همه دسته‌ها ({CATEGORIES.length.toLocaleString("fa-IR")})
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.slug}
                onClick={() => {
                  playClickTick();
                  setSelectedCategorySlug(selectedCategorySlug === cat.slug ? "all" : cat.slug);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  selectedCategorySlug === cat.slug
                    ? "bg-blue-600 text-white shadow-lg shadow-blue-600/20"
                    : "bg-zinc-900/80 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                }`}
              >
                <span>{cat.icon}</span>
                <span>{cat.name}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main Categories Grid */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-10 space-y-8">
        {filteredCategories.length === 0 ? (
          <div className="bg-zinc-900/40 border border-zinc-800/80 rounded-3xl p-12 text-center">
            <Search size={40} className="mx-auto text-zinc-600 mb-3" />
            <h3 className="font-bold text-base text-white mb-1">خدمتی با این مشخصات یافت نشد</h3>
            <p className="text-xs text-zinc-400 max-w-md mx-auto mb-4">
              عبارت جستجو را تغییر دهید یا مستقیماً از طریق دستیار هوشمند کاریکسو سفارش خود را ثبت کنید.
            </p>
            <button
              onClick={() => {
                setSearchQuery("");
                setSelectedCategorySlug("all");
              }}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl text-xs font-bold text-white transition-colors cursor-pointer"
            >
              مشاهده تمام خدمات
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredCategories.map((cat) => {
              const allSpecialtiesInCat = cat.subcategories.flatMap((sub) => sub.specialties);
              return (
                <div
                  key={cat.slug}
                  className="bg-zinc-900/50 border border-zinc-800/80 hover:border-blue-500/40 rounded-3xl p-6 transition-all duration-300 flex flex-col justify-between"
                >
                  <div>
                    {/* Header */}
                    <div className="flex items-center justify-between mb-4 pb-4 border-b border-zinc-800/60">
                      <div className="flex items-center gap-3.5">
                        <div className="w-12 h-12 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-2xl shrink-0 shadow-inner">
                          {cat.icon}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h2 className="font-bold text-base text-white">{cat.name}</h2>
                            {cat.nameEn && (
                              <span className="text-[10px] text-zinc-400 hidden sm:inline">{cat.nameEn}</span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-400 mt-0.5">
                            {cat.subcategories.length} زیرشاخه • {allSpecialtiesInCat.length} تخصص فعال
                          </p>
                        </div>
                      </div>

                      <Link
                        href={`/services/${cat.slug}`}
                        onClick={playClickTick}
                        className="text-xs font-bold text-blue-400 hover:text-blue-300 flex items-center gap-1 bg-blue-500/10 hover:bg-blue-500/20 px-3 py-1.5 rounded-xl border border-blue-500/20 transition-all shrink-0"
                      >
                        <span>صفحه دسته</span>
                        <ChevronLeft size={14} />
                      </Link>
                    </div>

                    {/* Subcategories list & specialties */}
                    <div className="space-y-3.5 mb-4">
                      {cat.subcategories.map((sub) => (
                        <div key={sub.slug} className="bg-zinc-950/40 rounded-2xl p-3.5 border border-zinc-800/50">
                          <div className="text-xs font-bold text-zinc-300 mb-2 flex items-center justify-between">
                            <span>{sub.name}</span>
                            <span className="text-[10px] text-zinc-400">{sub.specialties.length} تخصص</span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {sub.specialties.slice(0, 6).map((sp) => (
                              <Link
                                key={sp.slug}
                                href={`/client/create-request?category=${cat.slug}&subcategory=${sub.slug}&service=${encodeURIComponent(sp.name)}`}
                                onClick={playClickTick}
                                className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300 hover:text-white hover:border-blue-500/40 hover:bg-blue-500/10 transition-all truncate"
                                title={sp.name}
                              >
                                {sp.name}
                              </Link>
                            ))}
                            {sub.specialties.length > 6 && (
                              <Link
                                href={`/services/${cat.slug}`}
                                className="px-2 py-1 rounded-lg bg-zinc-900/60 text-[10px] text-blue-400 hover:text-blue-300 transition-colors"
                              >
                                +{sub.specialties.length - 6} مورد دیگر
                              </Link>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Card bottom CTA */}
                  <div className="pt-3 border-t border-zinc-800/60 flex items-center justify-between text-xs">
                    <span className="text-emerald-400 flex items-center gap-1 text-[11px]">
                      <ShieldCheck size={13} />
                      پرداخت محافظت‌شده و قابل پیگیری
                    </span>
                    <Link
                      href={`/client/create-request?category=${cat.slug}`}
                      onClick={playClickTick}
                      className="font-bold text-blue-400 hover:text-blue-300 flex items-center gap-1 transition-colors"
                    >
                      <span>ثبت سفارش در این دسته</span>
                      <ArrowLeft size={13} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Guaranteed Trust Banner */}
        <section className="bg-gradient-to-r from-blue-950/30 via-zinc-900/60 to-blue-950/30 border border-blue-500/20 rounded-3xl p-6 sm:p-8 text-center sm:text-right flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-xs font-bold text-emerald-400">
              <CheckCircle2 size={13} />
              <span>استاندارد کیفیت و شفافیت کاریکسو</span>
            </div>
            <h3 className="text-xl font-bold text-white">خدمت مورد نظر خود را پیدا نکردید؟</h3>
            <p className="text-xs sm:text-sm text-zinc-400 max-w-xl leading-relaxed">
              با استفاده از ایجنت هوشمند کاریکسو یا فرم ثبت سفارش باز، نیاز خود را به زبان ساده بنویسید تا متخصصین تاییدشده سریعاً برای شما پیشنهاد ارسال کنند.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/client/create-request"
              onClick={playClickTick}
              className="px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg shadow-blue-600/25 transition-all"
            >
              ثبت درخواست اختصاصی
            </Link>
            <Link
              href="/specialists"
              onClick={playClickTick}
              className="px-4 py-3 rounded-2xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold transition-all border border-zinc-700"
            >
              مشاهده متخصصین
            </Link>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
