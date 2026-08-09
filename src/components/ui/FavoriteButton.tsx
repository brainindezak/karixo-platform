"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { showToast } from "@/components/ui/Toast";

interface FavoriteButtonProps {
  specialistId: string;
  variant?: "icon" | "full";
  className?: string;
}

export function FavoriteButton({ specialistId, variant = "icon", className = "" }: FavoriteButtonProps) {
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/favorites")
      .then((r) => r.json())
      .then((d) => {
        if (!active || !d?.success) return;
        setSaved((d.data.specialistIds as string[]).includes(specialistId));
      })
      .catch(() => undefined)
      .finally(() => active && setReady(true));

    return () => {
      active = false;
    };
  }, [specialistId]);

  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (loading) return;

    setLoading(true);
    const next = !saved;
    setSaved(next); // optimistic

    try {
      const res = next
        ? await fetch("/api/favorites", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ specialistId }),
          })
        : await fetch(`/api/favorites?specialistId=${specialistId}`, { method: "DELETE" });

      const data = await res.json();
      if (!res.ok) {
        setSaved(!next); // rollback
        showToast("error", data.message || "خطا در ذخیره‌سازی");
      } else {
        showToast("success", data.message);
      }
    } catch {
      setSaved(!next);
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  if (variant === "full") {
    return (
      <button
        onClick={toggle}
        disabled={loading || !ready}
        aria-pressed={saved}
        className={`w-full flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm
          font-medium transition-all disabled:opacity-50 ${
            saved
              ? "border-[#ef4444]/40 bg-[#ef4444]/10 text-[#ef4444]"
              : "border-[#27272a] text-[#a1a1aa] hover:border-[#3f3f46] hover:text-[#fafafa]"
          } ${className}`}
      >
        <Heart size={16} className={saved ? "fill-[#ef4444]" : ""} />
        {saved ? "ذخیره شده" : "افزودن به علاقه‌مندی‌ها"}
      </button>
    );
  }

  return (
    <button
      onClick={toggle}
      disabled={loading || !ready}
      aria-label={saved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها"}
      aria-pressed={saved}
      className={`p-2 rounded-xl transition-all disabled:opacity-50 ${
        saved ? "text-[#ef4444] bg-[#ef4444]/10" : "text-[#71717a] hover:text-[#ef4444] hover:bg-[#18181b]"
      } ${className}`}
    >
      <Heart size={18} className={saved ? "fill-[#ef4444]" : ""} />
    </button>
  );
}
