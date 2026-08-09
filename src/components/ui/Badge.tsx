type BadgeVariant = "default" | "success" | "warning" | "danger" | "info" | "accent";

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  size?: "sm" | "md";
  className?: string;
}

export type { BadgeVariant };

const variantClasses: Record<BadgeVariant, string> = {
  default: "bg-[#27272a] text-[#a1a1aa] border-[#3f3f46]",
  success: "bg-[#22c55e]/15 text-[#22c55e] border-[#22c55e]/30",
  warning: "bg-[#f59e0b]/15 text-[#f59e0b] border-[#f59e0b]/30",
  danger: "bg-[#ef4444]/15 text-[#ef4444] border-[#ef4444]/30",
  info: "bg-[#3b82f6]/15 text-[#3b82f6] border-[#3b82f6]/30",
  accent: "bg-[#3b82f6]/15 text-[#3b82f6] border-[#3b82f6]/30",
};

const sizeClasses = {
  sm: "px-2 py-0.5 text-[10px]",
  md: "px-3 py-1 text-xs",
};

export function Badge({ children, variant = "default", size = "sm", className = "" }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border font-medium ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
    >
      {children}
    </span>
  );
}
