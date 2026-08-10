import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ChevronLeft, MapPin, Clock, Star, ShieldCheck, Briefcase } from "lucide-react";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Badge } from "@/components/ui/Badge";
import { db } from "@/db";
import { requests, offers, categories, provinces, cities, specialistProfiles, users } from "@/db/schema";
import { SEED_CATEGORIES } from "@/db/seed";
import { formatRelativeTime } from "@/core/utils/jalali";

export async function generateStaticParams() {
  return SEED_CATEGORIES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = SEED_CATEGORIES.find((c) => c.slug === slug);
  if (!category) return { title: "دسته یافت نشد | کاریکسو" };
  return {
    title: `${category.name} | خدمات کاریکسو`,
    description: `درخواست انواع خدمات ${category.name} از بهترین متخصصین در کاریکسو. پرداخت امن، متخصصین تایید شده و ضمانت کیفیت.`,
  };
}

export default async function ServiceCategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = SEED_CATEGORIES.find((c) => c.slug === slug);
  if (!category) notFound();

  // Related open requests in this category (public fields only).
  const relatedRequestRows = await db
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
        inArray(requests.status, ["waiting_for_offers", "offers_received"])
      )
    )
    .orderBy(desc(requests.createdAt))
    .limit(6);

  // Related specialists in this category (approved + available).
  const relatedSpecialistRows = await db
    .select({
      id: specialistProfiles.id,
      firstName: users.firstName,
      lastName: users.lastName,
      rating: specialistProfiles.rating,
      completedJobs: specialistProfiles.completedJobs,
      skills: specialistProfiles.skills,
    })
    .from(specialistProfiles)
    .innerJoin(users, eq(specialistProfiles.userId, users.id))
    .where(
      and(
        eq(specialistProfiles.verificationStatus, "approved"),
        eq(specialistProfiles.isAvailable, true)
      )
    )
    .orderBy(desc(specialistProfiles.rating))
    .limit(4);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      {/* Hero */}
      <section className="border-b border-surface bg-gradient-to-b from-accent/5 to-transparent">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-text-secondary hover:text-text mb-6">
            <ArrowRight size={16} />
            بازگشت به خانه
          </Link>
          <div className="flex items-center gap-4 mb-4">
            <span className="text-5xl">{category.icon}</span>
            <div>
              <h1 className="text-3xl font-black">{category.name}</h1>
              <p className="text-sm text-text-secondary mt-1">
                {category.services.length.toLocaleString("fa-IR")} خدمت در این دسته‌بندی
              </p>
            </div>
          </div>
          <p className="text-text-secondary max-w-2xl">
            بهترین متخصصین در حوزه {category.name} در کاریکسو در دسترس شما هستند.
            درخواست خود را ثبت کنید و از بین پیشنهادات متخصصین انتخاب کنید.
          </p>
        </div>
      </section>

      {/* Services */}
      <section className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-12">
        <h2 className="text-xl font-bold mb-6">خدمات موجود</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {category.services.map((service) => (
            <Link
              key={service}
              href={`/client/create-request?category=${category.slug}&service=${encodeURIComponent(service)}`}
              className="bg-surface border border-border rounded-3xl p-5 hover:border-accent/40 hover:bg-[#1c1c1f] transition-all group"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl">{category.icon}</span>
                <ChevronLeft size={16} className="text-text-muted group-hover:text-accent transition-colors" />
              </div>
              <h3 className="font-bold group-hover:text-accent transition-colors">{service}</h3>
              <p className="text-xs text-text-muted mt-2">
                درخواست از متخصصین محلی
              </p>
              <div className="mt-4 pt-4 border-t border-border flex items-center justify-between">
                <Badge variant="info" size="sm">پرداخت امن</Badge>
                <span className="text-xs text-success">✓ ضمانت کیفیت</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Related open requests */}
      {relatedRequestRows.length > 0 && (
        <section className="max-w-6xl mx-auto w-full px-4 sm:px-6 pb-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold">درخواست‌های باز در {category.name}</h2>
            <Link href={`/explore?category=${category.slug}`} className="text-sm text-accent hover:underline">
              مشاهده همه در بازار ←
            </Link>
          </div>
          <div className="space-y-3">
            {relatedRequestRows.map((r) => (
              <Link
                key={r.id}
                href={`/requests/${r.id}`}
                className="flex items-center justify-between gap-4 bg-surface border border-border rounded-3xl p-4 hover:border-border-light transition-all"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <h3 className="font-bold text-sm truncate">{r.title}</h3>
                    {r.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-text-muted flex-wrap">
                    {r.cityName && (
                      <span className="flex items-center gap-1"><MapPin size={12} aria-hidden="true" />{r.cityName}</span>
                    )}
                    <span className="flex items-center gap-1"><Clock size={12} aria-hidden="true" />{formatRelativeTime(r.createdAt)}</span>
                    <span>{r.offerCount.toLocaleString("fa-IR")} پیشنهاد</span>
                  </div>
                </div>
                <div className="text-left shrink-0">
                  <div className="font-bold text-accent text-sm">
                    {(r.budgetMin ?? 0).toLocaleString("fa-IR")} - {(r.budgetMax ?? 0).toLocaleString("fa-IR")} تومان
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Related specialists */}
      {relatedSpecialistRows.length > 0 && (
        <section className="max-w-6xl mx-auto w-full px-4 sm:px-6 pb-12">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold">متخصص‌های {category.name}</h2>
            <Link href="/specialists" className="text-sm text-accent hover:underline">
              مشاهده همه متخصصین ←
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {relatedSpecialistRows.map((sp) => (
              <Link
                key={sp.id}
                href={`/specialists/${sp.id}`}
                className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-11 h-11 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold shrink-0">
                    {sp.firstName?.[0] ?? "م"}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{sp.firstName} {sp.lastName}</div>
                    <div className="flex items-center gap-1 text-xs text-text-muted">
                      <Star size={11} className="fill-warning text-warning" aria-hidden="true" />
                      {(Number(sp.rating) || 0).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}
                    </div>
                  </div>
                </div>
                {sp.skills.slice(0, 2).map((skill) => (
                  <span key={skill} className="inline-block text-[11px] bg-bg border border-border rounded-full px-2 py-0.5 ml-1 mb-1 text-text-secondary">
                    {skill}
                  </span>
                ))}
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-border text-xs text-text-muted">
                  <span className="flex items-center gap-1"><Briefcase size={12} aria-hidden="true" />{sp.completedJobs.toLocaleString("fa-IR")} پروژه</span>
                  <span className="flex items-center gap-1 text-success"><ShieldCheck size={12} aria-hidden="true" />تایید شده</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <Footer />
    </div>
  );
}
