"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  CheckCircle,
  ChevronLeft,
  DollarSign,
  Award,
  FileText,
  MessageSquare,
  Search,
  Star,
  ShieldCheck,
  Clock,
  TrendingUp,
  Wallet,
  Sparkles,
  ArrowLeft,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";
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

interface Offer {
  id: string;
  requestId: string;
  price: number;
  estimatedDays: number | null;
  description: string | null;
  status: string;
  requestTitle: string | null;
  createdAt: string;
}

export default function SpecialistDashboard() {
  const router = useRouter();
  const session = useCurrentUser();

  const [summary, setSummary] = useState<Summary | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [activeProjects, setActiveProjects] = useState<Offer[]>([]);
  const [pendingOffers, setPendingOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);

  const handleLogout = () => {
    session.logout();
    router.push("/");
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [summaryRes, oppRes, activeRes, pendingRes] = await Promise.all([
          fetch("/api/specialists/me/summary", { headers: authHeaders() }).then((r) => r.json()),
          fetch("/api/requests", { headers: authHeaders() }).then((r) => r.json()),
          fetch("/api/offers?status=accepted", { headers: authHeaders() }).then((r) => r.json()),
          fetch("/api/offers?status=pending", { headers: authHeaders() }).then((r) => r.json()),
        ]);
        if (!active) return;
        if (summaryRes.success) setSummary(summaryRes.data);
        if (oppRes.success) setOpportunities(oppRes.data.requests || []);
        if (activeRes.success) setActiveProjects(activeRes.data.offers || []);
        if (pendingRes.success) setPendingOffers(pendingRes.data.offers || []);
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

  const kpis = [
    {
      label: "فرصت‌های کاری",
      value: (summary?.newOpportunities ?? 0).toLocaleString("fa-IR"),
      hint: "درخواست باز در بازار",
      icon: <FileText size={18} />,
      color: "text-blue-400",
      href: "/specialist/opportunities",
    },
    {
      label: "پیشنهادهای فعال",
      value: (summary?.activeOffers ?? 0).toLocaleString("fa-IR"),
      hint: "آفر در انتظار پاسخ",
      icon: <Clock size={18} />,
      color: "text-amber-400",
      href: "/specialist/offers",
    },
    {
      label: "پروژه‌های در حال اجرا",
      value: (summary?.activeProjects ?? 0).toLocaleString("fa-IR"),
      hint: "پروژه فعال",
      icon: <Briefcase size={18} />,
      color: "text-cyan-400",
      href: "/specialist/projects",
    },
    {
      label: "درآمد ماه جاری",
      value: formatToman(summary?.monthlyEarnings ?? 0),
      hint: "تسویه شده در ۳۰ روز",
      icon: <TrendingUp size={18} />,
      color: "text-emerald-400",
      href: "/specialist/earnings",
    },
    {
      label: "امتیاز عملکرد",
      value:
        summary && summary.rating > 0
          ? summary.rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 })
          : "۵.۰",
      hint: `${(summary?.totalReviews ?? 0).toLocaleString("fa-IR")} نظر ثبت شده`,
      icon: <Star size={18} />,
      color: "text-amber-400",
      href: summary?.id ? `/specialists/${summary.id}` : "/specialist/profile",
    },
    {
      label: "مبالغ تسویه‌شده",
      value: formatToman(summary?.availableBalance ?? 0),
      hint: "قابل واریز به شبا",
      icon: <Wallet size={18} />,
      color: "text-emerald-400",
      href: "/specialist/earnings",
    },
  ];

  return (
    <div className="min-h-screen w-full bg-[#050507] text-white flex flex-col">
      <ToastContainer />

      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="text-white text-lg font-black tracking-tight flex items-center gap-2 shrink-0">
              <span className="text-blue-500">✦</span>
              کاریکسو
            </Link>
            <span className="text-zinc-700 hidden sm:inline">|</span>
            <span className="text-xs font-medium text-zinc-400 hidden sm:inline">میز کار متخصص</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <Link href="/chat" onClick={playClickTick}>
              <Button variant="ghost" size="sm" className="text-xs text-zinc-300 hover:text-white">
                <MessageSquare size={15} className="ml-1" />
                <span className="hidden sm:inline">پیام‌ها</span>
              </Button>
            </Link>
            <Link href="/specialist/services" onClick={playClickTick}>
              <Button variant="ghost" size="sm" className="text-xs text-zinc-300 hover:text-white hidden sm:inline-flex">نحوه ارائه</Button>
            </Link>
            <Link href="/specialist/profile" onClick={playClickTick}>
              <Button variant="ghost" size="sm" className="text-xs text-zinc-300 hover:text-white">پروفایل</Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout} className="text-xs text-red-400 hover:bg-red-500/10">
              خروج
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8 flex-1 w-full min-w-0">
        {/* Welcome & Status Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs font-bold text-blue-400 mb-2">
              <Sparkles size={13} />
              <span>پنل تخصصی و فرصت‌های شغلی</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              سلام، {summary?.name?.split(" ")[0] || session.user?.firstName || "متخصص"} گرامی 👋
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              فرصت‌های جدید را بررسی کنید، برای درخواست‌ها آفر ارسال کنید و درآمد ثبت‌شده و تسویه را شفاف پیگیری کنید.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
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
              امتیاز اعتماد: {summary?.trustScore ?? 95}
            </Badge>
          </div>
        </div>

        {/* KPI Cards Grid */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {kpis.map((stat, i) => (
              <Link
                key={i}
                href={stat.href}
                onClick={playClickTick}
                className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 hover:border-blue-500/40 transition-all card-lift block"
              >
                <div className={`${stat.color} mb-2`}>{stat.icon}</div>
                <div className="text-base font-bold text-white truncate" dir="ltr">{stat.value}</div>
                <div className="text-xs font-medium text-zinc-300 mt-1">{stat.label}</div>
                <div className="text-[10px] text-zinc-400 mt-0.5">{stat.hint}</div>
              </Link>
            ))}
          </div>
        )}

        <Link
          href="/specialist/services"
          onClick={playClickTick}
          className="block bg-zinc-900/60 border border-zinc-800/80 hover:border-blue-500/40 rounded-3xl p-5 card-lift"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">نحوه ارائه خدمات</h2>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                آنلاین، حضوری یا در محل مشتری — فقط تنظیمات مرتبط هر خدمت نمایش داده می‌شود.
              </p>
            </div>
            <ChevronLeft size={16} className="text-zinc-500 shrink-0" />
          </div>
        </Link>

        {/* Opportunities Feed Preview */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Search size={16} className="text-blue-400" />
              <span>فرصت‌های جدید بازار خدمات</span>
            </h2>
            <Link href="/specialist/opportunities" onClick={playClickTick} className="text-xs font-bold text-blue-400 hover:underline">
              مشاهده تمامی فرصت‌ها ←
            </Link>
          </div>

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : opportunities.length === 0 ? (
            <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
              <EmptyState
                icon={<Search size={36} className="text-zinc-600" />}
                title="درخواست جدیدی یافت نشد"
                description="به‌زودی درخواست‌های جدید کارفرمایان در این بخش قرار می‌گیرد."
              />
            </div>
          ) : (
            <div className="space-y-3">
              {opportunities.slice(0, 4).map((opp) => (
                <Link
                  key={opp.id}
                  href={`/specialist/opportunities/${opp.id}`}
                  onClick={playClickTick}
                  className="block bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 sm:p-5 hover:border-blue-500/40 hover:bg-zinc-900/90 transition-all card-lift"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <h3 className="font-bold text-sm text-white">{opp.title}</h3>
                        {opp.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                      </div>
                      <p className="text-xs text-zinc-400 line-clamp-2 mb-3 leading-relaxed">{opp.description}</p>
                      <div className="flex items-center gap-3 flex-wrap text-xs text-zinc-400">
                        <Badge variant="info" size="sm">{opp.categoryName}</Badge>
                        <span className="text-emerald-400 font-bold">
                          بودجه: {formatToman(opp.budgetMin ?? 0)} - {formatToman(opp.budgetMax ?? 0)}
                        </span>
                        <span>{opp.offerCount.toLocaleString("fa-IR")} پیشنهاد</span>
                        <span className="text-zinc-400">{formatRelativeTime(opp.createdAt)}</span>
                      </div>
                    </div>
                    <ChevronLeft size={16} className="text-zinc-500 shrink-0 mt-1" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
