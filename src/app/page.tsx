"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, ArrowLeft, Star, ShieldCheck, Users, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { KarixoLogo } from "@/components/ui/KarixoLogo";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { HeroVisual } from "@/components/landing/HeroVisual";
import { RevealOnScroll } from "@/components/landing/RevealOnScroll";
import { CountUp } from "@/components/landing/CountUp";
import { SEED_CATEGORIES } from "@/db/seed";

interface FeaturedSpecialist {
  id: string;
  name: string;
  rating: string;
  reviews: number;
  jobs: number;
  bio: string;
  skill: string;
}

const DEFAULT_FEATURED: FeaturedSpecialist[] = [
  { id: "spc_001", name: "حسین رضایی", rating: "۴.۷", reviews: 128, jobs: 230, bio: "متخصص تعمیر و نصب کولر گازی و آبی", skill: "تاسیسات" },
  { id: "spc_002", name: "مهدی کریمی", rating: "۴.۹", reviews: 210, jobs: 560, bio: "خدمات نظافتی حرفه‌ای منزل و اداری", skill: "نظافت" },
  { id: "spc_004", name: "امیر حسینی", rating: "۴.۳", reviews: 95, jobs: 142, bio: "تعمیرات موبایل و لپ‌تاپ با گارانتی", skill: "دیجیتال" },
  { id: "spc_005", name: "سعید مرادی", rating: "۴.۲", reviews: 60, jobs: 45, bio: "نقاشی ساختمان و بازسازی با ضمانت", skill: "ساختمان" },
];

