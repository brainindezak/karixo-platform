"use client";

import { useState, useEffect, use, Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Star, CheckCircle, MapPin, Briefcase, Clock, ShieldCheck, MessageSquare, Award, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";
import { FavoriteButton } from "@/components/ui/FavoriteButton";
import { BookingWidget } from "@/components/booking/BookingWidget";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";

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
    return <div className="min-h-screen bg-[#050507] flex items-center justify-center text-zinc-400 text-xs">در حال بارگذاری پروفایل...</div>;
  }

  if (!specialist) {
    return (
      <div className="min-h-screen bg-[#050507] flex items-center justify-center flex-col gap-4 text-white">
        <Search size={48} className="text-zinc-600" aria-hidden="true" />
        <p className="text-zinc-400">متخصص مورد نظر یافت نشد</p>
        <Link href="/specialists"><Button variant="outline" className="border-zinc-800">بازگشت به فهرست متخصصین</Button></Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050507] text-white pb-20">
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#050507]/80 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialists" className="flex items-center gap-2 text-xs text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به فهرست متخصصین</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Sparkles size={16} className="text-blue-400" />
            <span>پروفایل تخصصی</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 space-y-6">
          {/* Profile Header Card */}
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 sm:p-8 relative overflow-hidden">
            <div className="flex flex-col sm:flex-row items-center gap-5 relative z-10">
              <Avatar src={specialist.avatarUrl} alt={specialist.name} size="xl" className="border-2 border-blue-500/40" />
              <div className="flex-1 text-center sm:text-right">
                <div className="flex items-center gap-2 justify-center sm:justify-start flex-wrap mb-2">
                  <h2 className="text-2xl sm:text-3xl font-black text-white">{specialist.name}</h2>
                  {specialist.isVerified && (
                    <Badge variant="success" size="sm">
                      <CheckCircle size={12} className="ml-1" />
                      احراز هویت شده
                    </Badge>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed mb-4">{specialist.bio}</p>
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
                <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6">
                  <h3 className="font-bold text-sm text-zinc-300 mb-3">مهارت‌ها و تخصص‌ها</h3>
                  <div className="flex flex-wrap gap-2">
                    {specialist.skills.map((skill) => (
                      <Badge key={skill} variant="info" size="sm">{skill}</Badge>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { icon: <Award size={20} />, label: "سابقه کاری", value: `${(specialist.experienceYears ?? 3).toLocaleString("fa-IR")} سال` },
                    { icon: <Clock size={20} />, label: "سرعت پاسخگویی", value: `~ ${(specialist.responseTimeMinutes ?? 15).toLocaleString("fa-IR")} دقیقه` },
                    { icon: <ShieldCheck size={20} />, label: "احراز مدارک", value: specialist.isVerified ? "تایید شده" : "در انتظار" },
                    { icon: <Star size={20} />, label: "میانگین رضایت", value: (specialist.rating ?? 4.8).toLocaleString("fa-IR", { maximumFractionDigits: 1 }) },
                  ].map((s) => (
                    <div key={s.label} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 text-center card-lift">
                      <div className="text-blue-400 flex justify-center mb-1.5">{s.icon}</div>
                      <div className="font-bold text-white text-sm">{s.value}</div>
                      <div className="text-[10px] text-zinc-400 mt-0.5">{s.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "reviews" && (
              <div className="space-y-3">
                {reviews.length === 0 ? (
                  <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center text-zinc-500 text-xs">
                    هنوز نظری برای این متخصص ثبت نشده است.
                  </div>
                ) : (
                  reviews.map((review) => (
                    <div key={review.id} className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 card-lift">
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div>
                          <div className="font-bold text-sm text-white">{review.reviewerName || "کارفرمای کاریکسو"}</div>
                          <div className="text-[10px] text-zinc-500">{formatRelativeTime(review.createdAt)}</div>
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
                      <p className="text-xs text-zinc-300 leading-relaxed">{review.comment}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === "portfolio" && (
              specialist.portfolio.length === 0 ? (
                <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center text-zinc-500 text-xs">
                  نمونه‌کاری برای نمایش موجود نیست.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {specialist.portfolio.map((item) => (
                    <div key={item.id} className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl overflow-hidden card-lift">
                      {item.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.imageUrl} alt={item.title} className="h-40 w-full object-cover" />
                      ) : (
                        <div className="h-40 bg-zinc-950 flex items-center justify-center text-4xl" aria-hidden="true">🛠</div>
                      )}
                      <div className="p-4">
                        <div className="font-bold text-sm text-white">{item.title}</div>
                        {item.description && (
                          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{item.description}</p>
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
          <div className="sticky top-24 bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4">
            {(specialist.startingPrice != null || specialist.hourlyRate != null) && (
              <div className="bg-zinc-950/80 border border-zinc-800 rounded-2xl p-4">
                <div className="text-[10px] text-zinc-500 mb-2">تعرفه و برآورد قیمت</div>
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

            <h3 className="font-bold text-white text-sm">درخواست خدمت از {specialist.name}</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              سفارش خود را به رایگان ثبت کنید تا این متخصص قیمت و زمان‌بندی دقیق را پیشنهاد دهد.
            </p>

            <Link href={`/client/create-request?specialist=${specialist.id}`} className="block">
              <Button className="w-full cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-2xl py-3.5 shadow-lg shadow-blue-600/25 text-xs" size="lg">
                ثبت درخواست و دریافت آفر
              </Button>
            </Link>

            <Link href={`/chat?with=${specialist.id}`} className="block">
              <Button variant="outline" className="w-full rounded-2xl border-zinc-800 text-zinc-300 text-xs" size="lg">
                <MessageSquare size={14} className="ml-1.5" />
                ارسال پیام
              </Button>
            </Link>

            <FavoriteButton specialistId={specialist.id} variant="full" />
            <BookingWidget specialistId={specialist.id} services={specialist.skills.map((s,i)=>({id: `skill_${i}`, name: s}))} />

            <div className="pt-3 border-t border-zinc-800/80 text-[11px] text-zinc-500 leading-relaxed flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
              <span>پرداخت، قرارداد و تسویه این معامله در کاریکسو قابل پیگیری است</span>
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}

export default function SpecialistProfilePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#050507]" />}>
      <SpecialistProfileContent id={use(params).id} />
    </Suspense>
  );
}
