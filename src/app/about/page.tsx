import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, Users, Star, TrendingUp, Building2, CheckCircle2, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: { absolute: "درباره کاریکسو | بازار آنلاین خدمات ایران" },
  description: "درباره کاریکسو، پلتفرم حرفه‌ای ارتباط مشتریان و متخصصین در ایران — پروفایل‌های احراز هویت‌شده و جزئیات مالی قابل پیگیری.",
  alternates: { canonical: `${baseUrl}/about` },
  openGraph: {
    title: "درباره کاریکسو",
    description: "کاریکسو — بازار آنلاین خدمات با پرداخت امن و متخصصین تایید شده",
    url: `${baseUrl}/about`,
    type: "website",
  },
  robots: { index: true, follow: true },
};

export default function AboutPage() {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
      { "@type": "ListItem", position: 2, name: "درباره ما", item: `${baseUrl}/about` },
    ],
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <Navbar />

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-zinc-800/80 bg-gradient-to-b from-blue-950/20 to-transparent py-20">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-72 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-bold text-blue-400 mb-6">
            <Building2 size={14} />
            <span>درباره کاریکسو</span>
          </div>

          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black mb-6 tracking-tight text-white leading-tight">
            داستان ما در ساخت <br />
            <span className="bg-gradient-to-l from-blue-400 via-cyan-300 to-white bg-clip-text text-transparent">
              شفاف‌ترین و امن‌ترین بازار خدمات
            </span>
          </h1>

          <p className="text-base sm:text-lg text-zinc-400 leading-relaxed max-w-2xl mx-auto">
            کاریکسو با هدف پایان دادن به بی‌اعتمادی، نوسان‌های نامشخص قیمت و عدم تضمین کیفیت در بازار سنتی خدمات ایران متولد شد.
          </p>
        </div>
      </section>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-16 flex-1 w-full space-y-12">
        {/* Metric Badges */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { icon: Users, value: "۳۱", label: "استان تحت پوشش" },
            { icon: ShieldCheck, value: "۱۰۰٪", label: "پیگیری مالی معامله" },
            { icon: Star, value: "۵.۰", label: "هدف رضایت کاربران" },
            { icon: TrendingUp, value: "۲۴/۷", label: "پشتیبانی آنلاین" },
          ].map((s, i) => (
            <div
              key={i}
              className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 text-center card-lift group hover:border-blue-500/40"
            >
              <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 mb-3 group-hover:scale-110 transition-transform">
                <s.icon size={22} />
              </div>
              <div className="text-2xl sm:text-3xl font-black text-white mb-1">{s.value}</div>
              <div className="text-xs text-zinc-400 font-medium">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Mission Card */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 sm:p-10 relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/5 rounded-full blur-2xl pointer-events-none" />
          <h2 className="text-xl sm:text-2xl font-bold text-white mb-4 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-400" />
            ماموریت و چشم‌انداز کاریکسو
          </h2>
          <p className="text-sm sm:text-base text-zinc-300 leading-relaxed">
            ما در کاریکسو باور داریم که شایسته‌ترین متخصصین کشور باید بتوانند بدون واسطه‌های غیرضروری و با تکیه بر مهارت و اعتبار واقعی خود سفارش کار دریافت کنند. همزمان، کارفرمایان باید بتوانند پرداخت، قرارداد و وضعیت مالی معامله را در بستری شفاف و قابل پیگیری پیش ببرند.
          </p>
        </div>

        {/* Core Pillars */}
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 sm:p-10">
          <h2 className="text-xl sm:text-2xl font-bold text-white mb-6 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            ارزش‌های بنیادین کاریکسو
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { title: "پرداخت محافظت‌شده", desc: "پرداخت از درگاه معتبر ثبت می‌شود و کارمزد، بازگشت وجه و تسویه طبق سیاست قرارداد پیگیری می‌گردد." },
              { title: "احراز هویت جامع متخصصان", desc: "تطبیق کد ملی، شماره شبا، مدارک فنی و سوابق کاری کلیه ارائه‌دهندگان خدمات." },
              { title: "نظرات و امتیازهای واقعی", desc: "تنها کاربرانی که پروژه واقعی ثبت و پرداخت کرده‌اند حق امتیازدهی دارند." },
              { title: "حل اختلاف منصفانه", desc: "تیم داوری و پشتیبانی تخصصی در صورت بروز هرگونه مغایرت سریعاً ورود می‌کند." },
            ].map((pillar, i) => (
              <div key={i} className="bg-zinc-950/60 border border-zinc-800/80 rounded-2xl p-4 flex items-start gap-3">
                <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-bold text-sm text-white mb-1">{pillar.title}</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">{pillar.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CTA Banner */}
        <div className="text-center pt-6">
          <Link href="/explore">
            <Button size="lg" className="cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-2xl px-8 shadow-xl shadow-blue-600/30">
              مشاهده بازار و ثبت رایگان سفارش
              <ArrowLeft size={18} className="mr-2" />
            </Button>
          </Link>
        </div>
      </main>

      <Footer />
    </div>
  );
}
