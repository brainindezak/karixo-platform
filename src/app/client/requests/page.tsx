"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {ArrowRight, ChevronLeft, ClipboardList, FileText, Plus, Search} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { authHeaders } from "@/components/auth/session";
import { CardSkeleton } from "@/components/ui/Skeleton";

interface Request {
  id: string;
  title: string;
  description: string;
  status: string;
  offerCount: number;
  isUrgent: boolean;
  budgetMin: number;
  budgetMax: number;
  createdAt: string;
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
  customer_confirmed: { label: "تایید نهایی مشتری", variant: "success" },
  waiting_settlement: { label: "در انتظار تسویه", variant: "warning" },
  settled: { label: "تسویه شد", variant: "success" },
  cancelled: { label: "لغو شد", variant: "danger" },
};

export default function ClientRequestsPage() {
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("all");

  useEffect(() => {
    fetch("/api/requests", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setRequests(d.data.requests);
      })
      .finally(() => setLoading(false));
  }, []);

  const filtered = requests.filter((r) => {
    if (activeTab !== "all" && r.status !== activeTab) return false;
    if (search && !r.title.includes(search) && !r.description.includes(search)) return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">درخواست‌های من</h1>
          <Link href="/client/create-request">
            <Button size="sm">
              <Plus size={14} />
              جدید
            </Button>
          </Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-6">
          <Input
            placeholder="جستجو در درخواست‌ها..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            icon={<Search size={18} />}
          />
        </div>

        <Tabs
          tabs={[
            { id: "all", label: "همه" },
            { id: "waiting_for_offers", label: "در انتظار پیشنهاد" },
            { id: "offers_received", label: "پیشنهادات جدید" },
            { id: "settled", label: "تکمیل شده" },
            { id: "cancelled", label: "لغو شده" },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={<ClipboardList size={40} />}
              title="درخواستی یافت نشد"
              description="فیلترها را تغییر دهید یا درخواست جدید ثبت کنید"
              action={
                <Link href="/client/create-request">
                  <Button>ثبت درخواست جدید</Button>
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {filtered.map((req) => {
                const status = statusMap[req.status] || { label: req.status, variant: "default" as const };
                return (
                  <Link
                    key={req.id}
                    href={`/client/requests/${req.id}`}
                    className="block bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <h3 className="font-bold text-sm">{req.title}</h3>
                          {req.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                        </div>
                        <p className="text-xs text-text-secondary line-clamp-1 mb-3">{req.description}</p>
                        <div className="flex items-center gap-3 flex-wrap">
                          <Badge variant={status.variant} size="sm">{status.label}</Badge>
                          <span className="text-xs text-text-muted flex items-center gap-1">
                            <FileText size={12} />
                            {req.offerCount.toLocaleString("fa-IR")} پیشنهاد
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
