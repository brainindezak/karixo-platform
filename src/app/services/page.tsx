import Link from "next/link";
import type { Metadata } from "next";
import { ChevronLeft, Layers, Sparkles } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { SEED_CATEGORIES } from "@/db/seed";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: "همه دسته‌بندی‌های خدمات | کاریکسو",
  description: "لیست کامل دسته‌بندی‌های خدمات کاریکسو — از تاسیسات و نظافت تا خدمات دیجیتال، خودرو، زیبایی و آموزش با پرداخت امن و متخصصین احراز شده.",
  alternates: { canonical: `${baseUrl}/services` },
  openGraph: {
    title: "همه دسته‌بندی‌های خدمات کاریکسو",
    description: "بیش از ۳۰۰ خدمت تخصصی در سراسر ایران با ضمانت پرداخت در صندوق امانت کاریکسو",
    url: `${baseUrl}/services`,
    type: "website",
  },
  robots: { index: true, follow: true },
};

export default function ServicesListPage() {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
      { "@type": "ListItem", position: 2, name: "خدمات", item: `${baseUrl}/services` },
    ],
  };

  const totalServicesCount = SEED_CATEGORIES.reduce((sum, c) => sum + c.services.length, 0);

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <Navbar />

      {/* Header Section */}
      <section className="relative border-b border-zinc-800/80 bg-gradient-to-b from-blue-950/20 to-transparent py-14 overflow-hidden">
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <nav aria-label="breadcrumb" className="flex items-center gap-2 text-xs font-mono text-zinc-400 mb-4">
            <Link href="/" className="hover:text-white transition-colors">خانه</Link>
            <span>/</span>
            <span className="text-blue-400">دسته‌بندی خدمات</span>
          </nav>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-mono text-blue-400 mb-4">
            <Layers size={14} />
            <span>CATEGORIES DIRECTORY // فهرست جامع خدمات</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white mb-3">
            دسته‌بندی‌های خدمات کاریکسو
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 max-w-2xl leading-relaxed">
            بیش از {totalServicesCount.toLocaleString("fa-IR")} خدمت تخصصی در قالب{" "}
            {SEED_CATEGORIES.length.toLocaleString("fa-IR")} دسته‌بندی با پشتیبانی از متخصصان تایید شده در سراسر کشور.
          </p>
        </div>
      </section>

      {/* Categories Grid */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-12 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {SEED_CATEGORIES.map((cat) => (
            <div
              key={cat.slug}
              className="bg-zinc-900/60 border border-zinc-800/80 hover:border-blue-500/40 rounded-3xl p-6 transition-all duration-300 card-lift"
            >
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800/60">
                <div className="flex items-center gap-3">
                  <span className="text-3xl" aria-hidden="true">{cat.icon}</span>
                  <div>
                    <h2 className="font-bold text-lg text-white">{cat.name}</h2>
                    <p className="text-xs font-mono text-zinc-400">{cat.services.length} زیرخدمت فعال</p>
                  </div>
                </div>
                <Link
                  href={`/services/${cat.slug}`}
                  className="text-xs font-mono text-blue-400 hover:text-blue-300 flex items-center gap-1 bg-blue-500/10 hover:bg-blue-500/20 px-3 py-1.5 rounded-xl border border-blue-500/20 transition-all"
                >
                  مشاهده صفحه
                  <ChevronLeft size={14} aria-hidden="true" />
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {cat.services.map((service) => (
                  <Link
                    key={service}
                    href={`/client/create-request?category=${cat.slug}&service=${encodeURIComponent(service)}`}
                    className="px-3 py-2 bg-zinc-950/60 border border-zinc-800/80 rounded-xl text-xs text-zinc-300 hover:border-blue-500/40 hover:text-white hover:bg-zinc-900 transition-all truncate"
                    title={service}
                  >
                    {service}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </main>

      <Footer />
    </div>
  );
}
