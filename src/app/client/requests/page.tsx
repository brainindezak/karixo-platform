"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ClipboardList, FileText, Plus, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { authHeaders } from "@/components/auth/session";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { formatRelativeTime } from "@/core/utils/jalali";
import { playClickTick } from "@/core/sound/soundEngine";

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
    <div className="min-h-screen bg-[#050507] text-white flex flex-col">
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <FileText size={16} className="text-blue-400" />
            <span>مدیریت درخواست‌ها و سفارش‌های من</span>
          </div>
          <Link href="/client/create-request" onClick={playClickTick}>
            <Button size="sm" className="cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs">
              <Plus size={14} className="ml-1" />
              سفارش جدید
            </Button>
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full space-y-6">
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-2.5">
          <Input
            placeholder="جستجو در عناوین و شرح سفارش‌ها..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            icon={<Search size={16} />}
            className="bg-transparent border-0"
          />
        </div>

        <Tabs
          tabs={[
            { id: "all", label: "همه سفارش‌ها" },
            { id: "waiting_for_offers", label: "در انتظار آفر" },
            { id: "offers_received", label: "پیشنهادهای جدید" },
            { id: "settled", label: "تکمیل و تسویه شده" },
            { id: "cancelled", label: "لغو شده" },
          ]}
          activeTab={activeTab}
          onChange={(tab) => {
            playClickTick();
            setActiveTab(tab);
          }}
        >
          {loading ? (
            <div className="space-y-3 pt-4">
              {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="pt-4">
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
                <EmptyState
                  icon={<ClipboardList size={36} className="text-zinc-600" />}
                  title="سفارشی در این وضعیت یافت نشد"
                  description="فیلترها را تغییر دهید یا سفارش جدیدی ثبت کنید."
                  action={
                    <Link href="/client/create-request">
                      <Button className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl">ثبت سفارش جدید</Button>
                    </Link>
                  }
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-4">
              {filtered.map((req) => {
                const status = statusMap[req.status] || { label: req.status, variant: "default" as const };
                return (
                  <Link
                    key={req.id}
                    href={`/client/requests/${req.id}`}
                    onClick={playClickTick}
                    className="block bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 hover:border-blue-500/40 hover:bg-zinc-900/90 transition-all card-lift"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <h3 className="font-bold text-sm text-white">{req.title}</h3>
                          {req.isUrgent && <Badge variant="danger" size="sm">فوری</Badge>}
                        </div>
                        <p className="text-xs text-zinc-400 line-clamp-1 mb-3">{req.description}</p>
                        <div className="flex items-center gap-3 flex-wrap text-xs text-zinc-400">
                          <Badge variant={status.variant} size="sm">{status.label}</Badge>
                          <span>{req.offerCount.toLocaleString("fa-IR")} پیشنهاد</span>
                          <span className="text-zinc-500">{formatRelativeTime(req.createdAt)}</span>
                        </div>
                      </div>
                      <ChevronLeft size={16} className="text-zinc-500 shrink-0 mt-1" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Tabs>
      </main>
    </div>
  );
}
