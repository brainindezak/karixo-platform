"use client";

import { useState, useEffect } from "react";
import { authHeaders } from "@/components/auth/session";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Badge } from "@/components/ui/Badge";
import { ShieldCheck, TrendingUp, AlertTriangle } from "lucide-react";

interface CustomerTrust {
  reliabilityScore: number;
  trustLevel: string;
  trustLabelFa: string;
  displayStatus: string;
  completedBookings: number;
  totalBookings: number;
  cancellationRate: number;
  noShowRate: number;
  activeBookingLimit: number;
  depositRequired: boolean;
  restrictions: { isLimited: boolean; isBlocked: boolean; reason?: string };
}

export default function CustomerTrustCenter() {
  const [data, setData] = useState<CustomerTrust | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/client/trust", { headers: authHeaders() });
        const json = await res.json();
        if (json.success) setData(json.data);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="p-8"><CardSkeleton /></div>;
  if (!data) return <div className="p-8 text-center">داده‌ای یافت نشد</div>;

  return (
    <div className="container mx-auto p-4 md:p-8 max-w-4xl">
      <h1 className="text-2xl font-bold mb-2 flex items-center gap-2">
        <ShieldCheck className="text-accent" />
        مرکز اعتماد مشتری
      </h1>
      <p className="text-muted-foreground mb-6">وضعیت اعتماد شما — بدون نمایش اطلاعات حساس داخلی</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <div className="border rounded-2xl p-6 bg-card text-center">
          <div className="text-4xl font-black text-accent">{data.reliabilityScore}</div>
          <div className="text-sm text-muted-foreground mt-1">امتیاز اعتماد (0-100)</div>
          <Badge variant={data.trustLevel === "trusted" ? "success" : data.trustLevel === "limited" ? "danger" : "info"} className="mt-2">
            {data.trustLabelFa}
          </Badge>
          <div className="text-xs mt-2">{data.displayStatus}</div>
        </div>
        <div className="border rounded-2xl p-6 bg-card">
          <h3 className="font-bold mb-2">فعالیت‌ها</h3>
          <div className="text-sm">کل رزروها: {data.totalBookings.toLocaleString("fa-IR")}</div>
          <div className="text-sm">موفق: {data.completedBookings.toLocaleString("fa-IR")}</div>
          <div className="text-sm">نرخ لغو: {data.cancellationRate}%</div>
          <div className="text-sm">No Show: {data.noShowRate}%</div>
        </div>
        <div className="border rounded-2xl p-6 bg-card">
          <h3 className="font-bold mb-2">محدودیت‌ها</h3>
          <div className="text-sm">حداکثر رزرو فعال: {data.activeBookingLimit}</div>
          <div className="text-sm mt-1">نیاز به ودیعه: {data.depositRequired ? "بله" : "خیر"}</div>
          {data.restrictions.isBlocked ? (
            <div className="text-sm text-danger flex gap-1 mt-2"><AlertTriangle size={14} /> مسدود: {data.restrictions.reason}</div>
          ) : data.restrictions.isLimited ? (
            <div className="text-sm text-warning flex gap-1 mt-2"><AlertTriangle size={14} /> محدود: {data.restrictions.reason}</div>
          ) : (
            <div className="text-sm text-success mt-2">بدون محدودیت</div>
          )}
        </div>
      </div>

      <div className="border rounded-2xl p-6 bg-card">
        <h2 className="font-bold mb-3">توضیح شفاف</h2>
        <p className="text-sm text-muted-foreground">
          امتیاز شما بر اساس تکمیل موفق رزروها، حضور به موقع، پرداخت موفق و عدم لغو مکرر محاسبه می‌شود. اطلاعات حساس داخلی مانند Fraud Score نمایش داده نمی‌شود.
          {data.depositRequired && " به دلیل امتیاز پایین، برای رزروهای جدید نیاز به پرداخت ودیعه دارید."}
        </p>
      </div>
    </div>
  );
}
