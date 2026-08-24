"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  Briefcase,
  CheckCircle,
  FileText,
  MessageSquare,
  Search,
  Star,
  ShieldCheck,
  Clock,
  TrendingUp,
  Wallet,
  ChevronLeft,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton, KpiSkeleton } from "@/components/ui/Skeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { AppPage } from "@/components/layout/AppPage";
import { RequestCard } from "@/components/marketplace/RequestCard";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { formatToman } from "@/core/utils/jalali";
import { playClickTick } from "@/core/sound/soundEngine";

interface Summary {
  id: string;
  name: string | null;
  avatarUrl: string | null;
  isAvailable: boolean;
  verificationStatus: string;
  rating: number;
  totalReviews: number;
  completedJobs: number;
  responseTimeMinutes: number | null;
  trustScore: number;
  newOpportunities: number;
  activeOffers: number;
  activeProjects: number;
  monthlyEarnings: number;
  availableBalance: number;
  profileCompletionScore: number;
}

interface Opportunity {
  id: string;
  title: string;
  description: string;
  categoryName: string;
  budgetMin: number;
  budgetMax: number;
  status: string;
  offerCount: number;
  isUrgent: boolean;
  provinceName?: string;
  cityName?: string;
  createdAt: string;
}

export default function SpecialistDashboard() {
  const session = useCurrentUser();

  const [summary, setSummary] = useState<Summary | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [summaryRes, oppRes] = await Promise.all([
          fetch("/api/specialists/me/summary", { headers: authHeaders() }).then((r) => r.json()),
          fetch("/api/requests", { headers: authHeaders() }).then((r) => r.json()),
        ]);
        if (!active) return;
        if (summaryRes.success) setSummary(summaryRes.data);
        if (oppRes.success) setOpportunities(oppRes.data.requests || []);
      } catch {
        /* silent */
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const isVerified = summary?.verificationStatus === "approved";
  const firstName = summary?.name?.split(" ")[0] || session.user?.firstName || "متخصص";

  const kpis = [
    {
      label: "فرصت‌های کاری",
      value: (summary?.newOpportunities ?? 0).toLocaleString("fa-IR"),
      hint: "درخواست باز در بازار",
      icon: <FileText size={16} />,
      color: "text-accent",
      href: "/specialist/opportunities",
    },
    {
      label: "پیشنهادهای فعال",
      value: (summary?.activeOffers ?? 0).toLocaleString("fa-IR"),
      hint: "آفر در انتظار پاسخ",
      icon: <Clock size={16} />,
      color: "text-warning",
      href: "/specialist/offers",
    },
    {
      label: "پروژه‌های در حال اجرا",
      value: (summary?.activeProjects ?? 0).toLocaleString("fa-IR"),
      hint: "پروژه فعال",
      icon: <Briefcase size={16} />,
      color: "text-info",
      href: "/specialist/projects",
    },
    {
      label: "درآمد ماه جاری",
      value: formatToman(summary?.monthlyEarnings ?? 0),
      hint: "تسویه شده در ۳۰ روز",
      icon: <TrendingUp size={16} />,
      color: "text-success",
      href: "/specialist/earnings",
    },
    {
      label: "امتیاز عملکرد",
      value:
        summary && summary.rating > 0
          ? summary.rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 })
          : "۵.۰",
      hint: `${(summary?.totalReviews ?? 0).toLocaleString("fa-IR")} نظر ثبت شده`,
      icon: <Star size={16} />,
      color: "text-warning",
      href: summary?.id ? `/specialists/${summary.id}` : "/specialist/profile",
    },
    {
      label: "مبالغ تسویه‌شده",
      value: formatToman(summary?.availableBalance ?? 0),
      hint: "قابل واریز به شبا",
      icon: <Wallet size={16} />,
      color: "text-success",
      href: "/specialist/earnings",
    },
  ];

  return (
    <AppPage>
      <div className="space-y-8">
        <PageHeader
          eyebrow="میز کار متخصص"
          title={`سلام، ${firstName} گرامی`}
          description="فرصت‌های جدید را بررسی کنید، برای درخواست‌ها آفر ارسال کنید و درآمد ثبت‌شده و تسویه را شفاف پیگیری کنید."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isVerified ? "success" : "warning"} size="sm">
                {isVerified ? (
                  <>
                    <CheckCircle size={12} className="ml-1" />
                    متخصص تایید شده
                  </>
                ) : (
                  <>
                    <Clock size={12} className="ml-1" />
                    در انتظار تایید مدارک
                  </>
                )}
              </Badge>
              <Badge variant="info" size="sm">
                <ShieldCheck size={12} className="ml-1" />
                امتیاز اعتماد: {(summary?.trustScore ?? 95).toLocaleString("fa-IR")}
              </Badge>
              <Link href="/chat" onClick={playClickTick}>
                <Button variant="ghost" size="sm">
                  <MessageSquare size={15} />
                  پیام‌ها
                </Button>
              </Link>
            </div>
          }
        />

        {loading ? (
          <KpiSkeleton count={6} />
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {kpis.map((stat) => (
              <Link
                key={stat.label}
                href={stat.href}
                onClick={playClickTick}
                className="surface-card surface-card-hover card-lift block p-4"
              >
                <div className={`${stat.color} mb-2`}>{stat.icon}</div>
                <div className="num-tabular truncate text-base font-bold text-text" dir="ltr">
                  {stat.value}
                </div>
                <div className="mt-1 text-xs font-medium text-text-secondary">{stat.label}</div>
                <div className="mt-0.5 text-[11px] text-text-muted">{stat.hint}</div>
              </Link>
            ))}
          </div>
        )}

        <Link
          href="/specialist/services"
          onClick={playClickTick}
          className="surface-card surface-card-hover card-lift block p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-text">نحوه ارائه خدمات</h2>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                آنلاین، حضوری یا در محل مشتری — فقط تنظیمات مرتبط هر خدمت نمایش داده می‌شود.
              </p>
            </div>
            <ChevronLeft size={16} className="shrink-0 text-text-faint" />
          </div>
        </Link>

        <section>
          <SectionHeader
            icon={<Search size={16} />}
            title="فرصت‌های جدید بازار خدمات"
            href="/specialist/opportunities"
            hrefLabel="مشاهده تمامی فرصت‌ها"
          />

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : opportunities.length === 0 ? (
            <div className="surface-card">
              <EmptyState
                icon={<Search size={32} />}
                title="درخواست جدیدی یافت نشد"
                description="به‌زودی درخواست‌های جدید کارفرمایان در این بخش قرار می‌گیرد."
              />
            </div>
          ) : (
            <div className="space-y-3">
              {opportunities.slice(0, 4).map((opp) => (
                <RequestCard
                  key={opp.id}
                  href={`/specialist/opportunities/${opp.id}`}
                  title={opp.title}
                  description={opp.description}
                  categoryName={opp.categoryName}
                  isUrgent={opp.isUrgent}
                  offerCount={opp.offerCount}
                  createdAt={opp.createdAt}
                  budgetMin={opp.budgetMin}
                  budgetMax={opp.budgetMax}
                  location={[opp.provinceName, opp.cityName].filter(Boolean).join("، ") || undefined}
                  onClick={playClickTick}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </AppPage>
  );
}
