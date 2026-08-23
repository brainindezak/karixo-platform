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
import { playClickTick } from "@/core/sound/soundEngine";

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
    playClickTick();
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
    <div className="min-h-screen w-full bg-[#050507] text-white flex flex-col">
      <ToastContainer />
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#050507]/80 backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Send size={15} className="text-blue-400" />
            <span>پیشنهادهای ارسالی من</span>
          </div>
          <Link href="/specialist/opportunities">
            <Button size="sm" variant="outline" className="text-xs border-zinc-800">فرصت‌های جدید</Button>
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "کل پیشنهادها", value: offers.length.toLocaleString("fa-IR"), color: "text-blue-400" },
            { label: "در انتظار بررسی", value: offers.filter((o) => o.status === "pending").length.toLocaleString("fa-IR"), color: "text-amber-400" },
            { label: "پذیرفته شده", value: offers.filter((o) => o.status === "accepted").length.toLocaleString("fa-IR"), color: "text-emerald-400" },
            { label: "ارزش موفق", value: formatToman(totalValue), color: "text-emerald-400" },
          ].map((stat) => (
            <div key={stat.label} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-4 card-lift">
              <div className={`text-base font-bold ${stat.color}`}>{stat.value}</div>
              <div className="text-[10px] text-zinc-400 mt-0.5">{stat.label}</div>
            </div>
          ))}
        </div>

        <Tabs
          tabs={[
            { id: "all", label: "همه آفرها", count: offers.length },
            { id: "pending", label: "در انتظار", count: offers.filter((o) => o.status === "pending").length },
            { id: "accepted", label: "پذیرفته شده", count: offers.filter((o) => o.status === "accepted").length },
            { id: "rejected", label: "رد شده", count: offers.filter((o) => o.status === "rejected").length },
            { id: "expired", label: "منقضی شده", count: offers.filter((o) => o.status === "expired").length },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {loading ? (
            <div className="space-y-3 pt-4">
              {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="pt-4">
              <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-8 text-center">
                <EmptyState
                  icon={<Send size={36} className="text-zinc-600" />}
                  title="پیشنهادی در این وضعیت یافت نشد"
                  description="از بخش فرصت‌ها برای درخواست‌های جدید پیشنهاد ارسال کنید."
                  action={
                    <Link href="/specialist/opportunities">
                      <Button className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl">مشاهده فرصت‌ها</Button>
                    </Link>
                  }
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-4">
              {filtered.map((offer) => {
                const status = statusMap[offer.status] || statusMap.pending;
                return (
                  <div
                    key={offer.id}
                    className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 hover:border-blue-500/40 transition-all card-lift"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1 text-xs">
                          <Badge variant={status.variant} size="sm">
                            <span className="flex items-center gap-1">{status.icon}{status.label}</span>
                          </Badge>
                          {offer.categoryName && <Badge variant="info" size="sm">{offer.categoryName}</Badge>}
                          {offer.clientName && (
                            <span className="text-[11px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md">
                              مشتری: {offer.clientName}
                            </span>
                          )}
                        </div>
                        <h3 className="font-bold text-sm text-white mb-1">{offer.requestTitle || "درخواست"}</h3>
                        <p className="text-xs text-zinc-300 line-clamp-2 leading-relaxed mb-3">
                          {offer.description}
                        </p>
                        <div className="flex items-center gap-4 text-xs text-zinc-400 flex-wrap">
                          <span className="text-emerald-400 font-bold">{formatToman(offer.price)}</span>
                          <span>{offer.estimatedDays?.toLocaleString("fa-IR")} روز کاری</span>
                          <span className="text-zinc-500">{formatRelativeTime(offer.createdAt)}</span>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5 shrink-0">
                        <Link href={`/specialist/opportunities/${offer.requestId}`}>
                          <Button variant="outline" size="sm" className="w-full text-xs border-zinc-800">
                            <Eye size={13} className="ml-1" />
                            مشاهده
                          </Button>
                        </Link>
                        {offer.status === "pending" && (
                          <Button variant="danger" size="sm" className="w-full text-xs" onClick={() => setCancelTarget(offer)}>
                            <Trash2 size={13} className="ml-1" />
                            لغو
                          </Button>
                        )}
                        {offer.status === "accepted" && (
                          <Link href="/chat">
                            <Button size="sm" className="w-full bg-emerald-600 hover:bg-emerald-500 text-xs font-bold">
                              <MessageSquare size={13} className="ml-1" />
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
        confirmText="بله، لغو شود"
        variant="danger"
      />
    </div>
  );
}
