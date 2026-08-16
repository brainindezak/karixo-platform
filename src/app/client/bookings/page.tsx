"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { authHeaders } from "@/components/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Calendar, ArrowRight, Clock, ShieldCheck, CreditCard } from "lucide-react";
import { formatToman } from "@/core/utils/jalali";
import { playClickTick, playEscrowTick } from "@/core/sound/soundEngine";

interface Booking {
  id: string;
  specialistId: string;
  serviceId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: string;
  price: string;
  createdAt: string;
}

const statusMap: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  pending: { label: "در انتظار تایید متخصص", variant: "warning" },
  confirmed: { label: "تایید شده", variant: "info" },
  payment_pending: { label: "در انتظار پرداخت امانت", variant: "warning" },
  paid: { label: "پرداخت شده در امانت", variant: "success" },
  in_progress: { label: "در حال انجام کار", variant: "info" },
  completed: { label: "تکمیل شده", variant: "success" },
  cancelled: { label: "لغو شده", variant: "danger" },
};

export default function ClientBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/bookings", { headers: authHeaders() });
        const json = await res.json();
        if (json.success) setBookings(json.data);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleCancel = async (id: string) => {
    playClickTick();
    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: "PATCH",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_by_client" }),
      });
      const json = await res.json();
      if (json.success) {
        setBookings(prev => prev.map(b => b.id === id ? { ...b, status: json.data.status } : b));
      }
    } catch {}
  };

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Calendar size={16} className="text-blue-400" />
            <span>رزروهای آنلاین و زمان‌بندی شده من</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
        {loading ? (
          <div className="space-y-3"><CardSkeleton /><CardSkeleton /></div>
        ) : bookings.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-10 text-center">
            <EmptyState icon={<Calendar size={40} className="text-zinc-600" />} title="رزرو آنلاینی ثبت نشده است" description="از صفحه هر متخصص می‌توانید زمان حضور دلخواه خود را رزرو کنید." />
          </div>
        ) : (
          <div className="space-y-3">
            {bookings.map(b => {
              const meta = statusMap[b.status] || { label: b.status, variant: "default" as const };
              return (
                <div key={b.id} className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl p-5 hover:border-blue-500/40 transition-all card-lift">
                  <div className="flex justify-between items-start gap-4">
                    <div>
                      <div className="font-bold text-sm text-white mb-1">{b.bookingDate} — از ساعت {b.startTime} تا {b.endTime}</div>
                      <div className="text-xs text-zinc-300">مبلغ برآورد خدمت: {formatToman(Number(b.price))}</div>
                      <div className="text-[10px] text-zinc-500 mt-2">ثبت رزرو: {new Date(b.createdAt).toLocaleDateString("fa-IR")}</div>
                    </div>
                    <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                  </div>
                  <div className="flex gap-2 mt-4 pt-3 border-t border-zinc-800/80">
                    {(b.status === "pending" || b.status === "confirmed" || b.status === "payment_pending") && (
                      <Button size="sm" variant="outline" className="text-xs border-zinc-800" onClick={() => handleCancel(b.id)}>لغو رزرو</Button>
                    )}
                    {b.status === "payment_pending" && (
                      <Button size="sm" className="bg-blue-600 hover:bg-blue-500 text-xs font-bold">
                        <CreditCard size={13} className="ml-1" />
                        پرداخت امن در صندوق امانت
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
