"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, CornerDownLeft, LayoutDashboard, FileText, MessageSquare, Users, Settings, BarChart3 } from "lucide-react";

interface Command {
  id: string;
  label: string;
  hint?: string;
  href: string;
  icon: React.ReactNode;
  keywords: string[];
}

const COMMANDS: Command[] = [
  { id: "home", label: "صفحه اصلی", href: "/", icon: <LayoutDashboard size={16} />, keywords: ["خانه", "home"] },
  { id: "services", label: "همه خدمات", href: "/services", icon: <FileText size={16} />, keywords: ["خدمات", "دسته"] },
  { id: "specialists", label: "متخصصین", href: "/specialists", icon: <Users size={16} />, keywords: ["متخصص", "کارشناس"] },
  { id: "search", label: "جستجوی سراسری", href: "/search", icon: <Search size={16} />, keywords: ["جستجو"] },
  { id: "chat", label: "پیام‌ها و چت", href: "/chat", icon: <MessageSquare size={16} />, keywords: ["چت", "پیام"] },
  { id: "notifications", label: "اعلان‌ها", href: "/notifications", icon: <MessageSquare size={16} />, keywords: ["اعلان"] },
  { id: "client-dash", label: "داشبورد مشتری", href: "/client/dashboard", icon: <LayoutDashboard size={16} />, keywords: ["مشتری", "داشبورد"] },
  { id: "specialist-dash", label: "داشبورد متخصص", href: "/specialist/dashboard", icon: <LayoutDashboard size={16} />, keywords: ["متخصص", "داشبورد"] },
  { id: "admin-dash", label: "پنل مدیریت", href: "/admin/dashboard", icon: <Settings size={16} />, keywords: ["مدیریت", "ادمین"] },
  { id: "admin-analytics", label: "تحلیل کسب‌وکار", href: "/admin/analytics", icon: <BarChart3 size={16} />, keywords: ["تحلیل", "آمار"] },
  { id: "faq", label: "سوالات متداول", href: "/faq", icon: <FileText size={16} />, keywords: ["سوالات"] },
  { id: "support", label: "پشتیبانی", href: "/support", icon: <MessageSquare size={16} />, keywords: ["تیکت", "پشتیبانی"] },
];

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COMMANDS;
    return COMMANDS.filter(
      (c) => c.label.toLowerCase().includes(q) || c.keywords.some((k) => k.includes(q))
    );
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const navigate = (href: string) => {
    setOpen(false);
    router.push(href as never);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      navigate(filtered[activeIndex].href);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center pt-[15vh] px-4"
      onClick={() => setOpen(false)}
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-lg bg-[#18181b] border border-[#27272a] rounded-3xl shadow-2xl overflow-hidden animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="جستجوی سریع"
      >
        <div className="flex items-center gap-3 px-4 border-b border-[#27272a]">
          <Search size={18} className="text-[#71717a]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="دستور یا صفحه مورد نظر را تایپ کنید..."
            className="flex-1 bg-transparent py-4 text-sm outline-none placeholder:text-[#52525b]"
          />
          <kbd className="text-[10px] text-[#71717a] border border-[#3f3f46] rounded-lg px-1.5 py-0.5">ESC</kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#71717a]">نتیجه‌ای یافت نشد</div>
          ) : (
            filtered.map((cmd, index) => (
              <button
                key={cmd.id}
                onClick={() => navigate(cmd.href)}
                onMouseEnter={() => setActiveIndex(index)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
                  index === activeIndex ? "bg-[#3b82f6]/15 text-[#3b82f6]" : "text-[#a1a1aa] hover:bg-[#27272a]"
                }`}
              >
                <span className="shrink-0">{cmd.icon}</span>
                <span className="flex-1 text-right">{cmd.label}</span>
                {index === activeIndex && <CornerDownLeft size={14} className="shrink-0" />}
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#27272a] text-[10px] text-[#71717a]">
          <span>↑↓ برای حرکت • Enter برای انتخاب</span>
          <span>Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
