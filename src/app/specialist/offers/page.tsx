"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle,
  Clock,
  FileText,
  MessageSquare,
  Send,
  XCircle,
  Eye,
  Pencil,
  Trash2,
  Paperclip,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatJalaliDate, formatRelativeTime, formatToman } from "@/core/utils/jalali";
import { authHeaders } from "@/components/auth/session";

// ─── KARIXO SPECIALIST OFFERS ──────────────────────────────────────────────
// Full proposal tracking: request title, customer, date, price, status
// (در انتظار بررسی / پذیرفته شده / رد شده / منقضی شده) + actions.

interface Offer {
  id: string;
  requestId: string;
  price: number;
  estimatedDays: number | null;
  description: string | null;
  attachments: string[];
  status: string;
  createdAt: string;
  updatedAt: string;
  requestTitle: string | null;
  requestStatus: string | null;
  categoryName: string | null;
  clientName: string | null;
}

type StatusVariant = "default" | "success" | "warning" | "danger" | "info";
const statusMap: Record<string, { label: string; variant: StatusVariant; icon: React.ReactNode }> = {
  pending: { label: "در انتظار بررسی", variant: "warning", icon: <Clock size={12} /> },
  accepted: { label: "پذیرفته شده", variant: "success", icon: <CheckCircle size={12} /> },
  rejected: { label: "رد شده", variant: "danger", icon: <XCircle size={12} /> },
  withdrawn: { label: "پس گرفته شده", variant: "default", icon: <XCircle size={12} /> },
  expired: { label: "منقضی شده", variant: "danger", icon: <Clock size={12} /> },
};

export default function SpecialistOffersPage() {
  const searchParams = useSearchParams();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(searchParams.get("tab") || "all");
  const [cancelTarget, setCancelTarget] = useState<Offer | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadOffers = () => {
    setLoading(true);
    fetch("/api/offers", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setOffers(d.data.offers || []);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    fetch("/api/offers", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (active && d.success) setOffers(d.data.offers || []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = activeTab === "all" ? offers : offers.filter((o) => o.status === activeTab);

  const totalValue = offers
    .filter((o) => o.status === "accepted")
    .reduce((sum, o) => sum + Number(o.price || 0), 0);

  const cancelOffer = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/offers/${cancelTarget.id}/cancel`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "پیشنهاد شما پس گرفته شد");
        setCancelTarget(null);
        loadOffers();
      } else {
        showToast("error", data.message || "خطا در لغو پیشنهاد");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />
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
            { id: "expired", label: "منقضی شده", count: offers.filter((o) => o.status === "expired").length },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Send size={40} />}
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
                  <div
                    key={offer.id}
                    className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <Badge variant={status.variant} size="sm">
                            <span className="flex items-center gap-1">{status.icon}{status.label}</span>
                          </Badge>
                          {offer.categoryName && <Badge variant="info" size="sm">{offer.categoryName}</Badge>}
                          {offer.clientName && (
                            <Badge variant="success" size="sm">مشتری: {offer.clientName}</Badge>
                          )}
                        </div>
                        <h3 className="font-bold text-sm mb-1">{offer.requestTitle || "درخواست"}</h3>
                        <p className="text-xs text-text-secondary line-clamp-2 leading-relaxed mb-3">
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
                          {offer.attachments && offer.attachments.length > 0 && (
                            <span className="flex items-center gap-1">
                              <Paperclip size={12} />
                              {offer.attachments.length.toLocaleString("fa-IR")} پیوست
                            </span>
                          )}
                          <span title={formatJalaliDate(offer.createdAt)}>
                            {formatRelativeTime(offer.createdAt)}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col gap-2 shrink-0">
                        <Link href={`/specialist/opportunities/${offer.requestId}`}>
                          <Button variant="outline" size="sm" className="w-full">
                            <Eye size={14} />
                            مشاهده درخواست
                          </Button>
                        </Link>
                        {offer.status === "pending" && (
                          <>
                            <Link href={`/specialist/opportunities/${offer.requestId}?edit=1`}>
                              <Button variant="outline" size="sm" className="w-full">
                                <Pencil size={14} />
                                ویرایش
                              </Button>
                            </Link>
                            <Button variant="danger" size="sm" className="w-full" onClick={() => setCancelTarget(offer)}>
                              <Trash2 size={14} />
                              لغو
                            </Button>
                          </>
                        )}
                        {offer.status === "accepted" && (
                          <Link href="/chat">
                            <Button variant="success" size="sm" className="w-full">
                              <MessageSquare size={14} />
                              گفتگو
                            </Button>
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Tabs>
      </main>

      <ConfirmDialog
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        onConfirm={cancelOffer}
        loading={cancelling}
        title="لغو پیشنهاد"
        description={
          cancelTarget
            ? `پیشنهاد ${formatToman(cancelTarget.price)} برای «${cancelTarget.requestTitle || "درخواست"}» پس گرفته می‌شود.`
            : ""
        }
        confirmText="لغو پیشنهاد"
        variant="danger"
      />
    </div>
  );
}
