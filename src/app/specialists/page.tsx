// ─── /specialists — Server Component Shell ─────────────────────────────────
// The interactive specialist directory (search, filters, paginated list) is a
// client component (`SpecialistsPageClient`) because it depends on
// `useSearchParams` + fetch. To make the page meaningful for crawlers AND for
// users who land with JavaScript disabled, this server component renders the
// H1, intro paragraph, and an indexable category quick-nav BEFORE the client
// island. The client island overlays the search/list UI on top of the static
// server-rendered shell — the H1 is only ever present once in the DOM.

import { PageSeo } from "@/components/seo/PageSeo";
import { publicPages } from "@/services/seo/publicPages";
import { Suspense } from "react";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import SpecialistsPageClient from "@/components/specialists/SpecialistsPageClient";
import { CATEGORIES } from "@/db/taxonomy";

export default function SpecialistsPage() {
  return (
    <div className="min-h-screen flex flex-col bg-bg">
      <Navbar />
      <PageSeo page={publicPages.specialists} crumbs={[publicPages.specialists]} />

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
            </div>
          </div>

          {/* Indexable category quick-nav — useful for crawlers AND for users
              who land with JS disabled. Each link goes to the canonical
              /services/[slug] page, strengthening the topical cluster. */}
          <nav aria-label="دسته‌بندی متخصصین" className="mt-6">
            <ul className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/services/${c.slug}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs bg-surface border border-border text-text-secondary hover:border-accent hover:text-accent transition-colors"
                  >
                    {c.icon && <span aria-hidden="true">{c.icon}</span>}
                    <span>{c.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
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

      <Footer />
    </div>
  );
}
