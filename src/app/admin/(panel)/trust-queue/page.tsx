"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { StaffPage } from "@/components/layout/StaffPage";
import { DOCUMENT_LABEL_FA } from "@/db/service-requirements";
import { CheckCircle, ListChecks, XCircle } from "lucide-react";

interface QueueItem {
  id: string;
  kind: "profile_photo" | "personal_photo" | "portfolio" | "document";
  specialistId: string;
  specialistName: string;
  title?: string;
  documentType?: string;
  fileUrl: string | null;
  submittedAt: string;
  /** True when this license upload discharges a mandatory per-service license. */
  isLicenseRequired?: boolean;
  licenseServices?: string[];
}

const KIND_LABEL_FA: Record<QueueItem["kind"], string> = {
  profile_photo: "عکس پروفایل",
  personal_photo: "عکس پرسنلی خصوصی",
  portfolio: "نمونه‌کار",
  document: "مدرک",
};

function reviewEndpoint(item: QueueItem): string {
  switch (item.kind) {
    case "portfolio":
      return `/api/admin/specialists/${item.specialistId}/portfolio/${item.id}/review`;
    case "document":
      return `/api/admin/specialists/${item.specialistId}/documents/${item.id}/review`;
    default:
      return `/api/admin/specialists/${item.specialistId}/personnel-photo/${item.id}/review`;
  }
}

export default function AdminTrustQueuePage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/trust-queue", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setError(json?.message || "دریافت صف بررسی انجام نشد");
        return;
      }
      const d = json.data;
      // Mandatory service-license uploads first: صلاحیت خدمت specialists
      // waiting on them cannot be fully activated until reviewed.
      const all: QueueItem[] = [...(d.photos ?? []), ...(d.portfolio ?? []), ...(d.documents ?? [])];
      all.sort((a, b) => Number(b.isLicenseRequired ?? false) - Number(a.isLicenseRequired ?? false));
      setItems(all);
    } catch {
      setError("خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial queue fetch on mount
  useEffect(() => { void load(); }, [load]);

  const review = async (item: QueueItem, action: "approve" | "reject") => {
    const note = (notes[item.id] ?? "").trim();
    if (action === "reject" && note.length < 5) {
      setError("برای رد، دلیل روشن حداقل پنج نویسه‌ای بنویسید");
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      const res = await fetch(reviewEndpoint(item), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note: note || undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        setError(json?.message || "ثبت نتیجه بررسی انجام نشد");
        return;
      }
      await load();
    } catch {
      setError("خطا در ثبت نتیجه بررسی");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <StaffPage title="صف بررسی اعتماد" maxWidth="4xl">
      <div className="space-y-5">
        <p className="rounded-2xl border border-border bg-surface p-4 text-xs leading-6 text-text-secondary">
          فقط شواهد آپلودیِ نیازمند بررسی انسانی اینجاست: عکس پروفایل، عکس پرسنلی خصوصی، نمونه‌کار و مدارک.
          استعلام‌های خودکار هویت (شاهکار و اطلاعات هویتی) وارد این صف نمی‌شوند و خودکار اعمال می‌شوند.
          عکس پرسنلی خصوصی هرگز در سایت منتشر نمی‌شود؛ نتیجه هر بررسی به متخصص اطلاع داده می‌شود.
        </p>
        {error && <p className="rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-xs text-danger">{error}</p>}
        {loading ? (
          <div className="space-y-3">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : items.length === 0 ? (
          <div className="surface-card">
            <EmptyState icon={<ListChecks size={32} />} title="صف بررسی خالی است" description="مورد آپلودشده‌ای در انتظار تصمیم انسانی وجود ندارد." />
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={`${item.kind}:${item.id}`} className="surface-card surface-card-hover p-4 space-y-3">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant={item.kind === "personal_photo" ? "warning" : "info"} size="sm">{KIND_LABEL_FA[item.kind]}</Badge>
                    {item.isLicenseRequired && (
                      <Badge variant="danger" size="sm">مجوز الزامی خدمت</Badge>
                    )}
                    <span className="text-xs font-bold text-text">{item.specialistName}</span>
                    {item.title && <span className="text-[11px] text-text-muted">«{item.title}»</span>}
                    {item.documentType && <span className="text-[11px] text-text-muted">{DOCUMENT_LABEL_FA[item.documentType as keyof typeof DOCUMENT_LABEL_FA] ?? item.documentType}</span>}
                    {item.isLicenseRequired && item.licenseServices && item.licenseServices.length > 0 && (
                      <span className="text-[11px] font-bold text-danger">برای خدمت: {item.licenseServices.join("، ")}</span>
                    )}
                  </div>
                  <span className="text-[10px] text-text-faint">{new Date(item.submittedAt).toLocaleDateString("fa-IR")}</span>
                </div>
                {item.fileUrl && (
                  <div className="max-w-sm rounded-2xl border border-border bg-surface-muted p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/no-noninteractive-element-interactions -- error hide for unreadable previews */}
                    <img src={item.fileUrl} alt={KIND_LABEL_FA[item.kind]} className="max-h-56 w-full rounded-lg object-contain" loading="lazy" onError={(e) => { e.currentTarget.closest("div")?.remove(); }} />
                  </div>
                )}
                <div className="flex gap-2 flex-wrap items-center">
                  <input
                    aria-label="دلیل بررسی"
                    value={notes[item.id] ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [item.id]: e.target.value }))}
                    placeholder="دلیل (برای رد الزامی است و به متخصص نمایش داده می‌شود)"
                    className="flex-1 min-w-52 rounded-xl border border-border bg-surface-muted px-3 py-2 text-xs text-text outline-none placeholder:text-text-faint focus:border-accent"
                  />
                  <Button size="sm" variant="success" onClick={() => void review(item, "approve")} loading={busyId === item.id}>
                    <CheckCircle size={13} className="ml-1" />
                    تایید
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => void review(item, "reject")} loading={busyId === item.id}>
                    <XCircle size={13} className="ml-1" />
                    رد با دلیل
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </StaffPage>
  );
}
