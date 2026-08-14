"use client";

import { useState, useEffect } from "react";
import { authHeaders } from "@/components/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Clock, Calendar, CheckCircle } from "lucide-react";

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
    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: "PATCH",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (json.success) {
        setBookings(prev => prev.map(b => b.id === id ? { ...b, status: json.data.status } : b));
      } else {
        alert(json.message);
      }
    } catch {}
  };

  return (
    <div className="container mx-auto p-4 md:p-8 max-w-5xl">
      <h1 className="text-2xl font-bold mb-2">رزروهای من</h1>
      <p className="text-muted-foreground mb-6">مدیریت رزروهای دریافتی — تایید، رد، شروع و تکمیل</p>

      <div className="flex gap-2 mb-6 flex-wrap">
        {[
          { key: "all", label: "همه" },
          { key: "pending", label: "در انتظار" },
          { key: "confirmed", label: "تایید شده" },
          { key: "paid", label: "پرداخت شده" },
          { key: "in_progress", label: "در حال انجام" },
          { key: "completed", label: "تکمیل شده" },
        ].map(f => (
          <Button key={f.key} variant={filter === f.key ? "primary" : "outline"} size="sm" onClick={() => setFilter(f.key)}>
            {f.label}
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
      ) : bookings.length === 0 ? (
        <EmptyState icon={<Calendar size={40} />} title="رزروی یافت نشد" description="در حال حاضر رزروی ثبت نشده است." />
      ) : (
        <div className="space-y-4">
          {bookings.map(b => (
            <div key={b.id} className="border rounded-2xl p-5 bg-surface">
              <div className="flex justify-between items-start gap-4">
                <div>
                  <div className="font-bold">{b.bookingDate} — {b.startTime} تا {b.endTime}</div>
                  <div className="text-sm text-muted-foreground mt-1">خدمت: {b.serviceId} — مبلغ: {Number(b.price).toLocaleString("fa-IR")} تومان</div>
                  {b.clientNotes && <div className="text-xs mt-1">یادداشت: {b.clientNotes}</div>}
                  <div className="text-xs text-muted-foreground mt-1">{new Date(b.createdAt).toLocaleString("fa-IR")}</div>
                </div>
                <Badge variant={b.status === "completed" ? "success" : b.status === "pending" ? "warning" : "info"}>{b.status}</Badge>
              </div>
              <div className="flex gap-2 mt-4 flex-wrap">
                {b.status === "pending" && (
                  <>
                    <Button size="sm" onClick={() => handleAction(b.id, "approve")}>تایید</Button>
                    <Button size="sm" variant="outline" onClick={() => handleAction(b.id, "reject")}>رد</Button>
                  </>
                )}
                {b.status === "confirmed" && (
                  <Button size="sm" onClick={() => handleAction(b.id, "start_service")}>شروع خدمت</Button>
                )}
                {b.status === "in_progress" && (
                  <Button size="sm" onClick={() => handleAction(b.id, "complete_service")}>تکمیل خدمت</Button>
                )}
                {(b.status === "pending" || b.status === "confirmed") && (
                  <Button size="sm" variant="outline" onClick={() => handleAction(b.id, "cancel_by_specialist")}>لغو</Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
