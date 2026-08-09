"use client";

import { AlertCircle, AlertTriangle, Info } from "lucide-react";
import { Modal } from "./Modal";
import { Button } from "./Button";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "info" | "success";
  loading?: boolean;
}

const variantIcons = {
  danger: { icon: <AlertCircle size={22} />, bg: "bg-[#ef4444]/10", color: "text-[#ef4444]" },
  warning: { icon: <AlertTriangle size={22} />, bg: "bg-[#f59e0b]/10", color: "text-[#f59e0b]" },
  info: { icon: <Info size={22} />, bg: "bg-[#3b82f6]/10", color: "text-[#3b82f6]" },
  success: { icon: <Info size={22} />, bg: "bg-[#22c55e]/10", color: "text-[#22c55e]" },
};

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = "تایید",
  cancelText = "انصراف",
  variant = "danger",
  loading,
}: ConfirmDialogProps) {
  const meta = variantIcons[variant];
  return (
    <Modal open={open} onClose={onClose} title="" showClose={false} size="sm">
      <div className="text-center">
        <div className={`w-14 h-14 mx-auto rounded-full ${meta.bg} ${meta.color} flex items-center justify-center mb-4`}>
          {meta.icon}
        </div>
        <h3 className="text-lg font-bold mb-2">{title}</h3>
        {description && <p className="text-sm text-[#a1a1aa] mb-6">{description}</p>}
        <div className="flex gap-2">
          <Button
            variant={variant === "danger" ? "danger" : "primary"}
            className="flex-1"
            onClick={onConfirm}
            loading={loading}
          >
            {confirmText}
          </Button>
          <Button variant="secondary" onClick={onClose} className="flex-1">
            {cancelText}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
