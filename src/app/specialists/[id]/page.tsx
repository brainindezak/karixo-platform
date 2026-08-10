"use client";

import { useState, useEffect, use, Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Star, CheckCircle, MapPin, Briefcase, Clock, ShieldCheck, MessageSquare, Award, Phone, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { Avatar } from "@/components/ui/Avatar";
import { FavoriteButton } from "@/components/ui/FavoriteButton";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";

interface Specialist {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  bio: string;
  rating: number;
  totalReviews: number;
  completedJobs: number;
  skills: string[];
  provinceName: string;
  cityName: string;
  isVerified: boolean;
  experienceYears: number;
  responseTimeMinutes: number;
  cancellationRate: number;
}

interface Review {
  id: string;
  reviewerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

function SpecialistProfileContent({ id }: { id: string }) {
  const [specialist, setSpecialist] = useState<Specialist | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("about");

  useEffect(() => {
    Promise.all([
      fetch("/api/specialists").then((r) => r.json()),
      fetch(`/api/reviews?specialistId=${id}`).then((r) => r.json()),
    ])
      .then(([spcData, revData]) => {
        if (spcData.success) setSpecialist(spcData.data.find((s: Specialist) => s.id === id) || null);
        if (revData.success) setReviews(revData.data || []);
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return <div className="min-h-screen bg-bg flex items-center justify-center text-text-secondary">در حال بارگذاری...</div>;
  }

  if (!specialist) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center flex-col gap-4">
        <Search size={48} className="text-text-muted" aria-hidden="true" />
        <p className="text-text-secondary">متخصص یافت نشد</p>
        <Link href="/specialists"><Button>بازگشت به متخصصین</Button></Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg pb-20">
      <header className="sticky top-0 z-30 border-b border-surface bg-bg/80 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialists" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پروفایل متخصص</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 space-y-6">
          {/* Profile Header */}
          <div className="bg-surface border border-border rounded-3xl p-6">
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <Avatar src={specialist.avatarUrl} alt={`${specialist.firstName} ${specialist.lastName}`} size="xl" />
              <div className="flex-1 text-center sm:text-right">
                <div className="flex items-center gap-2 justify-center sm:justify-start flex-wrap mb-2">
                  <h2 className="text-2xl font-black">{specialist.firstName} {specialist.lastName}</h2>
                  {specialist.isVerified && (
                    <Badge variant="success">
                      <CheckCircle size={12} className="ml-1" />
                      تایید شده
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-text-secondary leading-relaxed mb-4">{specialist.bio}</p>
                <div className="flex items-center gap-4 justify-center sm:justify-start text-sm text-text-secondary flex-wrap">
                  <span className="flex items-center gap-1">
                    <Star size={14} className="fill-warning text-warning" />
                    {specialist.rating.toFixed(1)} ({specialist.totalReviews.toLocaleString("fa-IR")} نظر)
                  </span>
                  <span className="flex items-center gap-1">
                    <Briefcase size={14} />
                    {specialist.completedJobs.toLocaleString("fa-IR")} کار موفق
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin size={14} />
                    {specialist.cityName}، {specialist.provinceName}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <Tabs
            tabs={[
              { id: "about", label: "درباره" },
              { id: "reviews", label: "نظرات", count: reviews.length },
              { id: "portfolio", label: "نمونه‌کار" },
            ]}
            activeTab={activeTab}
            onChange={setActiveTab}
          >
            {activeTab === "about" && (
              <div className="space-y-6">
                <div className="bg-surface border border-border rounded-3xl p-6">
                  <h3 className="font-bold mb-4">مهارت‌ها</h3>
                  <div className="flex flex-wrap gap-2">
                    {specialist.skills.map((skill) => (
                      <Badge key={skill} variant="info">{skill}</Badge>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { icon: <Award size={22} />, label: "سابقه", value: `${specialist.experienceYears.toLocaleString("fa-IR")} سال` },
                    { icon: <Clock size={22} />, label: "زمان پاسخ", value: `${specialist.responseTimeMinutes.toLocaleString("fa-IR")} دقیقه` },
                    { icon: <ShieldCheck size={22} />, label: "احراز هویت", value: specialist.isVerified ? "کامل" : "در انتظار" },
                    { icon: <Star size={22} />, label: "رضایت", value: `${(100 - specialist.cancellationRate).toLocaleString("fa-IR")}٪` },
                  ].map((s) => (
                    <div key={s.label} className="bg-surface border border-border rounded-2xl p-4 text-center">
                      <div className="text-accent flex justify-center mb-2">{s.icon}</div>
                      <div className="font-bold">{s.value}</div>
                      <div className="text-xs text-text-muted mt-1">{s.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "reviews" && (
              <div className="space-y-3">
                {reviews.length === 0 ? (
                  <EmptyState icon={<Star size={40} />} title="نظری ثبت نشده است" />
                ) : (
                  reviews.map((review) => (
                    <div key={review.id} className="bg-surface border border-border rounded-3xl p-5">
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div>
                          <div className="font-bold text-sm">{review.reviewerName}</div>
                          <div className="text-xs text-text-muted">{formatRelativeTime(review.createdAt)}</div>
                        </div>
                        <div className="flex gap-0.5" dir="ltr">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              size={14}
                              className={s <= review.rating ? "fill-warning text-warning" : "text-surface-active"}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-sm text-text-secondary leading-relaxed">{review.comment}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === "portfolio" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {["قبل و بعد تعمیر کولر", "سرویس دوره‌ای", "نصب کولر جدید", "تعمیر تخصصی"].map((p, i) => (
                  <div key={p} className="bg-surface border border-border rounded-3xl overflow-hidden">
                    <div className="h-40 bg-gradient-to-br from-accent/20 to-surface flex items-center justify-center text-5xl">🔧</div>
                    <div className="p-4 font-medium text-sm">{p}</div>
                  </div>
                ))}
              </div>
            )}
          </Tabs>
        </section>

        {/* Sidebar CTA */}
        <aside>
          <div className="sticky top-24 bg-surface border border-border rounded-3xl p-6 space-y-4">
            <h3 className="font-bold">درخواست خدمات از این متخصص</h3>
            <p className="text-sm text-text-secondary">
              برای همکاری، ابتدا درخواست خود را ثبت کنید تا متخصص پیشنهاد اختصاصی ارسال کند.
            </p>
            <Link href={`/client/create-request?specialist=${specialist.id}`} className="block">
              <Button className="w-full" size="lg">ثبت درخواست</Button>
            </Link>
            <Link href={`/chat?with=${specialist.id}`} className="block">
              <Button variant="outline" className="w-full" size="lg">
                <MessageSquare size={16} />
                پیام
              </Button>
            </Link>
            <FavoriteButton specialistId={specialist.id} variant="full" />
            <div className="pt-4 border-t border-border text-xs text-text-muted leading-relaxed">
              🔒 شماره تماس و آدرس فقط پس از رزرو و پرداخت امن نمایش داده می‌شود.
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}

export default function SpecialistProfilePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <SpecialistProfileContent id={use(params).id} />
    </Suspense>
  );
}
