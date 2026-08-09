"use client";

import { useEffect, useState, useCallback } from "react";
import { CheckCircle, XCircle, AlertTriangle, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "warning" | "info";

interface ToastData {
  id: string;
  type: ToastType;
  message: string;
  duration?: number;
}

let addToastFn: ((toast: Omit<ToastData, "id">) => void) | null = null;

export function showToast(type: ToastType, message: string, duration = 4000) {
  addToastFn?.({ type, message, duration });
}

const icons: Record<ToastType, typeof CheckCircle> = {
  success: CheckCircle,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
};

const colors: Record<ToastType, string> = {
  success: "border-[#22c55e]/40 bg-[#22c55e]/10",
  error: "border-[#ef4444]/40 bg-[#ef4444]/10",
  warning: "border-[#f59e0b]/40 bg-[#f59e0b]/10",
  info: "border-[#3b82f6]/40 bg-[#3b82f6]/10",
};

const iconColors: Record<ToastType, string> = {
  success: "text-[#22c55e]",
  error: "text-[#ef4444]",
  warning: "text-[#f59e0b]",
  info: "text-[#3b82f6]",
};

export function ToastContainer() {
  const [toasts, setToasts] = useState<ToastData[]>([]);

  const addToast = useCallback((toast: Omit<ToastData, "id">) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, toast.duration || 4000);
  }, []);

  useEffect(() => {
    addToastFn = addToast;
    return () => {
      addToastFn = null;
    };
  }, [addToast]);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 left-4 z-[100] flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((toast) => {
        const Icon = icons[toast.type];
        return (
          <div
            key={toast.id}
            className={`toast-enter pointer-events-auto flex items-start gap-3 p-4 rounded-2xl border 
              backdrop-blur-md shadow-lg ${colors[toast.type]}`}
          >
            <Icon size={20} className={`shrink-0 mt-0.5 ${iconColors[toast.type]}`} />
            <p className="text-sm text-[#fafafa] flex-1">{toast.message}</p>
            <button
              onClick={() => removeToast(toast.id)}
              className="shrink-0 p-0.5 rounded-lg hover:bg-white/10 text-[#a1a1aa] transition-colors"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
