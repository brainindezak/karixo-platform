import type { ReactNode } from "react";

export type KpiTone = "blue" | "green" | "amber" | "red" | "purple";

const toneStyles: Record<KpiTone, { bg: string; text: string }> = {
  blue: { bg: "bg-[#3b82f6]/10", text: "text-[#3b82f6]" },
  green: { bg: "bg-[#22c55e]/10", text: "text-[#22c55e]" },
  amber: { bg: "bg-[#f59e0b]/10", text: "text-[#f59e0b]" },
  red: { bg: "bg-[#ef4444]/10", text: "text-[#ef4444]" },
  purple: { bg: "bg-[#a855f7]/10", text: "text-[#a855f7]" },
};

interface KpiCardProps {
  label: string;
  value: string;
  tone?: KpiTone;
  hint?: string;
  icon?: ReactNode;
}

export function KpiCard({ label, value, tone = "blue", hint, icon }: KpiCardProps) {
  const style = toneStyles[tone];
  return (
    <div className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all">
      {icon && (
        <div className={`w-10 h-10 rounded-2xl ${style.bg} ${style.text} flex items-center justify-center mb-3`}>
          {icon}
        </div>
      )}
      <div className={`text-xl font-bold ${icon ? "" : style.text}`}>{value}</div>
      <div className="text-xs text-[#71717a] mt-1">{label}</div>
      {hint && <div className="text-[10px] text-[#52525b] mt-1.5">{hint}</div>}
    </div>
  );
}
