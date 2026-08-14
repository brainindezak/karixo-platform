"use client";

import { useState, useEffect } from "react";
import { authHeaders } from "@/components/auth/session";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Badge } from "@/components/ui/Badge";
import { ShieldCheck, Award, Clock, Star, CheckCircle, AlertTriangle, Briefcase, TrendingUp } from "lucide-react";

interface TrustData {
  trustScore: number;
  trustLevel: string;
  trustLabelFa: string;
  verificationStatus: string;
  verificationLevel: string;
  profileCompletionScore: number;
  accountAgeDays: number;
  lastVerificationAt?: string;
  badges: { type: string; labelFa: string; isEarned: boolean; earnedAt?: string }[];
  stats: {
    completedJobs: number;
    completedBookings: number;
    totalReviews: number;
    rating: number;
    cancelledJobs: number;
    noShowCount: number;
    avgResponseMinutes: number;
    trustScore: number;
    bookingReliabilityScore: number;
  };
  recentEvents: { id: string; eventType: string; titleFa: string; createdAt: string; isPublic: boolean }[];
  restrictions?: { isLimited: boolean; isDisabled: boolean; reason?: string };
  factors?: Record<string, { value: number; weight: number; contribution: number; descriptionFa: string }>;
  explanations?: string[];
}

export default function SpecialistTrustCenter() {
  const [data, setData] = useState<TrustData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/specialists/me/trust", { headers: authHeaders() });
        const json = await res.json();
        if (json.success) setData(json.data);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="p-8"><CardSkeleton /></div>;
  if (!data) return <div className="p-8 text-center">داده‌ای یافت نشد</div>;

  return (
    <div className="container mx-auto p-4 md:p-8 max-w-5xl">
      <h1 className="text-2xl font-bold mb-2 flex items-center gap-2">
        <ShieldCheck className="text-accent" />
        مرکز اعتماد — Trust Center
      </h1>
      <p className="text-muted-foreground mb-6">امتیاز اعتماد، وضعیت احراز هویت، نشان‌ها و سابقه شما — تمام محاسبات سمت سرور، قابل اعتماد</p>

      {/* Trust Score */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <div className="border rounded-2xl p-6 bg-card text-center">
          <div className="text-4xl font-black text-accent">{data.trustScore}</div>
          <div className="text-sm text-muted-foreground mt-1">امتیاز اعتماد (0-100)</div>
          <Badge variant={data.trustLevel === "TRUSTED" ? "success" : data.trustLevel === "RELIABLE" ? "info" : data.trustLevel === "LIMITED" ? "danger" : "default"} className="mt-2">
            {data.trustLabelFa}
          </Badge>
        </div>
        <div className="border rounded-2xl p-6 bg-card">
          <h3 className="font-bold mb-2">سطح احراز هویت</h3>
          <div className="text-sm">وضعیت: <Badge variant={data.verificationStatus === "approved" || data.verificationStatus === "verified" ? "success" : "warning"}>{data.verificationStatus}</Badge></div>
          <div className="text-sm mt-2">سطح: {data.verificationLevel}</div>
          <div className="text-xs text-muted-foreground mt-2">تکمیل پروفایل: {data.profileCompletionScore}% — سابقه حساب: {data.accountAgeDays} روز</div>
          {data.lastVerificationAt && <div className="text-xs mt-1">آخرین تایید: {new Date(data.lastVerificationAt).toLocaleDateString("fa-IR")}</div>}
        </div>
        <div className="border rounded-2xl p-6 bg-card">
          <h3 className="font-bold mb-2">محدودیت‌های فعلی</h3>
          {data.restrictions?.isDisabled ? (
            <div className="text-sm text-danger flex gap-2"><AlertTriangle size={16} /> رزرو غیرفعال: {data.restrictions.reason}</div>
          ) : data.restrictions?.isLimited ? (
            <div className="text-sm text-warning flex gap-2"><AlertTriangle size={16} /> ظرفیت محدود: {data.restrictions.reason}</div>
          ) : (
            <div className="text-sm text-success flex gap-2"><CheckCircle size={16} /> هیچ محدودیتی ندارید</div>
          )}
          <div className="text-xs text-muted-foreground mt-3">
            توضیح شفاف: امتیاز شما بر اساس تکمیل موفق، لغو، عدم حضور، پاسخگویی، رضایت مشتری و احراز هویت محاسبه می‌شود.
          </div>
        </div>
      </div>

      {/* Badges */}
      <div className="border rounded-2xl p-6 bg-card mb-6">
        <h2 className="font-bold mb-4 flex items-center gap-2"><Award size={18} /> نشان‌های کسب شده</h2>
        <div className="flex flex-wrap gap-2">
          {data.badges.filter(b => b.isEarned).map(b => (
            <Badge key={b.type} variant="success" className="px-3 py-1">
              <CheckCircle size={12} className="ml-1" />
              {b.labelFa}
            </Badge>
          ))}
          {data.badges.filter(b => !b.isEarned).length > 0 && (
            <span className="text-xs text-muted-foreground mr-2">+ {data.badges.filter(b => !b.isEarned).length} نشان در انتظار</span>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="border rounded-xl p-4 text-center bg-card">
          <Briefcase className="mx-auto text-accent mb-1" size={20} />
          <div className="font-bold">{data.stats.completedJobs.toLocaleString("fa-IR")}</div>
          <div className="text-xs text-muted-foreground">پروژه موفق</div>
        </div>
        <div className="border rounded-xl p-4 text-center bg-card">
          <Clock className="mx-auto text-accent mb-1" size={20} />
          <div className="font-bold">{data.stats.completedBookings.toLocaleString("fa-IR")}</div>
          <div className="text-xs text-muted-foreground">رزرو موفق</div>
        </div>
        <div className="border rounded-xl p-4 text-center bg-card">
          <Star className="mx-auto text-warning mb-1" size={20} />
          <div className="font-bold">{Number(data.stats.rating).toLocaleString("fa-IR", { maximumFractionDigits: 1 })}</div>
          <div className="text-xs text-muted-foreground">{data.stats.totalReviews} نظر</div>
        </div>
        <div className="border rounded-xl p-4 text-center bg-card">
          <TrendingUp className="mx-auto text-success mb-1" size={20} />
          <div className="font-bold">{data.stats.bookingReliabilityScore}</div>
          <div className="text-xs text-muted-foreground">قابلیت اطمینان رزرو</div>
        </div>
      </div>

      {/* Factors */}
      {data.factors && (
        <div className="border rounded-2xl p-6 bg-card mb-6">
          <h2 className="font-bold mb-4">عوامل موثر بر امتیاز اعتماد</h2>
          <div className="space-y-2">
            {Object.entries(data.factors).map(([key, val]: any) => (
              <div key={key} className="flex justify-between text-sm border-b py-2 last:border-0">
                <span>{val.descriptionFa}</span>
                <span className="font-bold">{val.value} (وزن {val.weight}% → {Math.round(val.contribution)})</span>
              </div>
            ))}
          </div>
          {data.explanations && (
            <div className="mt-4 p-3 bg-accent/10 rounded text-sm">
              {data.explanations.map((exp, i) => (
                <div key={i}>• {exp}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Timeline */}
      <div className="border rounded-2xl p-6 bg-card">
        <h2 className="font-bold mb-4">تایم‌لاین اعتبار — Reputation Timeline</h2>
        {data.recentEvents.length === 0 ? (
          <div className="text-sm text-muted-foreground">رویدادی ثبت نشده</div>
        ) : (
          <div className="space-y-3">
            {data.recentEvents.map(ev => (
              <div key={ev.id} className="flex gap-3 text-sm border-b pb-2 last:border-0">
                <div className="text-xs text-muted-foreground">{new Date(ev.createdAt).toLocaleDateString("fa-IR")}</div>
                <div className="flex-1">
                  <div className="font-medium">{ev.titleFa}</div>
                  <div className="text-xs text-muted-foreground">{ev.eventType}</div>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="text-[10px] text-muted-foreground mt-3">این تایم‌لاین واقعی، تغییرناپذیر و قابل حسابرسی است — هیچ کاربری نمی‌تواند رویداد تاریخی را ویرایش کند.</p>
      </div>
    </div>
  );
}
