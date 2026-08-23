"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { authHeaders } from "@/components/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Clock, Calendar, CheckCircle, ArrowRight, ShieldCheck } from "lucide-react";
import { formatToman } from "@/core/utils/jalali";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

interface Booking {
  id: string;
  serviceId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: string;
  price: string;
  clientNotes?: string;
  createdAt: string;
}

const statusMap: Record<string, { label: string; variant: "default" | "success" | "warning" | "danger" | "info" }> = {
  pending: { label: "در انتظار بررسی شما", variant: "warning" },
  confirmed: { label: "تایید شده توسط شما", variant: "info" },
  paid: { label: "پرداخت ثبت‌شده", variant: "success" },
  in_progress: { label: "در حال اجرا", variant: "info" },
  completed: { label: "تکمیل و تسویه شده", variant: "success" },
};

export default function SpecialistBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");

  useEffect(() => {
    const load = async () => {
      try {
        const url = filter === "all" ? "/api/bookings" : `/api/bookings?status=${filter}`;
        const res = await fetch(url, { headers: authHeaders() });
        const json = await res.json();
        if (json.success) setBookings(json.data);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [filter]);

  const handleAction = async (id: string, action: string) => {
    playClickTick();
    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: "PATCH",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (json.success) {
        playSuccessChime();
        setBookings(prev => prev.map(b => b.id === id ? { ...b, status: json.data.status } : b));
      } else {
        alert(json.message);
      }
    } catch {}
  };

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/dashboard" className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors">
            <ArrowRight size={16} />
            <span>بازگشت به میز کار</span>
          </Link>
          <div className="flex items-center gap-2 font-bold text-sm text-white">
            <Calendar size={16} className="text-cyan-400" />
            <span>مدیریت رزروهای تقویمی کارفرمایان</span>
          </div>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full min-w-0">
        <div className="flex gap-2 mb-6 flex-wrap">
          {[
            { key: "all", label: "همه رزروها" },
            { key: "pending", label: "در انتظار تایید" },
            { key: "confirmed", label: "تایید شده" },
            { key: "paid", label: "پرداخت ثبت‌شده" },
            { key: "in_progress", label: "در حال انجام" },
            { key: "completed", label: "تکمیل شده" },
          ].map(f => (
            <button
              key={f.key}
              type="button"
              onClick={() => {
                playClickTick();
                setFilter(f.key);
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                filter === f.key
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "bg-zinc-900/80 border border-zinc-800 text-zinc-400 hover:text-white"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="space-y-3"><CardSkeleton /><CardSkeleton /></div>
        ) : bookings.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-10 text-center">
            <EmptyState icon={<Calendar size={40} className="text-zinc-600" />} title="رزروی در این وضعیت یافت نشد" />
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
                      <div className="text-xs text-zinc-300">مبلغ توافق‌شده: <span className="font-bold text-emerald-400">{formatToman(Number(b.price))}</span></div>
                      {b.clientNotes && <div className="text-xs text-zinc-400 mt-1">یادداشت کارفرما: {b.clientNotes}</div>}
                      <div className="text-[10px] text-zinc-500 mt-2">ثبت درخواست: {new Date(b.createdAt).toLocaleDateString("fa-IR")}</div>
                    </div>
                    <Badge variant={meta.variant} size="sm">{meta.label}</Badge>
                  </div>
                  <div className="flex gap-2 mt-4 pt-3 border-t border-zinc-800/80 flex-wrap">
                    {b.status === "pending" && (
                      <>
                        <Button size="sm" className="bg-emerald-600 hover:bg-emerald-500 text-xs font-bold rounded-xl" onClick={() => handleAction(b.id, "approve")}>تایید و پذیرش رزرو</Button>
                        <Button size="sm" variant="outline" className="text-xs border-zinc-800 rounded-xl" onClick={() => handleAction(b.id, "reject")}>رد رزرو</Button>
                      </>
                    )}
                    {b.status === "confirmed" && (
                      <Button size="sm" className="bg-blue-600 hover:bg-blue-500 text-xs font-bold rounded-xl" onClick={() => handleAction(b.id, "start_service")}>شروع خدمت</Button>
                    )}
                    {b.status === "in_progress" && (
                      <Button size="sm" className="bg-emerald-600 hover:bg-emerald-500 text-xs font-bold rounded-xl" onClick={() => handleAction(b.id, "complete_service")}>تکمیل خدمت و ثبت اتمام</Button>
                    )}
                    {(b.status === "pending" || b.status === "confirmed") && (
                      <Button size="sm" variant="outline" className="text-xs border-zinc-800 text-red-400 rounded-xl" onClick={() => handleAction(b.id, "cancel_by_specialist")}>لغو رزرو</Button>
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
