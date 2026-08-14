import Link from "next/link";
import type { Metadata } from "next";
import { ChevronLeft } from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { SEED_CATEGORIES } from "@/db/seed";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const metadata: Metadata = {
  title: "همه خدمات | کاریکسو",
  description: "لیست کامل خدمات کاریکسو در ۲۰ دسته‌بندی — از تاسیسات و نظافت تا خدمات دیجیتال، خودرو، زیبایی و آموزش. پرداخت امن و متخصصین تایید شده.",
  alternates: { canonical: `${baseUrl}/services` },
  openGraph: {
    title: "همه خدمات کاریکسو",
    description: "بیش از ۳۰۰ خدمت در ۲۰ دسته‌بندی — تاسیسات، نظافت، ساختمان، دیجیتال، خودرو و بیشتر",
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

  return (
    <div className="min-h-screen flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <Navbar />

      <section className="border-b border-surface bg-gradient-to-b from-accent/5 to-transparent">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
          <nav aria-label="breadcrumb" className="flex items-center gap-2 text-xs text-text-muted mb-4">
            <Link href="/" className="hover:text-text">خانه</Link>
            <span>/</span>
            <span className="text-text">خدمات</span>
          </nav>
          <h1 className="text-3xl font-black mb-3">همه خدمات کاریکسو</h1>
          <p className="text-text-secondary">
            {SEED_CATEGORIES.reduce((sum, c) => sum + c.services.length, 0).toLocaleString("fa-IR")} خدمت در{" "}
            {SEED_CATEGORIES.length.toLocaleString("fa-IR")} دسته‌بندی — پوشش ۳۱ استان ایران
          </p>
        </div>
      </section>

      <section className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-12 space-y-8">
        {SEED_CATEGORIES.map((cat) => (
          <div key={cat.slug} className="bg-surface border border-border rounded-3xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <span className="text-3xl" aria-hidden="true">{cat.icon}</span>
                <div>
                  <h2 className="font-bold text-lg">{cat.name}</h2>
                  <p className="text-xs text-text-muted">{cat.services.length} خدمت</p>
                </div>
              </div>
              <Link
                href={`/services/${cat.slug}` as any}
                className="text-sm text-accent hover:underline flex items-center gap-1"
              >
                مشاهده کامل
                <ChevronLeft size={14} aria-hidden="true" />
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {cat.services.map((service) => (
                <Link
                  key={service}
                  href={`/client/create-request?category=${cat.slug}&service=${encodeURIComponent(service)}`}
                  className="px-3 py-2 bg-bg border border-border rounded-xl text-xs hover:border-accent/40 hover:text-accent transition-all"
                >
                  {service}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </section>

      <Footer />
    </div>
  );
}
