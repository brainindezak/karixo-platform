"use client";

import { ChevronRight, ChevronLeft } from "lucide-react";

interface PaginationProps {
  current: number;
  total: number;
  perPage: number;
  onChange: (page: number) => void;
}

export function Pagination({ current, total, perPage, onChange }: PaginationProps) {
  const totalPages = Math.ceil(total / perPage);
  if (totalPages <= 1) return null;

  const pages: (number | "...")[] = [];
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || (i >= current - 1 && i <= current + 1)) {
      pages.push(i);
    } else if (pages[pages.length - 1] !== "...") {
      pages.push("...");
    }
  }

  return (
    <nav className="flex items-center justify-center gap-1" aria-label="صفحه‌بندی">
      <button
        onClick={() => onChange(current - 1)}
        disabled={current <= 1}
        className="p-2 rounded-xl hover:bg-[#27272a] disabled:opacity-30 disabled:cursor-not-allowed text-[#a1a1aa] transition-colors"
        aria-label="صفحه قبل"
      >
        <ChevronRight size={18} />
      </button>

      {pages.map((page, idx) =>
        page === "..." ? (
          <span key={`dots_${idx}`} className="px-2 text-[#71717a] text-sm">
            ...
          </span>
        ) : (
          <button
            key={page}
            onClick={() => onChange(page)}
            className={`min-w-[36px] h-9 rounded-xl text-sm font-medium transition-all duration-200
              ${
                page === current
                  ? "bg-[#3b82f6] text-white shadow-md"
                  : "text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#27272a]"
              }`}
          >
            {page.toLocaleString("fa-IR")}
          </button>
        )
      )}

      <button
        onClick={() => onChange(current + 1)}
        disabled={current >= totalPages}
        className="p-2 rounded-xl hover:bg-[#27272a] disabled:opacity-30 disabled:cursor-not-allowed text-[#a1a1aa] transition-colors"
        aria-label="صفحه بعد"
      >
        <ChevronLeft size={18} />
      </button>
    </nav>
  );
}
