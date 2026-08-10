"use client";

import { useState, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, ArrowLeft, Star, ShieldCheck, Users, CreditCard, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { HeroVisual } from "@/components/landing/HeroVisual";
import { RevealOnScroll } from "@/components/landing/RevealOnScroll";
import { CountUp } from "@/components/landing/CountUp";
import { DropdownPanel } from "@/components/ui/DropdownPanel";
import { HighlightMatch } from "@/components/ui/HighlightMatch";
import { matchesQuery } from "@/core/utils/persianSearch";
import { SEED_CATEGORIES } from "@/db/seed";

interface HeroSearchResult {
  key: string;
  categorySlug: string;
  categoryName: string;
  categoryIcon: string;
  service: string;
  href: string;
}

export default function HomePage() {
  const router = useRouter();
  const [searchValue, setSearchValue] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const searchBarRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Real-time, Persian-robust matching against category names/keywords and
  // individual services — same matching engine used by every picker.
  const heroResults = useMemo<HeroSearchResult[]>(() => {
    if (!searchValue.trim()) return [];
    const results: HeroSearchResult[] = [];
    for (const cat of SEED_CATEGORIES) {
      const categoryMatches =
        matchesQuery(cat.name, searchValue) ||
        (cat.keywords ?? []).some((k) => matchesQuery(k, searchValue));
      const matchingServices = cat.services.filter((s) => matchesQuery(s, searchValue));
      const servicesToShow = matchingServices.length > 0 ? matchingServices : categoryMatches ? cat.services : [];

      servicesToShow.slice(0, 4).forEach((service) => {
        results.push({
          key: `${cat.slug}__${service}`,
          categorySlug: cat.slug,
          categoryName: cat.name,
          categoryIcon: cat.icon,
          service,
          href: `/client/create-request?service=${encodeURIComponent(service)}`,
        });
      });
    }
    return results.slice(0, 24);
  }, [searchValue]);

  const heroGroups = useMemo(() => {
    const map = new Map<string, { name: string; icon: string; items: HeroSearchResult[] }>();
    heroResults.forEach((r) => {
      if (!map.has(r.categorySlug)) {
        map.set(r.categorySlug, { name: r.categoryName, icon: r.categoryIcon, items: [] });
      }
      map.get(r.categorySlug)!.items.push(r);
    });
    return Array.from(map.values());
  }, [heroResults]);

  const panelOpen = open && searchValue.trim().length > 0;
  const heroListboxId = "hero-search-results";

  const goToResult = (result: HeroSearchResult) => {
    setOpen(false);
    router.push(result.href as never);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!panelOpen) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(heroResults.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const result = heroResults[activeIndex];
      if (result) {
        goToResult(result);
      } else {
        setOpen(false);
        router.push(
          (searchValue
            ? `/client/create-request?q=${encodeURIComponent(searchValue)}`
            : "/client/create-request") as never
        );
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      {/* Hero Section — original palette (#09090b base, subtle blue accent glow) */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-accent/10 to-transparent pointer-events-none" />
        <div className="absolute top-20 right-10 w-64 h-64 bg-accent/10 rounded-full blur-3xl" />
        <div className="absolute bottom-20 left-10 w-48 h-48 bg-success/10 rounded-full blur-3xl" />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-20 pb-16 relative">
          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-12 lg:gap-8 items-center">
            {/* Text column */}
            <div className="text-center lg:text-right">
              <Badge variant="accent" className="mb-6 text-sm px-4 py-1.5">
                ✦ پلتفرم حرفه‌ای خدمات در ایران
              </Badge>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black leading-tight mb-6">
                بهترین متخصصین،
                <br />
                <span className="text-accent">مطمئن‌ترین خدمات</span>
              </h1>

              <p className="text-lg text-text-secondary max-w-2xl mx-auto lg:mx-0 mb-10 leading-relaxed">
                خدمات مورد نیاز خود را جستجو کنید، درخواست ثبت کنید و از بین پیشنهادات
                بهترین متخصصین انتخاب کنید. پرداخت امن در صندوق امانت کاریکسو.
              </p>

              {/* Main Search — autocomplete built on the same shared DropdownPanel
                  primitive as every other picker in the project. */}
              <div className="relative max-w-2xl mx-auto lg:mx-0">
                <div
                  ref={searchBarRef}
                  className="flex items-center bg-surface border border-border rounded-2xl overflow-hidden
                    focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/10 transition-all"
                >
                  <Search size={20} className="mr-4 text-text-muted shrink-0" />
                  <input
                    value={searchValue}
                    onChange={(e) => {
                      setSearchValue(e.target.value);
                      setActiveIndex(0);
                      setOpen(true);
                    }}
                    onFocus={() => setOpen(true)}
                    onKeyDown={handleSearchKeyDown}
                    role="combobox"
                    aria-expanded={panelOpen}
                    aria-controls={panelOpen ? heroListboxId : undefined}
                    aria-autocomplete="list"
                    placeholder="چه خدمتی نیاز دارید؟ مثلا: تعمیر کولر گازی..."
                    className="flex-1 bg-transparent py-3.5 text-sm text-text placeholder:text-text-faint outline-none"
                  />
                  <Link
                    href={
                      searchValue
                        ? `/client/create-request?q=${encodeURIComponent(searchValue)}`
                        : "/client/create-request"
                    }
                  >
                    <Button className="cta-shine ml-2 rounded-xl" size="sm">
                      ثبت درخواست
                      <ArrowLeft size={16} className="mr-1" />
                    </Button>
                  </Link>
                </div>

                <DropdownPanel
                  open={panelOpen}
                  id={heroListboxId}
                  anchorRef={searchBarRef}
                  panelRef={panelRef}
                  onClose={() => setOpen(false)}
                  ariaLabel="نتایج جستجوی خدمات"
                >
                  <div className="flex-1 overflow-y-auto p-2">
                    {heroResults.length === 0 ? (
                      <div className="p-6 text-center text-sm text-text-muted">
                        نتیجه‌ای یافت نشد. درخواست خود را ثبت کنید تا متخصصین پیشنهاد دهند.
                      </div>
                    ) : (
                      heroGroups.map((group) => (
                        <div key={group.name}>
                          <div className="px-4 py-2 text-xs text-text-muted font-medium">
                            {group.icon} {group.name}
                          </div>
                          {group.items.map((result) => {
                            const index = heroResults.indexOf(result);
                            const isActive = index === activeIndex;
                            return (
                              <button
                                key={result.key}
                                type="button"
                                role="option"
                                aria-selected={isActive}
                                onMouseEnter={() => setActiveIndex(index)}
                                onClick={() => goToResult(result)}
                                className={`flex w-full items-center justify-between rounded-xl px-4 py-2.5
                                  text-sm text-right transition-colors ${isActive ? "bg-surface-hover" : ""}`}
                              >
                                <span className="truncate">
                                  <HighlightMatch text={result.service} query={searchValue} />
                                </span>
                                <ChevronLeft size={16} className="shrink-0 text-text-muted" />
                              </button>
                            );
                          })}
                        </div>
                      ))
                    )}
                  </div>
                </DropdownPanel>
              </div>

              {/* Quick links */}
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 mt-6">
                {SEED_CATEGORIES.slice(0, 6).map((cat) => (
                  <Link
                    key={cat.slug}
                    href={`/services/${cat.slug}`}
                    className="px-4 py-2 bg-surface border border-border rounded-full text-sm text-text-secondary
                      hover:text-text hover:border-border-light transition-all"
                  >
                    {cat.icon} {cat.name}
                  </Link>
                ))}
              </div>

              {/* Trust line — quick reassurance under CTA */}
              <div className="mt-8 flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 text-xs text-text-muted">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-success" />
                  پرداخت امن Escrow
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                  متخصصین احراز شده
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                  تضمین بازگشت وجه
                </span>
              </div>
            </div>

            {/* Hero visual — hidden on mobile so the CTA stays above the fold */}
            <div className="hidden lg:block">
              <HeroVisual />
            </div>
          </div>
        </div>
      </section>

      {/* Statistics — animated CountUp */}
      <section className="py-14 px-4 sm:px-6 border-y border-surface">
        <div className="max-w-6xl mx-auto">
          <RevealOnScroll variant="slideUp">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { end: 1250, suffix: "+", label: "کاربر فعال" },
                { end: 340, suffix: "+", label: "متخصص تایید شده" },
                { end: 2140, suffix: "+", label: "خدمت تکمیل شده" },
                { end: 96, suffix: "٪", label: "رضایت مشتریان", useCommas: false },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="bg-surface border border-border rounded-3xl p-5 text-center card-lift"
                >
                  <div className="text-2xl sm:text-3xl font-black text-accent">
                    <CountUp end={stat.end} suffix={stat.suffix} useCommas={stat.useCommas ?? true} />
                  </div>
                  <div className="text-xs text-text-muted mt-2">{stat.label}</div>
                </div>
              ))}
            </div>
          </RevealOnScroll>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">
          <RevealOnScroll variant="fade">
            <h2 className="text-2xl sm:text-3xl font-bold text-center mb-12">
              چرا <span className="text-accent">کاریکسو</span>؟
            </h2>
          </RevealOnScroll>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: <ShieldCheck size={28} className="text-success" />,
                title: "پرداخت امن",
                desc: "پرداخت در صندوق امانت کاریکسو تا پایان کار",
              },
              {
                icon: <Users size={28} className="text-accent" />,
                title: "متخصصین تایید شده",
                desc: "احراز هویت و بررسی سوابق تمام متخصصین",
              },
              {
                icon: <Star size={28} className="text-warning" />,
                title: "امتیاز و نظرات",
                desc: "انتخاب بر اساس تجربه واقعی کاربران",
              },
              {
                icon: <CreditCard size={28} className="text-accent" />,
                title: "تضمین کیفیت",
                desc: "بازگشت وجه در صورت نارضایتی",
              },
            ].map((feat, i) => (
              <RevealOnScroll key={feat.title} variant="slideUp" delay={i * 100}>
                <div
                  className="group bg-surface border border-border rounded-3xl p-6 h-full card-lift
                    hover:border-border-light"
                >
                  <div
                    className="w-14 h-14 rounded-2xl bg-bg flex items-center justify-center mb-4
                      transition-transform duration-300 group-hover:scale-110"
                  >
                    {feat.icon}
                  </div>
                  <h3 className="font-bold text-lg mb-2">{feat.title}</h3>
                  <p className="text-sm text-text-secondary leading-relaxed">{feat.desc}</p>
                </div>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </section>

      {/* Categories Grid */}
      <section className="py-20 px-4 sm:px-6 bg-bg">
        <div className="max-w-6xl mx-auto">
          <RevealOnScroll variant="fade">
            <h2 className="text-2xl sm:text-3xl font-bold text-center mb-12">
              دسته‌بندی <span className="text-accent">خدمات</span>
            </h2>
          </RevealOnScroll>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {SEED_CATEGORIES.map((cat, i) => (
              <RevealOnScroll
                key={cat.slug}
                variant="scale"
                delay={Math.min(i * 40, 400)}
              >
                <Link
                  href={`/services/${cat.slug}`}
                  className="block bg-surface border border-border rounded-3xl p-6 text-center card-lift
                    hover:border-border-light hover:bg-[#1c1c1f] group h-full"
                >
                  <span className="text-4xl block mb-3 transition-transform duration-300 group-hover:scale-110">
                    {cat.icon}
                  </span>
                  <h3 className="font-bold text-sm group-hover:text-accent transition-colors">
                    {cat.name}
                  </h3>
                  <p className="text-xs text-text-muted mt-1">
                    {cat.services.length} خدمت
                  </p>
                </Link>
              </RevealOnScroll>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-4 sm:px-6">
        <div className="max-w-3xl mx-auto text-center">
          <RevealOnScroll variant="scale">
            <div
              className="relative bg-gradient-to-br from-accent/20 to-accent/5 border border-accent/20
                rounded-3xl p-10 sm:p-16 overflow-hidden"
            >
              {/* Subtle animated ambience — same blue accent, nothing new */}
              <div className="absolute -top-16 -right-16 w-56 h-56 bg-accent/15 rounded-full blur-3xl" />
              <div className="absolute -bottom-16 -left-16 w-48 h-48 bg-accent/10 rounded-full blur-3xl" />

              <div className="relative">
                <h2 className="text-2xl sm:text-3xl font-bold mb-4">متخصص هستید؟</h2>
                <p className="text-text-secondary mb-8 max-w-lg mx-auto">
                  به خانواده کاریکسو بپیوندید، پروفایل حرفه‌ای خود را بسازید و درخواست‌های
                  مرتبط با تخصص خود را دریافت کنید.
                </p>
                <Link href="/register?role=specialist">
                  <Button size="lg" className="cta-shine">
                    ثبت‌نام متخصصین
                    <ArrowLeft size={18} className="mr-1" />
                  </Button>
                </Link>
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>

      <Footer />
    </div>
  );
}
