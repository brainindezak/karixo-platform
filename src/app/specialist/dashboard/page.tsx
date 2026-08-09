"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  FileText,
  MessageSquare,
  Star,
  Clock,
  CheckCircle,
  TrendingUp,
  ChevronLeft,
  DollarSign,
  Award,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";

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
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("all");
  const [user, setUser] = useState<{ firstName?: string; lastName?: string }>({});

  useEffect(() => {
    const stored = localStorage.getItem("karixo_user");
    if (stored) setUser(JSON.parse(stored));
    fetchOpportunities();
  }, []);

  const fetchOpportunities = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/requests?status=waiting_for_offers");
      const data = await res.json();
      if (data.success) {
        // Combine with offers_received for variety
        const res2 = await fetch("/api/requests?status=offers_received");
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
      setLoading(false);
    }
  };

  const stats = [
    { label: "فرصت‌های موجود", value: opportunities.length, icon: <FileText size={20} />, color: "text-[#3b82f6]" },
    { label: "پروژه‌های فعال", value: 3, icon: <Clock size={20} />, color: "text-[#f59e0b]" },
    { label: "تکمیل شده", value: 230, icon: <CheckCircle size={20} />, color: "text-[#22c55e]" },
    { label: "امتیاز", value: "۴.۷", icon: <Star size={20} />, color: "text-[#f59e0b]", isRating: true },
  ];

  return (
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-[#3b82f6] text-xl font-black">کاریکسو</Link>
            <span className="text-[#52525b]">|</span>
            <span className="text-sm text-[#a1a1aa]">داشبورد متخصص</span>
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
            <Link href="/login">
              <Button variant="ghost" size="sm">خروج</Button>
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Welcome & Verification status */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold">
              سلام، {user.firstName || "متخصص"} {user.lastName || ""} 👋
            </h1>
            <p className="text-sm text-[#a1a1aa] mt-1">فرصت‌های جدید را بررسی کنید و پیشنهاد دهید</p>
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
            <div key={i} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5">
              <div className={`${stat.color} mb-2`}>{stat.icon}</div>
              <div className="text-2xl font-bold">
                {stat.isRating ? stat.value : Number(stat.value).toLocaleString("fa-IR")}
              </div>
              <div className="text-xs text-[#71717a] mt-1">{stat.label}</div>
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
            <EmptyState
              icon="🔍"
              title="فرصتی یافت نشد"
              description="در حال حاضر درخواست جدیدی برای تخصص شما وجود ندارد."
            />
          ) : (
            <div className="space-y-4">
              {opportunities.map((opp) => (
                <Link
                  key={opp.id}
                  href={`/specialist/opportunities/${opp.id}`}
                  className="block bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all duration-200"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <h3 className="font-bold text-sm">{opp.title}</h3>
                        {opp.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                      </div>
                      <p className="text-xs text-[#a1a1aa] line-clamp-2 mb-3">{opp.description}</p>
                      <div className="flex items-center gap-3 flex-wrap">
                        <Badge variant="info" size="sm">{opp.categoryName}</Badge>
                        <span className="text-xs text-[#71717a]">
                          بودجه: {opp.budgetMin?.toLocaleString("fa-IR")} - {opp.budgetMax?.toLocaleString("fa-IR")} تومان
                        </span>
                        <span className="text-xs text-[#71717a]">
                          {opp.offerCount} پیشنهاد
                        </span>
                      </div>
                    </div>
                    <ChevronLeft size={18} className="text-[#52525b] shrink-0 mt-1" />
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
            className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#3b82f6]/10 flex items-center justify-center text-[#3b82f6]">
              <Award size={22} />
            </div>
            <div>
              <h3 className="font-bold text-sm">پروفایل من</h3>
              <p className="text-xs text-[#71717a]">ویرایش مهارت‌ها و نمونه کارها</p>
            </div>
          </Link>

          <Link
            href="/specialist/verification"
            className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#22c55e]/10 flex items-center justify-center text-[#22c55e]">
              <CheckCircle size={22} />
            </div>
            <div>
              <h3 className="font-bold text-sm">احراز هویت</h3>
              <p className="text-xs text-[#71717a]">مدارک و تاییدیه‌ها</p>
            </div>
          </Link>

          <Link
            href="/specialist/offers"
            className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#3b82f6]/10 flex items-center justify-center text-[#3b82f6]">
              <FileText size={22} />
            </div>
            <div>
              <h3 className="font-bold text-sm">پیشنهادهای من</h3>
              <p className="text-xs text-[#71717a]">پیگیری وضعیت پیشنهادات ارسالی</p>
            </div>
          </Link>

          <Link
            href="/specialist/earnings"
            className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all flex items-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#f59e0b]/10 flex items-center justify-center text-[#f59e0b]">
              <DollarSign size={22} />
            </div>
            <div>
              <h3 className="font-bold text-sm">درآمد و تسویه</h3>
              <p className="text-xs text-[#71717a]">گزارش مالی و درخواست تسویه</p>
            </div>
          </Link>
        </div>
      </div>
    </div>
  );
}
