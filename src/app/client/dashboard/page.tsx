"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {AlertCircle, CheckCircle, ChevronLeft, ClipboardList, Clock, FileText, Filter, MessageSquare, Plus, Search, Star, XCircle} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ToastContainer } from "@/components/ui/Toast";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import { authHeaders } from "@/components/auth/session";

interface Request {
  id: string;
  title: string;
  description: string;
  categoryName: string;
  serviceName: string;
  status: string;
  offerCount: number;
  isUrgent: boolean;
  createdAt: string;
  budgetMin: number;
  budgetMax: number;
}

type StatusVariant = "default" | "success" | "warning" | "danger" | "info" | "accent";
const statusMap: Record<string, { label: string; variant: StatusVariant }> = {
  created: { label: "ایجاد شده", variant: "default" },
  waiting_for_offers: { label: "در انتظار پیشنهاد", variant: "warning" },
  offers_received: { label: "دریافت پیشنهاد", variant: "info" },
  specialist_selected: { label: "متخصص انتخاب شد", variant: "accent" },
  waiting_payment: { label: "در انتظار پرداخت", variant: "warning" },
  payment_confirmed: { label: "پرداخت تایید شد", variant: "success" },
  contact_unlocked: { label: "اطلاعات تماس آزاد", variant: "success" },
  service_started: { label: "خدمات آغاز شد", variant: "info" },
  service_completed: { label: "خدمات تکمیل شد", variant: "success" },
  waiting_settlement: { label: "در انتظار تسویه", variant: "warning" },
  settled: { label: "تسویه شد", variant: "success" },
  disputed: { label: "مورد اختلاف", variant: "danger" },
  cancelled: { label: "لغو شد", variant: "danger" },
};

export default function ClientDashboard() {
  const router = useRouter();
  const session = useCurrentUser();
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("all");

  const handleLogout = () => {
    session.logout();
    router.push("/login");
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/requests", { headers: authHeaders() });
        const data = await res.json();
        if (active && data.success) setRequests(data.data.requests);
      } catch {
        // Use mock data silently
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filteredRequests = activeTab === "all"
    ? requests
    : requests.filter((r) => r.status === activeTab);

  const activeCount = requests.filter((r) =>
    ["waiting_for_offers", "offers_received", "specialist_selected", "service_started"].includes(r.status)
  ).length;

  const stats = [
    { label: "درخواست‌های فعال", value: activeCount, icon: <Clock size={20} />, color: "text-accent" },
    { label: "تکمیل شده", value: requests.filter((r) => r.status === "settled").length, icon: <CheckCircle size={20} />, color: "text-success" },
    { label: "پیشنهادات", value: requests.reduce((sum, r) => sum + r.offerCount, 0), icon: <FileText size={20} />, color: "text-warning" },
    { label: "لغو شده", value: requests.filter((r) => r.status === "cancelled").length, icon: <XCircle size={20} />, color: "text-danger" },
  ];

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      {/* Header */}
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-accent text-xl font-black">کاریکسو</Link>
            <span className="text-text-faint">|</span>
            <span className="text-sm text-text-secondary">داشبورد مشتری</span>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/chat">
              <Button variant="ghost" size="sm">
                <MessageSquare size={18} />
                پیام‌ها
              </Button>
            </Link>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              خروج
            </Button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Welcome */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold">
              سلام، {session.user?.firstName || "کاربر"} {session.user?.lastName || ""}
            </h1>
            <p className="text-sm text-text-secondary mt-1">درخواست‌های خدمات خود را مدیریت کنید</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/client/favorites">
              <Button variant="outline" size="lg">
                <Star size={18} />
                ذخیره‌شده‌ها
              </Button>
            </Link>
            <Link href="/client/create-request">
              <Button size="lg">
                <Plus size={18} />
                درخواست جدید
              </Button>
            </Link>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          {stats.map((stat, i) => (
            <div key={i} className="bg-surface border border-border rounded-3xl p-5">
              <div className={`${stat.color} mb-2`}>{stat.icon}</div>
              <div className="text-2xl font-bold">{stat.value.toLocaleString("fa-IR")}</div>
              <div className="text-xs text-text-muted mt-1">{stat.label}</div>
            </div>
          ))}
        </div>

        {/* Requests */}
        <Tabs
          tabs={[
            { id: "all", label: "همه" },
            { id: "waiting_for_offers", label: "فعال", count: activeCount },
            { id: "offers_received", label: "پیشنهادات" },
            { id: "settled", label: "تکمیل شده" },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : filteredRequests.length === 0 ? (
            <EmptyState icon={<ClipboardList size={40} />}
              title="درخواستی یافت نشد"
              description="هنوز هیچ درخواستی ثبت نکرده‌اید. اولین درخواست خود را ایجاد کنید."
              action={
                <Link href="/client/create-request">
                  <Button>ثبت درخواست جدید</Button>
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              {filteredRequests.map((req) => {
                const status = statusMap[req.status] || { label: req.status, variant: "default" as const };
                return (
                  <Link
                    key={req.id}
                    href={`/client/requests/${req.id}`}
                    className="block bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all duration-200"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <h3 className="font-bold text-sm">{req.title}</h3>
                          {req.isUrgent && (
                            <Badge variant="danger" size="sm">فوری</Badge>
                          )}
                        </div>
                        <p className="text-xs text-text-secondary line-clamp-1 mb-3">{req.description}</p>
                        <div className="flex items-center gap-3 flex-wrap">
                          <Badge variant={status.variant} size="sm">
                            {status.label}
                          </Badge>
                          <span className="text-xs text-text-muted flex items-center gap-1">
                            <FileText size={12} />
                            {req.offerCount.toLocaleString("fa-IR")} پیشنهاد
                          </span>
                          <span className="text-xs text-text-muted">
                            {req.budgetMin?.toLocaleString("fa-IR")} - {req.budgetMax?.toLocaleString("fa-IR")} تومان
                          </span>
                        </div>
                      </div>
                      <ChevronLeft size={18} className="text-text-faint shrink-0 mt-1" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}
