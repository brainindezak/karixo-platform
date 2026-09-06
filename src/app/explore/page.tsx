// ─── /explore — Server Component Shell ─────────────────────────────────────
// The interactive marketplace (search, filters, request/specialist lists) is
// a client component (`ExplorePageClient`) because it depends on
// `useSearchParams` + fetch. To make the page meaningful for crawlers AND
// for users who land with JavaScript disabled, this server component
// renders the page H1, intro paragraph, and an indexable category directory
// BEFORE the client island. The client island overlays the search/list UI on
// top of the static server-rendered shell — the H1 is only ever present once
// in the DOM.
//
// Why an indexable category directory?
//   - The page has indexable metadata in the layout.
//   - If JS bails out, the H1 + intro + category links are still useful.
//   - Internal links strengthen the /services/[slug] pages.

import { Suspense } from "react";
import Link from "next/link";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import ExplorePageClient from "@/components/explore/ExplorePageClient";
import { CATEGORIES } from "@/db/taxonomy";

export default function ExplorePage() {
  return (
    <div className="min-h-screen flex flex-col bg-bg">
      <Navbar />

      <section className="border-b border-border bg-gradient-to-b from-accent/10 to-transparent">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
          <h1 className="text-3xl sm:text-4xl font-black text-center mb-3">
            بازار خدمات <span className="text-accent">کاریکسو</span>
          </h1>
          <p className="text-center text-text-secondary mb-8 max-w-2xl mx-auto">
            بازار آنلاین خدمات کاریکسو — درخواست‌های واقعی مشتریان، متخصصین
            احراز هویت‌شده، و فرصت‌های شغلی برای متخصصین. پوشش ۳۱ استان ایران
            و بیش از ۲۵ دسته خدماتی از تعمیرات و نظافت تا آموزش و مشاوره.
          </p>

          {/* Indexable category directory — useful for crawlers AND for users
              who land with JS disabled. Each link goes to the canonical
              /services/[slug] page, strengthening the topical cluster. */}
          <nav
            aria-label="دسته‌بندی خدمات"
            className="max-w-5xl mx-auto"
          >
            <ul className="flex flex-wrap justify-center gap-2">
              {CATEGORIES.map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/services/${c.slug}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm bg-surface border border-border text-text-secondary hover:border-accent hover:text-accent transition-colors"
                  >
                    {c.icon && <span aria-hidden="true">{c.icon}</span>}
                    <span>{c.name}</span>
                    <span className="text-[10px] text-text-faint">
                      ({c.subcategories.length} زیرشاخه)
                    </span>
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
            <p className="text-center text-text-muted">در حال بارگذاری بازار خدمات…</p>
          </div>
        }
      >
        <ExplorePageClient />
      </Suspense>

      <Footer />
    </div>
  );
}
