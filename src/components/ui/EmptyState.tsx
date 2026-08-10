import { type ReactNode } from "react";
import { Inbox } from "lucide-react";

interface EmptyStateProps {
  /** Lucide icon (or any ReactNode). Defaults to Inbox — no emoji icons. */
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon = <Inbox size={40} />, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="w-20 h-20 rounded-3xl bg-surface-hover/60 border border-border flex items-center justify-center mb-5 text-text-muted">
        {icon}
      </div>
      <h3 className="text-lg font-bold text-text mb-2">{title}</h3>
      {description && <p className="text-sm text-text-secondary max-w-sm mb-6">{description}</p>}
      {action}
    </div>
  );
}
