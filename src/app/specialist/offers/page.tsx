"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {ArrowRight, CheckCircle, ChevronLeft, Clock, FileText, Send, XCircle} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";
import { authHeaders } from "@/components/auth/session";

interface Offer {
  id: string;
  requestId: string;
  price: number;
  estimatedDays: number;
  description: string;
  status: string;
  createdAt: string;
}

type StatusVariant = "default" | "success" | "warning" | "danger" | "info";
const statusMap: Record<string, { label: string; variant: StatusVariant; icon: React.ReactNode }> = {
  pending: { label: "در انتظار پاسخ", variant: "warning", icon: <Clock size={12} /> },
  accepted: { label: "پذیرفته شد", variant: "success", icon: <CheckCircle size={12} /> },
  rejected: { label: "رد شد", variant: "danger", icon: <XCircle size={12} /> },
  withdrawn: { label: "پس گرفته شد", variant: "default", icon: <XCircle size={12} /> },
};

export default function SpecialistOffersPage() {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("all");

  useEffect(() => {
    fetch("/api/offers?specialistId=spc_001", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setOffers(d.data.offers || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const filtered = activeTab === "all" ? offers : offers.filter((o) => o.status === activeTab);

  const totalValue = offers
    .filter((o) => o.status === "accepted")
    .reduce((sum, o) => sum + Number(o.price || 0), 0);

  return (
    <div className="min-h-screen bg-bg">
      <header className="sticky top-0 z-30 border-b border-surface bg-bg/80 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">پیشنهادهای من</h1>
          <Link href="/specialist/opportunities">
            <Button size="sm" variant="outline">فرصت‌ها</Button>
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: "کل پیشنهادها", value: offers.length.toLocaleString("fa-IR"), color: "text-accent" },
            { label: "در انتظار", value: offers.filter((o) => o.status === "pending").length.toLocaleString("fa-IR"), color: "text-warning" },
            { label: "پذیرفته شده", value: offers.filter((o) => o.status === "accepted").length.toLocaleString("fa-IR"), color: "text-success" },
            { label: "ارزش موفق", value: formatToman(totalValue), color: "text-success" },
          ].map((stat) => (
            <div key={stat.label} className="bg-surface border border-border rounded-3xl p-5">
              <div className={`text-lg font-bold ${stat.color}`}>{stat.value}</div>
              <div className="text-xs text-text-muted mt-1">{stat.label}</div>
            </div>
          ))}
        </div>

        <Tabs
          tabs={[
            { id: "all", label: "همه", count: offers.length },
            { id: "pending", label: "در انتظار", count: offers.filter((o) => o.status === "pending").length },
            { id: "accepted", label: "پذیرفته شده", count: offers.filter((o) => o.status === "accepted").length },
            { id: "rejected", label: "رد شده", count: offers.filter((o) => o.status === "rejected").length },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState icon={<Send size={40} />}
              title="پیشنهادی یافت نشد"
              description="از بخش فرصت‌ها برای درخواست‌های جدید پیشنهاد ارسال کنید"
              action={
                <Link href="/specialist/opportunities">
                  <Button>مشاهده فرصت‌ها</Button>
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {filtered.map((offer) => {
                const status = statusMap[offer.status] || statusMap.pending;
                return (
                  <Link
                    key={offer.id}
                    href={`/specialist/opportunities/${offer.requestId}`}
                    className="block bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-2">
                          <Badge variant={status.variant} size="sm">
                            <span className="flex items-center gap-1">{status.icon}{status.label}</span>
                          </Badge>
                          <span className="text-xs text-text-muted font-mono">{offer.requestId}</span>
                        </div>
                        <p className="text-sm text-text-secondary line-clamp-2 leading-relaxed mb-3">
                          {offer.description}
                        </p>
                        <div className="flex items-center gap-4 text-xs text-text-muted flex-wrap">
                          <span className="flex items-center gap-1">
                            <FileText size={12} />
                            {formatToman(offer.price)}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock size={12} />
                            {offer.estimatedDays?.toLocaleString("fa-IR")} روز
                          </span>
                          <span>{formatRelativeTime(offer.createdAt)}</span>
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
      </main>
    </div>
  );
}
