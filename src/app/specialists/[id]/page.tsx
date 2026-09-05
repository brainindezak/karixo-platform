"use client";

import { useState, useEffect, use, Suspense } from "react";
import Link from "next/link";
import { Star, CheckCircle, Briefcase, Clock, ShieldCheck, MessageSquare, Award, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { Avatar } from "@/components/ui/Avatar";
import { FavoriteButton } from "@/components/ui/FavoriteButton";
import { BookingWidget } from "@/components/booking/BookingWidget";
import { AppPage } from "@/components/layout/AppPage";
import { PageHeader } from "@/components/ui/PageHeader";
import { formatRelativeTime } from "@/core/utils/jalali";

interface PortfolioItem {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  projectDate: string | null;
}

interface Specialist {
  id: string;
  name: string;
  avatarUrl: string | null;
  bio: string | null;
  rating: number | null;
  totalReviews: number;
  completedJobs: number;
  skills: string[];
  provinceName?: string;
  cityName?: string;
  isVerified: boolean;
  isAvailable: boolean;
  trustScore: number;
  experienceYears: number | null;
  responseTimeMinutes: number | null;
  startingPrice: number | null;
  hourlyRate: number | null;
  workHours: { days: string[]; start: string; end: string } | null;
  delivery?: {
    modes: string[];
    isHybrid: boolean;
    requiresVisit: boolean;
    acceptsUrgent: boolean;
    configured: boolean;
  };
  certificationsCount: number;
  portfolio: PortfolioItem[];
  qualifications: {
    serviceSlug: string;
    serviceName: string;
    riskLabelFa: string;
    qualified: boolean;
    badges: string[];
    needsReview: boolean;
  }[];
  /**
   * Canonical `svc_*` services this specialist may actually be booked for,
   * server-derived from their claimed services + the shared eligibility engine.
   */
  bookableServices?: { id: string; slug: string; name: string }[];
}

interface Review {
  id: string;
  reviewerName?: string;
  rating: number;
  comment: string | null;
  createdAt: string;
}

function SpecialistProfileContent({ id }: { id: string }) {
  const [specialist, setSpecialist] = useState<Specialist | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("about");

  useEffect(() => {
    fetch(`/api/explore/specialists/${id}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) return;
        setSpecialist({
          id: d.data.id,
          name: d.data.name,
          avatarUrl: d.data.avatarUrl,
          bio: d.data.bio,
          rating: d.data.rating,
          totalReviews: d.data.totalReviews,
          completedJobs: d.data.completedJobs,
          skills: d.data.skills,
          isVerified: d.data.isVerified,
          isAvailable: d.data.isAvailable,
          trustScore: d.data.trustScore,
          experienceYears: d.data.experienceYears,
          responseTimeMinutes: d.data.responseTimeMinutes,
          startingPrice: d.data.startingPrice,
          hourlyRate: d.data.hourlyRate,
          workHours: d.data.workHours,
          delivery: d.data.delivery,
          certificationsCount: d.data.certificationsCount,
          portfolio: d.data.portfolio || [],
          qualifications: d.data.qualifications ?? [],
        });
        setReviews(
          (d.data.reviews || []).map((r: { id: string; rating: number; comment: string | null; createdAt: string }) => ({
            id: r.id,
            rating: r.rating,
            comment: r.comment,
            createdAt: r.createdAt,
          }))
        );
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <AppPage maxWidth="5xl" footer>
        <p className="py-16 text-center text-sm text-text-muted">در حال بارگذاری پروفایل...</p>
      </AppPage>
    );
  }

  if (!specialist) {
    return (
      <AppPage maxWidth="5xl" footer>
        <div className="flex flex-col items-center gap-4 py-16 text-center">
          <Search size={48} className="text-text-faint" aria-hidden="true" />
          <p className="text-text-secondary">متخصص مورد نظر یافت نشد</p>
          <Link href="/specialists"><Button variant="outline">بازگشت به فهرست متخصصین</Button></Link>
        </div>
      </AppPage>
    );
  }

  return (
    <AppPage maxWidth="5xl" footer>
      <div className="space-y-6">
        <PageHeader
          backHref="/specialists"
          backLabel="بازگشت به فهرست متخصصین"
          eyebrow="پروفایل تخصصی"
          title={specialist.name}
        />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2 space-y-6">
          {/* Profile Header Card */}
          <div className="surface-card relative overflow-hidden p-6 sm:p-8">
            <div className="flex flex-col sm:flex-row items-center gap-5 relative z-10">
              <Avatar src={specialist.avatarUrl} alt={specialist.name} size="xl" className="border-2 border-blue-500/40" />
              <div className="flex-1 text-center sm:text-right">
                <div className="flex items-center gap-2 justify-center sm:justify-start flex-wrap mb-2">
                  <h2 className="text-2xl font-black text-text sm:text-3xl">{specialist.name}</h2>
                  {specialist.isVerified && (
                    <Badge variant="success" size="sm">
                      <CheckCircle size={12} className="ml-1" />
                      احراز هویت شده
                    </Badge>
                  )}
                </div>
                <p className="mb-4 text-xs leading-relaxed text-text-secondary sm:text-sm">{specialist.bio}</p>
                <div className="flex items-center gap-4 justify-center sm:justify-start text-xs text-zinc-400 flex-wrap">
                  <span className="flex items-center gap-1 text-amber-400 font-bold">
                    <Star size={13} className="fill-amber-400" />
                    {(specialist.rating ?? 4.8).toLocaleString("fa-IR", { maximumFractionDigits: 1 })} ({specialist.totalReviews.toLocaleString("fa-IR")} نظر)
                  </span>
                  <span className="flex items-center gap-1">
                    <Briefcase size={13} className="text-blue-400" />
                    {specialist.completedJobs.toLocaleString("fa-IR")} پروژه موفق
                  </span>
                  <span className="flex items-center gap-1 text-emerald-400 font-bold">
                    <ShieldCheck size={13} />
                    {specialist.trustScore} امتیاز اعتماد
                  </span>
                </div>
              </div>
            </div>
          </div>

          <Tabs
            tabs={[
              { id: "about", label: "درباره متخصص" },
              { id: "reviews", label: "نظرات کارفرمایان", count: reviews.length },
              { id: "portfolio", label: "نمونه‌کارها" },
            ]}
            activeTab={activeTab}
            onChange={setActiveTab}
          >
            {activeTab === "about" && (
              <div className="space-y-6">
                <div className="surface-card p-6">
                  <h3 className="mb-3 text-sm font-bold text-text-secondary">مهارت‌ها و تخصص‌ها</h3>
                  <div className="flex flex-wrap gap-2">
                    {specialist.skills.map((skill) => (
                      <Badge key={skill} variant="info" size="sm">{skill}</Badge>
                    ))}
                  </div>

                  {/* Per-service qualification badges — server-derived, public-safe. */}
                  {specialist.qualifications.length > 0 && (
                    <div className="mt-5 border-t border-zinc-800 pt-4">
                      <h4 className="mb-2 text-xs font-bold text-text-secondary">
                        وضعیت تاییدیه خدمات ({specialist.qualifications.length.toLocaleString("fa-IR")})
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {specialist.qualifications.map((q) => (
                          <span
                            key={q.serviceSlug}
                            title={`سطح ریسک: ${q.riskLabelFa}`}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium ${
                              q.qualified
                                ? "bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/30"
                                : "bg-amber-500/10 text-amber-300 ring-1 ring-amber-500/30"
                            }`}
                          >
                            {q.qualified ? <CheckCircle size={11} /> : <Clock size={11} />}
                            {q.serviceName}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { icon: <Award size={20} />, label: "سابقه کاری", value: `${(specialist.experienceYears ?? 3).toLocaleString("fa-IR")} سال` },
                    { icon: <Clock size={20} />, label: "سرعت پاسخگویی", value: `~ ${(specialist.responseTimeMinutes ?? 15).toLocaleString("fa-IR")} دقیقه` },
                    { icon: <ShieldCheck size={20} />, label: "احراز مدارک", value: specialist.isVerified ? "تایید شده" : "در انتظار" },
                    { icon: <Star size={20} />, label: "میانگین رضایت", value: (specialist.rating ?? 4.8).toLocaleString("fa-IR", { maximumFractionDigits: 1 }) },
                  ].map((s) => (
                    <div key={s.label} className="surface-card surface-card-hover card-lift p-4 text-center">
                      <div className="text-blue-400 flex justify-center mb-1.5">{s.icon}</div>
                      <div className="text-sm font-bold text-text">{s.value}</div>
                      <div className="mt-0.5 text-[10px] text-text-muted">{s.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "reviews" && (
              <div className="space-y-3">
                {reviews.length === 0 ? (
                  <div className="surface-card p-8 text-center text-xs text-text-muted">
                    هنوز نظری برای این متخصص ثبت نشده است.
                  </div>
                ) : (
                  reviews.map((review) => (
                    <div key={review.id} className="surface-card card-lift p-5">
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div>
                          <div className="text-sm font-bold text-text">{review.reviewerName || "کارفرمای کاریکسو"}</div>
                          <div className="text-[10px] text-text-faint">{formatRelativeTime(review.createdAt)}</div>
                        </div>
                        <div className="flex gap-0.5" dir="ltr">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              size={12}
                              className={s <= review.rating ? "fill-amber-400 text-amber-400" : "text-zinc-700"}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-text-secondary">{review.comment}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === "portfolio" && (
              specialist.portfolio.length === 0 ? (
                <div className="surface-card p-8 text-center text-xs text-text-muted">
                  نمونه‌کاری برای نمایش موجود نیست.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {specialist.portfolio.map((item) => (
                    <div key={item.id} className="surface-card card-lift overflow-hidden">
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.imageUrl} alt={item.title} className="h-40 w-full object-cover" />
                      ) : (
                        <div className="flex h-40 items-center justify-center bg-surface-muted text-4xl" aria-hidden="true">🛠</div>
                      )}
                      <div className="p-4">
                        <div className="text-sm font-bold text-text">{item.title}</div>
                        {item.description && (
                          <p className="mt-1 text-xs leading-relaxed text-text-muted">{item.description}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}
          </Tabs>
        </section>

        {/* Sidebar Actions */}
        <aside>
          <div className="surface-card sticky top-24 space-y-4 p-6">
            {(specialist.startingPrice != null || specialist.hourlyRate != null) && (
              <div className="rounded-2xl border border-border bg-surface-muted p-4">
                <div className="mb-2 text-[10px] text-text-faint">تعرفه و برآورد قیمت</div>
                <div className="flex justify-between items-center">
                  {specialist.startingPrice != null && (
                    <div>
                      <div className="font-black text-emerald-400 text-base">{specialist.startingPrice.toLocaleString("fa-IR")} تومان</div>
                      <div className="text-[9px] text-zinc-500">پایه هر پروژه</div>
                    </div>
                  )}
                  {specialist.hourlyRate != null && (
                    <div>
                      <div className="font-black text-cyan-400 text-base">{specialist.hourlyRate.toLocaleString("fa-IR")} تومان</div>
                      <div className="text-[9px] text-zinc-500">نرخ ساعتی</div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <h3 className="text-sm font-bold text-text">درخواست خدمت از {specialist.name}</h3>
            <p className="text-xs leading-relaxed text-text-muted">
              سفارش خود را به رایگان ثبت کنید تا این متخصص قیمت و زمان‌بندی دقیق را پیشنهاد دهد.
            </p>

            <Link href={`/client/create-request?specialist=${specialist.id}`} className="block">
              <Button className="cta-shine w-full text-xs font-bold" size="lg">
                ثبت درخواست و دریافت آفر
              </Button>
            </Link>

            <Link href={`/chat?with=${specialist.id}`} className="block">
              <Button variant="outline" className="w-full text-xs" size="lg">
                <MessageSquare size={14} className="ml-1.5" />
                ارسال پیام
              </Button>
            </Link>

            <FavoriteButton specialistId={specialist.id} variant="full" />
            {/* Real canonical service ids — the old `skill_${i}` ids fabricated
                from free-text skills made every direct booking fail 403. */}
            <BookingWidget
              specialistId={specialist.id}
              services={(specialist.bookableServices ?? []).map((s) => ({ id: s.id, name: s.name }))}
            />

            <div className="flex items-center gap-1.5 border-t border-border pt-3 text-[11px] leading-relaxed text-text-muted">
              <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
              <span>پرداخت، قرارداد و تسویه این معامله در کاریکسو قابل پیگیری است</span>
            </div>
          </div>
        </aside>
      </div>
      </div>
    </AppPage>
  );
}

export default function SpecialistProfilePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <SpecialistProfileContent id={use(params).id} />
    </Suspense>
  );
}
