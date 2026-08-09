import { type ReactNode } from "react";

interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon = "📭", title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <span className="text-6xl mb-4">{icon}</span>
      <h3 className="text-lg font-bold text-[#fafafa] mb-2">{title}</h3>
      {description && <p className="text-sm text-[#a1a1aa] max-w-sm mb-6">{description}</p>}
      {action}
    </div>
  );
}
