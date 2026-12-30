// ─── /specialists — authenticated customer marketplace ─────────────────────
// This page performs database-backed customer-role authorization before the
// shell or its interactive directory is rendered, and stays out of the index.
// Public profiles live under [id] and are gated there, not here.

import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Scale } from "lucide-react";
import SpecialistsPageClient from "@/components/specialists/SpecialistsPageClient";
import { getPublicCatalogTree } from "@/services/catalog/publicCatalogCache";
import { requireServerPageRole } from "@/app/api/_lib/page-guard";

export const metadata: Metadata = {
  title: { absolute: "متخصصان | کاریکسو" },
  description: "بازار متخصصان کاریکسو — ویژه مشتریان واردشده",
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

// The root nonce CSP keeps HTML request-rendered. The public catalog projection
// has its own cache; keeping CSP and HTML nonces aligned takes precedence over ISR.

export default async function SpecialistsPage() {
  await requireServerPageRole(["client"]);
  let categories: { slug: string; name: string; icon: string | null; subcategoryCount: number }[] = [];
  try {
    const tree = await getPublicCatalogTree();
    categories = tree.categories.map((c) => ({
      slug: c.slug,
      name: c.name,
      icon: c.icon,
      subcategoryCount: c.subcategories.length,
    }));
  } catch {
    // Keep the page usable if the catalog database is temporarily unavailable.
  }
  return (
    <div className="min-h-screen flex flex-col bg-bg">
      <Navbar />

      <section className="border-b border-border bg-gradient-to-b from-accent/10 to-transparent">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div>
              <h1 className="text-3xl sm:text-4xl font-black mb-3">
                متخصصین <span className="text-accent">کاریکسو</span>
                <span className="mr-3 inline-flex items-center rounded-full bg-accent/15 border border-accent/20 px-3 py-1 text-xs font-bold text-accent align-middle">
                  بازار مشتری
                </span>
              </h1>
              <p className="text-text-secondary text-sm sm:text-base max-w-2xl leading-relaxed">
                فهرست متخصصان احراز هویت‌شدهٔ در دسترس — جستجو بر اساس مهارت، استان،
                شهر، امتیاز، تجربه و قیمت. پروفایل‌های نمایش‌داده‌شده باید معیارهای
                عمومی فعال‌بودن و تأیید هویت را داشته باشند.
              </p>
              <div className="mt-5">
                <Link
                  href="/specialists/compare"
                  className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-4 py-2.5 text-sm font-bold text-accent transition-colors hover:bg-accent/20"
                >
                  <Scale size={16} aria-hidden="true" />
                  مقایسهٔ هوشمند متخصصان
                  <span className="text-xs font-normal text-text-secondary">
                    انتخاب تا ۳ متخصص و مقایسهٔ امتیاز، تجربه و قیمت
                  </span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Suspense
        fallback={
          <div className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-10">
            <p className="text-center text-text-muted">در حال بارگذاری فهرست متخصصین…</p>
          </div>
        }
      >
        <SpecialistsPageClient />
      </Suspense>

      {/* Indexable category quick-nav — useful for crawlers AND for users.
          Categories live AFTER the marketplace so the search/list section
          opens the page; each link goes to the canonical /services/[slug] page. */}
      <section
        id="specialist-categories"
        aria-labelledby="specialist-categories-heading"
        className="border-t border-border bg-surface/40"
      >
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 py-10 sm:py-12">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-6">
            <div>
              <h2 id="specialist-categories-heading" className="text-xl sm:text-2xl font-black">
                دسته‌بندی خدمات
              </h2>
              <p className="mt-1 text-sm text-text-secondary">
                دسته موردنظرتان را انتخاب کنید و خدمات تخصصی هر حوزه را ببینید.
              </p>
            </div>
            <Link href="/services" className="text-sm text-accent hover:underline shrink-0">
              مشاهده همه خدمات ←
            </Link>
          </div>

          <nav aria-label="دسته‌بندی خدمات">
            <ul className="flex flex-wrap gap-2.5">
              {categories.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/services/${c.slug}`}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm bg-bg border border-border text-text-secondary hover:border-accent/60 hover:text-accent transition-colors"
                  >
                    {c.icon && <span aria-hidden="true">{c.icon}</span>}
                    <span>{c.name}</span>
                    <span className="text-[10px] text-text-faint">
                      {c.subcategoryCount.toLocaleString("fa-IR")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>

      <Footer />
    </div>
  );
}
