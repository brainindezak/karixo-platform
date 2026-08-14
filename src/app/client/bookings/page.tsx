"use client";

import { useState, useEffect } from "react";
import { authHeaders } from "@/components/auth/session";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { Calendar } from "lucide-react";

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
    try {
      const res = await fetch(`/api/bookings/${id}`, {
        method: "PATCH",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel_by_client" }),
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
    <div className="container mx-auto p-4 md:p-8 max-w-4xl">
      <h1 className="text-2xl font-bold mb-2">رزروهای من</h1>
      <p className="text-muted-foreground mb-6">لیست رزروهای ثبت شده — پیگیری وضعیت و پرداخت</p>

      {loading ? (
        <div className="space-y-3"><CardSkeleton /><CardSkeleton /></div>
      ) : bookings.length === 0 ? (
        <EmptyState icon={<Calendar size={40} />} title="رزروی ندارید" description="از صفحه متخصصین یک زمان مناسب رزرو کنید." />
      ) : (
        <div className="space-y-4">
          {bookings.map(b => (
            <div key={b.id} className="border rounded-2xl p-5 bg-surface">
              <div className="flex justify-between">
                <div>
                  <div className="font-bold">{b.bookingDate} — {b.startTime}</div>
                  <div className="text-sm text-muted-foreground">خدمت: {b.serviceId}</div>
                  <div className="text-xs mt-1">{new Date(b.createdAt).toLocaleString("fa-IR")}</div>
                </div>
                <Badge>{b.status}</Badge>
              </div>
              <div className="flex gap-2 mt-4">
                {(b.status === "pending" || b.status === "confirmed" || b.status === "payment_pending") && (
                  <Button size="sm" variant="outline" onClick={() => handleCancel(b.id)}>لغو رزرو</Button>
                )}
                {b.status === "payment_pending" && (
                  <Button size="sm">پرداخت</Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
