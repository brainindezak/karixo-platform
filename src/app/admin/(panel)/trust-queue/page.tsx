"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

interface QueueItem {
  id: string;
  kind: "profile_photo" | "personal_photo" | "portfolio" | "document";
  specialistId: string;
  specialistName: string;
  title?: string;
  documentType?: string;
  fileUrl: string | null;
  submittedAt: string;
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
      setItems([...(d.photos ?? []), ...(d.portfolio ?? []), ...(d.documents ?? [])]);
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
    <div className="mx-auto max-w-4xl px-4 py-8 space-y-5" dir="rtl">
      <div>
        <h1 className="text-lg font-black">صف بررسی مدارک اعتماد</h1>
        <p className="text-xs leading-relaxed text-zinc-400 mt-1">
          فقط شواهد آپلودیِ نیازمند بررسی انسانی اینجاست: عکس پروفایل، عکس پرسنلی خصوصی، نمونه‌کار و مدارک.
          استعلام‌های خودکار هویت (شاهکار و اطلاعات هویتی) وارد این صف نمی‌شوند و خودکار اعمال می‌شوند.
        </p>
      </div>
      {error && <p className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">{error}</p>}
      {loading ? (
        <p className="text-xs text-zinc-400">در حال دریافت صف بررسی…</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-zinc-400">صف بررسی خالی است.</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={`${item.kind}:${item.id}`} className="rounded-3xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2">
                  <Badge variant="info" size="sm">{KIND_LABEL_FA[item.kind]}</Badge>
                  <span className="text-xs font-bold">{item.specialistName}</span>
                  {item.title && <span className="text-[11px] text-zinc-400">«{item.title}»</span>}
                  {item.documentType && <span className="text-[11px] text-zinc-400">{item.documentType}</span>}
                </div>
                <span className="text-[10px] text-zinc-500">{new Date(item.submittedAt).toLocaleDateString("fa-IR")}</span>
              </div>
              {item.fileUrl && (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-2 max-w-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/no-noninteractive-element-interactions -- error hide for unreadable previews */}
                  <img src={item.fileUrl} alt={KIND_LABEL_FA[item.kind]} className="max-h-56 w-full rounded-lg object-contain" loading="lazy" onError={(e) => { e.currentTarget.closest("div")?.remove(); }} />
                </div>
              )}
              <div className="flex gap-2 flex-wrap items-center">
                <input
                  aria-label="دلیل بررسی"
                  value={notes[item.id] ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [item.id]: e.target.value }))}
                  placeholder="دلیل (برای رد الزامی است)"
                  className="flex-1 min-w-52 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs outline-none focus:border-blue-500"
                />
                <Button size="sm" onClick={() => void review(item, "approve")} loading={busyId === item.id}>تایید</Button>
                <Button size="sm" variant="danger" onClick={() => void review(item, "reject")} loading={busyId === item.id}>رد با دلیل</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
