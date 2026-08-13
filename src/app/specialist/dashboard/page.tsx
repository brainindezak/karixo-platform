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
  UserRound,
  Send,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";

// ─── KARIXO SPECIALIST DASHBOARD ───────────────────────────────────────────
// Professional specialist home: KPIs and actions are 100% derived from the
// session + PostgreSQL (summary API) — no hardcoded specialist ids, no
// customer actions, no invented figures.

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
    // Mission rule: logout always lands on the public landing page.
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
      label: "فرصت‌های جدید",
      value: (summary?.newOpportunities ?? 0).toLocaleString("fa-IR"),
      hint: "درخواست جدید مناسب شما",
      icon: <FileText size={20} />,
      color: "text-accent",
      href: "/specialist/opportunities",
    },
    {
      label: "پیشنهادهای فعال",
      value: (summary?.activeOffers ?? 0).toLocaleString("fa-IR"),
      hint: "پیشنهاد در انتظار پاسخ",
      icon: <Clock size={20} />,
      color: "text-warning",
      href: "/specialist/offers?tab=pending",
    },
    {
      label: "پروژه‌های فعال",
      value: (summary?.activeProjects ?? 0).toLocaleString("fa-IR"),
      hint: "پروژه در حال انجام",
      icon: <Briefcase size={20} />,
      color: "text-info",
      href: "/specialist/projects",
    },
    {
      label: "مدیریت رزرو",
      value: "رزرو آنلاین",
      hint: "زمان‌های کاری و رزرو",
      icon: <Clock size={20} />,
      color: "text-accent",
      href: "/specialist/booking",
    },
    {
      label: "درآمد ماه جاری",
      value: formatToman(summary?.monthlyEarnings ?? 0),
      hint: "آزادسازی‌شده در ۳۰ روز اخیر",
      icon: <TrendingUp size={20} />,
      color: "text-success",
      href: "/specialist/earnings",
    },
    {
      label: "امتیاز",
      value:
        summary && summary.rating > 0
          ? summary.rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 })
          : "—",
      hint: `${(summary?.totalReviews ?? 0).toLocaleString("fa-IR")} نظر دریافتی`,
      icon: <Star size={20} />,
      color: "text-warning",
      href: summary?.id ? `/specialists/${summary.id}` : "/specialist/profile",
    },
  ];

  const actions = [
    {
      title: "مشاهده فرصت‌های کاری",
      description: "مرور درخواست‌های باز بازار",
      icon: <Search size={22} />,
      color: "text-accent bg-accent/10",
      href: "/specialist/opportunities",
    },
    {
      title: "درخواست‌های مناسب من",
      description: "فرصت‌های هم‌خوان با مهارت‌های شما",
      icon: <Sparkles size={22} />,
      color: "text-warning bg-warning/10",
      href: "/specialist/opportunities?recommended=1",
    },
    {
      title: "پیشنهادهای ارسال شده",
      description: "پیگیری وضعیت پیشنهادات",
      icon: <Send size={22} />,
      color: "text-accent bg-accent/10",
      href: "/specialist/offers",
    },
    {
      title: "پروژه‌های فعال",
      description: "پروژه‌های جاری و در حال انجام",
      icon: <Briefcase size={22} />,
      color: "text-info bg-info/10",
      href: "/specialist/projects",
    },
    {
      title: "درآمد و تسویه",
      description: "کیف پول، کارت بانکی و برداشت",
      icon: <Wallet size={22} />,
      color: "text-success bg-success/10",
      href: "/specialist/earnings",
    },
    {
      title: "پیام‌ها",
      description: "گفتگو با مشتریان",
      icon: <MessageSquare size={22} />,
      color: "text-accent bg-accent/10",
      href: "/chat",
    },
    {
      title: "پروفایل حرفه‌ای",
      description: "مهارت‌ها، نمونه‌کار و قیمت‌گذاری",
      icon: <UserRound size={22} />,
      color: "text-warning bg-warning/10",
      href: "/specialist/profile",
    },
  ];

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-accent text-xl font-black">کاریکسو</Link>
            <span className="text-text-faint">|</span>
            <span className="text-sm text-text-secondary">داشبورد متخصص</span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/chat">
              <Button variant="ghost" size="sm">
                <MessageSquare size={18} />
                پیام‌ها
              </Button>
            </Link>
            <Link href="/specialist/profile">
              <Button variant="ghost" size="sm">پروفایل</Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              خروج
            </Button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Welcome & status */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold">
              سلام، {summary?.name?.split(" ")[0] || session.user?.firstName || "متخصص"} 👋
            </h1>
            <p className="text-sm text-text-secondary mt-1">
              فرصت‌های جدید را بررسی کنید، پیشنهاد دهید و پروژه‌هایتان را پیگیری کنید
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {summary?.isAvailable && (
              <Badge variant="success">
                <span className="w-1.5 h-1.5 rounded-full bg-success mr-1" />
                آماده دریافت پروژه
              </Badge>
            )}
            <Badge variant={isVerified ? "success" : "warning"}>
              {isVerified ? (
                <>
                  <CheckCircle size={12} className="ml-1" />
                  متخصص تایید شده
                </>
              ) : (
                <>
                  <Clock size={12} className="ml-1" />
                  در انتظار تایید
                </>
              )}
            </Badge>
            <Badge variant="info">
              <ShieldCheck size={12} className="ml-1" />
              اعتماد {summary?.trustScore ?? 0} از ۱۰۰
            </Badge>
          </div>
        </div>

        {/* KPI cards */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
            {Array.from({ length: 6 }).map((_, i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
            {kpis.map((stat, i) => (
              <Link
                key={i}
                href={stat.href}
                className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all card-lift block"
              >
                <div className={`${stat.color} mb-2`}>{stat.icon}</div>
                <div className="text-lg font-bold truncate" dir="ltr">{stat.value}</div>
                <div className="text-xs text-text-muted mt-1">{stat.label}</div>
                <div className="text-[10px] text-text-faint mt-0.5">{stat.hint}</div>
              </Link>
            ))}
          </div>
        )}

        {/* Profile completion CTA (M14.1) */}
        {summary && summary.profileCompletionScore < 100 && (
          <Link
            href="/specialist/profile"
            className="block bg-gradient-to-l from-accent/15 to-accent/5 border border-accent/20 rounded-3xl p-5 mb-8 hover:border-accent/40 transition-colors"
          >
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-accent/15 flex items-center justify-center text-accent">
                  <UserRound size={20} />
                </div>
                <div>
                  <div className="font-bold text-sm">پروفایل شما {summary.profileCompletionScore.toLocaleString("fa-IR")}٪ تکمیل است</div>
                  <div className="text-xs text-text-secondary mt-0.5">
                    با تکمیل پروفایل، شانس دریافت پروژه بیشتری داشته باشید
                  </div>
                </div>
              </div>
              <div className="w-32">
                <div className="h-2 bg-bg rounded-full overflow-hidden">
                  <div className="h-full bg-accent rounded-full" style={{ width: `${summary.profileCompletionScore}%` }} />
                </div>
              </div>
              <Button size="sm">تکمیل پروفایل</Button>
            </div>
          </Link>
        )}

        {/* Quick actions */}
        <h2 className="text-lg font-bold mb-4">دسترسی سریع</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          {actions.map((action) => (
            <Link
              key={action.title}
              href={action.href}
              className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all card-lift flex items-center gap-4"
            >
              <div className={`w-12 h-12 rounded-2xl ${action.color} flex items-center justify-center shrink-0`}>
                {action.icon}
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-sm">{action.title}</h3>
                <p className="text-xs text-text-muted mt-0.5">{action.description}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Opportunities preview */}
        <div className="mb-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">فرصت‌های جدید بازار</h2>
            <Link href="/specialist/opportunities" className="text-sm text-accent hover:underline">
              مشاهده همه
            </Link>
          </div>
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : opportunities.length === 0 ? (
            <EmptyState
              icon={<Search size={40} />}
              title="فرصتی یافت نشد"
              description="در حال حاضر درخواست جدیدی در بازار ثبت نشده است."
            />
          ) : (
            <div className="space-y-4">
              {opportunities.slice(0, 4).map((opp) => (
                <Link
                  key={opp.id}
                  href={`/specialist/opportunities/${opp.id}`}
                  className="block bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all duration-200"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <h3 className="font-bold text-sm">{opp.title}</h3>
                        {opp.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                      </div>
                      <p className="text-xs text-text-secondary line-clamp-2 mb-3">{opp.description}</p>
                      <div className="flex items-center gap-3 flex-wrap">
                        <Badge variant="info" size="sm">{opp.categoryName}</Badge>
                        <span className="text-xs text-text-muted">
                          بودجه: {formatToman(opp.budgetMin ?? 0)} - {formatToman(opp.budgetMax ?? 0)}
                        </span>
                        <span className="text-xs text-text-muted">
                          {opp.offerCount.toLocaleString("fa-IR")} پیشنهاد
                        </span>
                        <span className="text-xs text-text-faint">{formatRelativeTime(opp.createdAt)}</span>
                      </div>
                    </div>
                    <ChevronLeft size={18} className="text-text-faint shrink-0 mt-1" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Active projects + pending offers */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Briefcase size={18} className="text-accent" />
                پروژه‌های فعال
              </h2>
              <Link href="/specialist/projects" className="text-sm text-accent hover:underline">
                همه
              </Link>
            </div>
            {loading ? (
              <CardSkeleton />
            ) : activeProjects.length === 0 ? (
              <EmptyState
                icon={<Briefcase size={36} />}
                title="پروژه فعالی ندارید"
                description="با ارسال پیشنهاد روی فرصت‌ها، اولین پروژه خود را شروع کنید."
              />
            ) : (
              <div className="space-y-3">
                {activeProjects.slice(0, 3).map((offer) => (
                  <Link
                    key={offer.id}
                    href={`/specialist/projects`}
                    className="block bg-surface border border-border rounded-3xl p-4 hover:border-border-light transition-all"
                  >
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <h4 className="font-bold text-sm truncate">{offer.requestTitle || "پروژه"}</h4>
                      <Badge variant="success" size="sm">
                        <CheckCircle size={11} className="ml-1" />
                        در جریان
                      </Badge>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-text-muted">
                      <span>{formatToman(offer.price)}</span>
                      <span>•</span>
                      <span>{offer.estimatedDays?.toLocaleString("fa-IR")} روز</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <Clock size={18} className="text-warning" />
                پیشنهادهای در انتظار
              </h2>
              <Link href="/specialist/offers" className="text-sm text-accent hover:underline">
                همه
              </Link>
            </div>
            {loading ? (
              <CardSkeleton />
            ) : pendingOffers.length === 0 ? (
              <EmptyState
                icon={<Send size={36} />}
                title="پیشنهاد در انتظاری ندارید"
                description="از بخش فرصت‌ها برای درخواست‌های جدید پیشنهاد ارسال کنید."
              />
            ) : (
              <div className="space-y-3">
                {pendingOffers.slice(0, 3).map((offer) => (
                  <Link
                    key={offer.id}
                    href={`/specialist/opportunities/${offer.requestId}`}
                    className="block bg-surface border border-border rounded-3xl p-4 hover:border-border-light transition-all"
                  >
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <h4 className="font-bold text-sm truncate">{offer.requestTitle || "درخواست"}</h4>
                      <Badge variant="warning" size="sm">
                        <Clock size={11} className="ml-1" />
                        در انتظار پاسخ
                      </Badge>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-text-muted">
                      <span>{formatToman(offer.price)}</span>
                      <span>•</span>
                      <span>{offer.estimatedDays?.toLocaleString("fa-IR")} روز</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Trust / status strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-surface border border-border rounded-3xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-warning/10 flex items-center justify-center text-warning">
              <Award size={22} />
            </div>
            <div>
              <div className="text-xs text-text-muted">پروژه‌های موفق</div>
              <div className="font-bold">{(summary?.completedJobs ?? 0).toLocaleString("fa-IR")} پروژه</div>
            </div>
          </div>
          <div className="bg-surface border border-border rounded-3xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-accent">
              <Clock size={22} />
            </div>
            <div>
              <div className="text-xs text-text-muted">سرعت پاسخگویی</div>
              <div className="font-bold">
                {summary?.responseTimeMinutes
                  ? `کمتر از ${summary.responseTimeMinutes.toLocaleString("fa-IR")} دقیقه`
                  : "—"}
              </div>
            </div>
          </div>
          <div className="bg-surface border border-border rounded-3xl p-5 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-success/10 flex items-center justify-center text-success">
              <DollarSign size={22} />
            </div>
            <div>
              <div className="text-xs text-text-muted">موجودی قابل برداشت</div>
              <div className="font-bold">{formatToman(summary?.availableBalance ?? 0)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
