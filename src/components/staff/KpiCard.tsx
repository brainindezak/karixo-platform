import type { ReactNode } from "react";

export type KpiTone = "blue" | "green" | "amber" | "red" | "purple";

const toneStyles: Record<KpiTone, { bg: string; text: string }> = {
  blue: { bg: "bg-accent/10", text: "text-accent" },
  green: { bg: "bg-success/10", text: "text-success" },
  amber: { bg: "bg-warning/10", text: "text-warning" },
  red: { bg: "bg-danger/10", text: "text-danger" },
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
    <div className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all">
      {icon && (
        <div className={`w-10 h-10 rounded-2xl ${style.bg} ${style.text} flex items-center justify-center mb-3`}>
          {icon}
        </div>
      )}
      <div className={`text-xl font-bold ${icon ? "" : style.text}`}>{value}</div>
      <div className="text-xs text-text-muted mt-1">{label}</div>
      {hint && <div className="text-[10px] text-text-faint mt-1.5">{hint}</div>}
    </div>
  );
}
