import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  ArrowRight,
  ChevronLeft,
  MapPin,
  Clock,
  Star,
  ShieldCheck,
  Briefcase,
  Layers,
  CheckCircle2,
  Coins,
} from "lucide-react";
import { and, desc, eq, exists, inArray, notInArray, sql } from "drizzle-orm";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Badge } from "@/components/ui/Badge";
import { db } from "@/db";
import { requests, cities, specialistProfiles, specialistServices, users, reviews } from "@/db/schema";
import { CATEGORIES, getSubcategorySpecialties, serviceIdsForCategorySlug } from "@/db/taxonomy";
import { DEVELOPMENT_ONLY_REQUEST_IDS, DEVELOPMENT_ONLY_USER_IDS } from "@/core/dev/testData";
import { PUBLIC_SPECIALIST_CONDITIONS } from "@/services/search/specialistSearch";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export async function generateStaticParams() {
  return CATEGORIES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = CATEGORIES.find((c) => c.slug === slug);
  if (!category) return { title: "دسته یافت نشد | کاریکسو", robots: { index: false, follow: false } };

  const allSpecialties = category.subcategories.flatMap((s) => getSubcategorySpecialties(s));
  const sampleSpecialties = allSpecialties.slice(0, 6).map((s) => s.name).join("، ");
  const title = `خدمات ${category.name} | سفارش آنلاین با پرداخت محافظت‌شده کاریکسو`;
  const description = `لیست کامل خدمات ${category.name} در کاریکسو شامل ${sampleSpecialties} و ${allSpecialties.length} خدمت تخصصی دیگر با قرارداد شفاف، پرداخت قابل پیگیری و پروفایل‌های احراز هویت‌شده.`;
  const url = `${baseUrl}/services/${category.slug}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      siteName: "کاریکسو",
      locale: "fa_IR",
      images: [{ url: "/brand/logo/icon-512x512.png", width: 512, height: 512, alt: category.name }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/brand/logo/icon-512x512.png"],
    },
    robots: { index: true, follow: true },
  };
}

// Statically generated with hourly ISR: the related open-requests / top
// specialists refresh without a redeploy, but crawlers get fast cached HTML
// (removes the previous force-dynamic ↔ generateStaticParams contradiction).
export const revalidate = 3600;

export default async function ServiceCategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const category = CATEGORIES.find((c) => c.slug === slug);
  if (!category) notFound();

  const allSpecialties = category.subcategories.flatMap((s) => getSubcategorySpecialties(s));

  let relatedRequestRows: Array<{
    id: string;
    title: string;
    cityName: string | null;
    budgetMin: string | null;
    budgetMax: string | null;
    isUrgent: boolean;
    offerCount: number;
    createdAt: Date;
  }> = [];

  let relatedSpecialistRows: Array<{
    id: string;
    firstName: string | null;
    lastName: string | null;
    rating: number | null;
    totalReviews: number;
    completedJobs: number;
    skills: string[];
  }> = [];

  try {
    relatedRequestRows = await db
      .select({
        id: requests.id,
        title: requests.title,
        cityName: cities.name,
        budgetMin: requests.budgetMin,
        budgetMax: requests.budgetMax,
        isUrgent: requests.isUrgent,
        offerCount: requests.offerCount,
        createdAt: requests.createdAt,
      })
      .from(requests)
      .leftJoin(cities, eq(requests.cityId, cities.id))
      .where(
        and(
          eq(requests.categoryId, slug),
          inArray(requests.status, ["waiting_for_offers", "offers_received"]),
          notInArray(requests.id, [...DEVELOPMENT_ONLY_REQUEST_IDS]),
          notInArray(requests.userId, [...DEVELOPMENT_ONLY_USER_IDS])
        )
      )
      .orderBy(desc(requests.createdAt))
      .limit(6);

    const categoryServiceIds = serviceIdsForCategorySlug(slug);
    if (categoryServiceIds.length > 0) {
      const categorySpecialistConditions = [
        ...PUBLIC_SPECIALIST_CONDITIONS,
        exists(
          db.select({ id: specialistServices.id })
            .from(specialistServices)
            .where(and(
              eq(specialistServices.specialistId, specialistProfiles.id),
              eq(specialistServices.isActive, true),
              inArray(specialistServices.serviceId, categoryServiceIds)
            ))
        ),
      ];

      relatedSpecialistRows = await db
        .select({
          id: specialistProfiles.id,
          firstName: users.firstName,
          lastName: users.lastName,
          rating: sql<number | null>`(
            select avg(${reviews.rating})
            from ${reviews}
            where ${reviews.specialistId} = ${specialistProfiles.id}
              and ${reviews.isReported} = false
          )`.mapWith((value) => value == null ? null : Number(value)),
          totalReviews: sql<number>`(
            select count(*)
            from ${reviews}
            where ${reviews.specialistId} = ${specialistProfiles.id}
              and ${reviews.isReported} = false
          )`.mapWith(Number),
          completedJobs: specialistProfiles.completedJobs,
          skills: specialistProfiles.skills,
        })
        .from(specialistProfiles)
        .innerJoin(users, eq(specialistProfiles.userId, users.id))
        .where(and(...categorySpecialistConditions))
        .orderBy(
          sql`coalesce((
            select avg(${reviews.rating})
            from ${reviews}
            where ${reviews.specialistId} = ${specialistProfiles.id}
              and ${reviews.isReported} = false
          ), 0) desc`,
          desc(specialistProfiles.completedJobs)
        )
        .limit(4);
    }
  } catch {
    // Build fallback when DB is not ready
  }

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "خانه", item: baseUrl },
      { "@type": "ListItem", position: 2, name: "خدمات", item: `${baseUrl}/services` },
      { "@type": "ListItem", position: 3, name: category.name, item: `${baseUrl}/services/${category.slug}` },
    ],
  };

  const serviceJsonLd = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: category.name,
    description: `خدمات ${category.name} در کاریکسو با ${allSpecialties.length} زیرخدمت تخصصی`,
    provider: {
      "@type": "Organization",
      name: "کاریکسو",
      url: baseUrl,
    },
    areaServed: { "@type": "Country", name: "Iran" },
    serviceType: category.name,
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#050507] text-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceJsonLd) }} />
      <Navbar />

      {/* Header */}
      <section className="relative border-b border-zinc-800/80 bg-gradient-to-b from-blue-950/20 via-[#050507] to-transparent py-14 overflow-hidden">
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-6xl mx-auto px-4 sm:px-6 relative z-10">
          <nav aria-label="breadcrumb" className="flex items-center gap-2 text-xs text-zinc-400 mb-6 font-medium">
            <Link href="/" className="hover:text-white transition-colors">خانه</Link>
            <span>/</span>
            <Link href="/services" className="hover:text-white transition-colors">دسته‌بندی خدمات</Link>
            <span>/</span>
            <span className="text-blue-400 font-bold">{category.name}</span>
          </nav>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-3xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-4xl shadow-xl shrink-0">
                {category.icon}
              </div>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-2xl sm:text-4xl font-black text-white">{category.name}</h1>
                  {category.nameEn && (
                    <span className="text-xs text-zinc-400 font-medium">{category.nameEn}</span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                  {category.subcategories.length} زیرشاخه • {allSpecialties.length.toLocaleString("fa-IR")} تخصص فعال در بازار کاریکسو
                </p>
              </div>
            </div>

            <Link
              href={`/client/create-request?category=${category.slug}`}
              className="px-5 py-3 bg-blue-600 hover:bg-blue-500 rounded-2xl text-xs font-bold text-white shadow-lg shadow-blue-600/25 transition-all shrink-0"
            >
              ثبت سفارش در {category.name}
            </Link>
          </div>
        </div>
      </section>

      {/* Subcategories and Specialties */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-12 space-y-10">
        <div className="space-y-8">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-black text-white flex items-center gap-2">
              <Layers size={20} className="text-blue-400" />
              <span>زیرشاخه‌ها و تخصص‌های {category.name}</span>
            </h2>
            <span className="text-xs text-zinc-400">{allSpecialties.length.toLocaleString("fa-IR")} خدمت قابل سفارش</span>
          </div>

          <div className="space-y-6">
            {category.subcategories.map((sub) => {
              const subSpecialties = getSubcategorySpecialties(sub);
              const groups = sub.services ?? [];
              return (
                <div
                  key={sub.slug}
                  id={sub.slug}
                  className="bg-zinc-900/50 border border-zinc-800/80 rounded-3xl p-6 transition-all hover:border-zinc-700 scroll-mt-24"
                >
                  <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800/60">
                    <div>
                      <h3 className="font-bold text-base text-white">{sub.name}</h3>
                      {sub.keywords && sub.keywords.length > 0 && (
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          کلمات مرتبط: {sub.keywords.slice(0, 4).join("، ")}
                        </p>
                      )}
                    </div>
                    <span className="text-xs font-medium text-blue-400 bg-blue-500/10 px-3 py-1 rounded-xl border border-blue-500/20">
                      {subSpecialties.length} تخصص
                    </span>
                  </div>

                  {groups.length > 0 ? (
                    <div className="space-y-5">
                      {groups.map((group) => (
                        <div key={group.slug}>
                          <div className="flex items-center gap-2 mb-3">
                            <span className="text-xs font-bold text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/20">
                              {group.name}
                            </span>
                            <span className="text-[10px] text-zinc-500">{group.specialties.length} خدمت</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {group.specialties.map((sp) => (
                              <Link
                                key={sp.slug}
                                href={`/service/${sp.slug}`}
                                className="bg-zinc-950/70 border border-zinc-800/80 hover:border-blue-500/50 hover:bg-zinc-900/90 rounded-2xl p-4 transition-all group flex flex-col justify-between"
                              >
                                <div>
                                  <div className="flex items-center justify-between mb-1.5">
                                    <h4 className="font-bold text-sm text-zinc-200 group-hover:text-blue-400 transition-colors">
                                      {sp.name}
                                    </h4>
                                    <ChevronLeft size={14} className="text-zinc-500 group-hover:text-blue-400 transition-colors" />
                                  </div>
                                  {sp.keywords && sp.keywords.length > 0 && (
                                    <p className="text-[10px] text-zinc-400 line-clamp-1">
                                      {sp.keywords.slice(0, 3).join(" • ")}
                                    </p>
                                  )}
                                </div>

                                <div className="mt-3 pt-2.5 border-t border-zinc-900 flex items-center justify-between text-[11px]">
                                  <span className="text-emerald-400 flex items-center gap-1">
                                    <CheckCircle2 size={12} />
                                    پرداخت محافظت‌شده
                                  </span>
                                  <span className="text-blue-400 font-bold group-hover:underline">مشاهده متخصصان ←</span>
                                </div>
                              </Link>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {subSpecialties.map((sp) => (
                        <Link
                          key={sp.slug}
                          href={`/service/${sp.slug}`}
                          className="bg-zinc-950/70 border border-zinc-800/80 hover:border-blue-500/50 hover:bg-zinc-900/90 rounded-2xl p-4 transition-all group flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-center justify-between mb-1.5">
                              <h4 className="font-bold text-sm text-zinc-200 group-hover:text-blue-400 transition-colors">
                                {sp.name}
                              </h4>
                              <ChevronLeft size={14} className="text-zinc-500 group-hover:text-blue-400 transition-colors" />
                            </div>
                            {sp.keywords && sp.keywords.length > 0 && (
                              <p className="text-[10px] text-zinc-400 line-clamp-1">
                                {sp.keywords.slice(0, 3).join(" • ")}
                              </p>
                            )}
                          </div>

                          <div className="mt-3 pt-2.5 border-t border-zinc-900 flex items-center justify-between text-[11px]">
                            <span className="text-emerald-400 flex items-center gap-1">
                              <CheckCircle2 size={12} />
                              پرداخت محافظت‌شده
                            </span>
                            <span className="text-blue-400 font-bold group-hover:underline">مشاهده متخصصان ←</span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Related Open Requests */}
        {relatedRequestRows.length > 0 && (
          <section className="space-y-4 pt-6 border-t border-zinc-800/80">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">درخواست‌های باز کارفرمایان در {category.name}</h2>
              <Link href={`/explore?category=${category.slug}`} className="text-xs font-bold text-blue-400 hover:underline">
                مشاهده همه در بازار ←
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {relatedRequestRows.map((r) => (
                <Link
                  key={r.id}
                  href={`/requests/${r.id}`}
                  className="bg-zinc-900/50 border border-zinc-800/80 hover:border-zinc-700 rounded-2xl p-4 transition-all flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="font-bold text-xs sm:text-sm text-white truncate">{r.title}</h4>
                      {r.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                      {r.cityName && (
                        <span className="flex items-center gap-1">
                          <MapPin size={11} />
                          {r.cityName}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Clock size={11} />
                        {formatRelativeTime(r.createdAt)}
                      </span>
                      <span>{r.offerCount} پیشنهاد</span>
                    </div>
                  </div>
                  <div className="shrink-0 text-left">
                    <div className="text-xs font-bold text-blue-400">
                      {r.budgetMin ? formatToman(Number(r.budgetMin)) : "توافقی"}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Verified Specialists */}
        {relatedSpecialistRows.length > 0 && (
          <section className="space-y-4 pt-6 border-t border-zinc-800/80">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">متخصصان فعال {category.name}</h2>
              <Link href={`/specialists?category=${category.slug}`} className="text-xs font-bold text-blue-400 hover:underline">
                مشاهده همه متخصصین ←
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {relatedSpecialistRows.map((sp) => (
                <Link
                  key={sp.id}
                  href={`/specialists/${sp.id}`}
                  className="bg-zinc-900/50 border border-zinc-800/80 hover:border-blue-500/40 rounded-2xl p-4 transition-all"
                >
                  <div className="flex items-center gap-3 mb-2.5">
                    <div className="w-10 h-10 rounded-full bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold text-sm">
                      {sp.firstName?.[0] || "م"}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-white truncate">{sp.firstName} {sp.lastName}</div>
                      <div className="flex items-center gap-1 text-[11px] text-amber-400">
                        {sp.totalReviews > 0 && sp.rating !== null ? (
                          <>
                            <Star size={11} className="fill-amber-400" />
                            <span>{sp.rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 })} ({sp.totalReviews.toLocaleString("fa-IR")} نظر)</span>
                          </>
                        ) : (
                          <span className="text-zinc-400">هنوز نظری ثبت نشده</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-zinc-800 text-[10px] text-zinc-400">
                    <span>{sp.completedJobs} پروژه موفق</span>
                    <span className="text-emerald-400 flex items-center gap-0.5">
                      <ShieldCheck size={11} />
                      تایید شده
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