export default function HomePage() {
  const router = useRouter();
  const [searchValue, setSearchValue] = useState("");
  const [open, setOpen] = useState(false);
  const [featuredSpecialists, setFeaturedSpecialists] = useState<FeaturedSpecialist[]>(DEFAULT_FEATURED);
  const searchBarRef = useRef<HTMLDivElement>(null);

  // Featured specialists come from the public explore API (PostgreSQL-backed);
  // the static list is only the SSR/initial fallback.
  useEffect(() => {
    fetch("/api/explore/specialists")
      .then((r) => r.json())
      .then((d) => {
        if (!d.success || !d.data?.items?.length) return;
        setFeaturedSpecialists(
          d.data.items.map((s: { id: string; name: string; rating: number | null; totalReviews: number; completedJobs: number; bio: string | null; skills: string[] }) => ({
            id: s.id,
            name: s.name,
            rating: (s.rating ?? 0).toLocaleString("fa-IR", { maximumFractionDigits: 1 }),
            reviews: s.totalReviews,
            jobs: s.completedJobs,
            bio: s.bio ?? "",
            skill: s.skills?.[0] ?? "متخصص",
          }))
        );
      })
      .catch(() => undefined);
  }, []);

  // Public marketplace search — routes to /explore with the query.
  const goToExplore = (value: string) => {
    setOpen(false);
    router.push(
      (value.trim()
        ? `/explore?q=${encodeURIComponent(value.trim())}`
        : "/explore") as never
    );
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      goToExplore(searchValue);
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
              <div className="flex justify-center lg:justify-start mb-6">
                <span
                  className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10
                    pl-4 pr-2 py-1.5 text-sm font-medium text-accent"
                >
                  <KarixoLogo size={22} withWordmark={false} />
                  بازار هوشمند خدمات — کاریکسو
                </span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black leading-tight mb-6">
                هر کاری،
                <br />
                <span className="text-accent">متخصص خودش را دارد.</span>
              </h1>

              <p className="text-lg text-text-secondary max-w-2xl mx-auto lg:mx-0 mb-8 leading-relaxed">
                در کاریکسو خدمات مورد نیازتان را پیدا کنید، متخصص مناسب را انتخاب کنید
                و پروژه را امن انجام دهید.
              </p>

              {/* Primary + secondary CTAs */}
              <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 mb-8">
                <Link href="/explore" className="w-full sm:w-auto">
                  <Button size="lg" className="w-full sm:w-auto cta-shine">
                    مشاهده بازار خدمات
                    <ArrowLeft size={18} className="mr-1" aria-hidden="true" />
                  </Button>
                </Link>
                <Link href="/client/create-request" className="w-full sm:w-auto">
                  <Button size="lg" variant="outline" className="w-full sm:w-auto">
                    ثبت درخواست
                  </Button>
                </Link>
              </div>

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
                      setOpen(true);
                    }}
                    onFocus={() => setOpen(true)}
                    onKeyDown={handleSearchKeyDown}
                    role="searchbox"
                    aria-label="جستجوی عمومی بازار خدمات"
                    placeholder="جستجو در خدمات، متخصصین و درخواست‌ها..."
                    className="flex-1 bg-transparent py-3.5 text-sm text-text placeholder:text-text-faint outline-none"
                  />
                  <Button className="cta-shine ml-2 rounded-xl" size="sm" onClick={() => goToExplore(searchValue)}>
                    جستجو در بازار
                    <ArrowLeft size={16} className="mr-1" aria-hidden="true" />
                  </Button>
                </div>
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

      {/* How it Works */}
      <section className="py-20 px-4 sm:px-6 border-t border-surface">
        <div className="max-w-6xl mx-auto">
          <RevealOnScroll variant="fade">
            <h2 className="text-2xl sm:text-3xl font-bold text-center mb-4">
              چگونه <span className="text-accent">کاریکسو</span> کار می‌کند؟
            </h2>
            <p className="text-text-muted text-center mb-12 max-w-lg mx-auto">
              از نیاز تا انجام پروژه در چهار قدم ساده
            </p>
          </RevealOnScroll>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { step: "۱", title: "ثبت درخواست", desc: "نیاز خود را به‌صورت رایگان در بازار کاریکسو ثبت کنید", icon: "📝" },
              { step: "۲", title: "دریافت پیشنهاد", desc: "متخصصین برای درخواست شما پیشنهاد قیمت و زمان ارسال می‌کنند", icon: "💬" },
              { step: "۳", title: "انتخاب متخصص", desc: "پیشنهادها را مقایسه کنید و بهترین را انتخاب کنید", icon: "⭐" },
              { step: "۴", title: "انجام پروژه", desc: "پرداخت امن در صندوق امانت و انجام کار با ضمانت", icon: "✅" },
            ].map((item, i) => (
              <RevealOnScroll key={item.title} variant="slideUp" delay={i * 100}>
                <div className="relative bg-surface border border-border rounded-3xl p-6 h-full">
                  <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-xl mb-4">
                    {item.icon}
                  </div>
                  <div className="absolute top-4 left-4 w-8 h-8 rounded-full bg-bg border border-border flex items-center justify-center text-xs font-bold text-accent">
                    {item.step}
                  </div>
                  <h3 className="font-bold mb-2">{item.title}</h3>
                  <p className="text-sm text-text-secondary leading-relaxed">{item.desc}</p>
                  {i < 3 && (
                    <span className="hidden lg:block absolute -left-4 top-1/2 text-text-faint" aria-hidden="true">←</span>
                  )}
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

      {/* Featured Specialists */}
      <section className="py-20 px-4 sm:px-6 bg-bg">
        <div className="max-w-6xl mx-auto">
          <RevealOnScroll variant="fade">
            <div className="flex items-center justify-between mb-12">
              <h2 className="text-2xl sm:text-3xl font-bold">
                متخصص‌های <span className="text-accent">برتر</span>
              </h2>
              <Link href="/explore" className="text-sm text-accent hover:underline shrink-0 mr-4">
                مشاهده همه در بازار ←
              </Link>
            </div>
          </RevealOnScroll>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {featuredSpecialists.map((sp) => (
              <Link
                key={sp.id}
                href={`/specialists/${sp.id}`}
                className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-12 h-12 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold shrink-0">
                    {sp.name[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{sp.name}</div>
                    <div className="flex items-center gap-1 text-xs text-text-muted">
                      <Star size={11} className="fill-warning text-warning" aria-hidden="true" />
                      {sp.rating}
                      <span>({sp.reviews} نظر)</span>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-text-muted line-clamp-2 mb-3">{sp.bio}</p>
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span>{sp.jobs.toLocaleString("fa-IR")} پروژه</span>
                  <span className="text-success">{sp.skill}</span>
                </div>
              </Link>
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
                  پروژههای جدید پیدا کنید، پیشنهاد بدهید و با ضمانت کاریکسو
                  درآمد حرفهای داشته باشید.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <Link href="/explore">
                    <Button size="lg" variant="outline">
                      مشاهده بازار خدمات
                    </Button>
                  </Link>
                  <Link href="/register?role=specialist">
                    <Button size="lg" className="cta-shine">
                      ورود متخصصین
                      <ArrowLeft size={18} className="mr-1" aria-hidden="true" />
                    </Button>
                  </Link>
                </div>
              </div>
            </div>
          </RevealOnScroll>
        </div>
      </section>

      <Footer />
    </div>
  );
}
