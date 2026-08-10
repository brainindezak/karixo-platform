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
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";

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
  createdAt: string;
}

export default function SpecialistDashboard() {
  const router = useRouter();
  const session = useCurrentUser();
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [offersCount, setOffersCount] = useState(0);
  const [rating, setRating] = useState<number | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("all");

  // Same specialist identity convention as the /specialist/offers page.
  const SPECIALIST_ID = "spc_001";

  const handleLogout = () => {
    session.logout();
    router.push("/login");
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/requests?status=waiting_for_offers", { headers: authHeaders() });
        const data = await res.json();
        if (!active) return;
        if (data.success) {
          // Combine with offers_received for variety
          const res2 = await fetch("/api/requests?status=offers_received", { headers: authHeaders() });
          const data2 = await res2.json();
          const combined = [
            ...(data.data?.requests || []),
            ...(data2.data?.requests || []),
          ];
          setOpportunities(combined);
        }
      } catch {
        // Use mock silently
      } finally {
        if (active) setLoading(false);
      }
    })();

    // Live stats from the app's own APIs — no invented figures.
    fetch(`/api/offers?specialistId=${SPECIALIST_ID}`)
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setOffersCount(d.data.offers?.length || 0);
      })
      .catch(() => undefined);

    fetch(`/api/reviews?specialistId=${SPECIALIST_ID}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active || !d.success) return;
        const list: Array<{ rating: number }> = d.data || [];
        setReviewCount(list.length);
        if (list.length > 0) {
          setRating(list.reduce((sum, rv) => sum + rv.rating, 0) / list.length);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  const stats = [
    { label: "فرصت‌های موجود", value: opportunities.length.toLocaleString("fa-IR"), icon: <FileText size={20} />, color: "text-accent" },
    { label: "پیشنهادهای من", value: offersCount.toLocaleString("fa-IR"), icon: <Briefcase size={20} />, color: "text-warning" },
    {
      label: "امتیاز",
      value: rating !== null ? rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 }) : "—",
      icon: <Star size={20} />,
      color: "text-warning",
    },
    { label: "نظرات دریافتی", value: reviewCount.toLocaleString("fa-IR"), icon: <MessageSquare size={20} />, color: "text-success" },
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
        {/* Welcome & Verification status */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold">
              سلام، {session.user?.firstName || "متخصص"} {session.user?.lastName || ""}
            </h1>
            <p className="text-sm text-text-secondary mt-1">فرصت‌های جدید را بررسی کنید و پیشنهاد دهید</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="success">
              <CheckCircle size={12} className="ml-1" />
              احراز هویت شده
            </Badge>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {stats.map((stat, i) => (
            <div key={i} className="bg-surface border border-border rounded-3xl p-5">
              <div className={`${stat.color} mb-2`}>{stat.icon}</div>
              <div className="text-2xl font-bold">{stat.value}</div>
              <div className="text-xs text-text-muted mt-1">{stat.label}</div>
            </div>
          ))}
        </div>

        {/* Opportunities */}
        <div className="mb-8">
          <h2 className="text-lg font-bold mb-4">فرصت‌های جدید</h2>
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : opportunities.length === 0 ? (
            <EmptyState icon={<Search size={40} />}
              title="فرصتی یافت نشد"
              description="در حال حاضر درخواست جدیدی برای تخصص شما وجود ندارد."
            />
          ) : (
            <div className="space-y-4">
              {opportunities.map((opp) => (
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
                          بودجه: {opp.budgetMin?.toLocaleString("fa-IR")} - {opp.budgetMax?.toLocaleString("fa-IR")} تومان
                        </span>
                        <span className="text-xs text-text-muted">
                          {opp.offerCount} پیشنهاد
                        </span>
                      </div>
                    </div>
                    <ChevronLeft size={18} className="text-text-faint shrink-0 mt-1" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Quick actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link
            href="/specialist/profile"
            className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-accent">
              <Award size={22} />
            </div>
            <div>
              <h3 className="font-bold text-sm">پروفایل من</h3>
              <p className="text-xs text-text-muted">ویرایش مهارت‌ها و نمونه کارها</p>
            </div>
          </Link>

          <Link
            href="/specialist/verification"
            className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-success/10 flex items-center justify-center text-success">
              <CheckCircle size={22} />
            </div>
            <div>
              <h3 className="font-bold text-sm">احراز هویت</h3>
              <p className="text-xs text-text-muted">مدارک و تاییدیه‌ها</p>
            </div>
          </Link>

          <Link
            href="/specialist/offers"
            className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-accent">
              <FileText size={22} />
            </div>
            <div>
              <h3 className="font-bold text-sm">پیشنهادهای من</h3>
              <p className="text-xs text-text-muted">پیگیری وضعیت پیشنهادات ارسالی</p>
            </div>
          </Link>

          <Link
            href="/specialist/earnings"
            className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-warning/10 flex items-center justify-center text-warning">
              <DollarSign size={22} />
            </div>
            <div>
              <h3 className="font-bold text-sm">درآمد و تسویه</h3>
              <p className="text-xs text-text-muted">گزارش مالی و درخواست تسویه</p>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
