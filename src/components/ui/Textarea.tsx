"use client";

import { TextareaHTMLAttributes, forwardRef } from "react";

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, hint, className = "", ...props }, ref) => {
    return (
      <div className="w-full">
        {label && (
          <label className="block text-sm font-medium text-[#a1a1aa] mb-1.5">
            {label}
            {props.required && <span className="text-[#ef4444] mr-1">*</span>}
          </label>
        )}
        <textarea
          ref={ref}
          dir="auto"
          className={`w-full bg-[#18181b] border rounded-xl px-4 py-3 text-sm text-[#fafafa]
            placeholder:text-[#52525b] transition-all duration-200 outline-none resize-none
            ${error
              ? "border-[#ef4444] focus:ring-2 focus:ring-[#ef4444]/20"
              : "border-[#27272a] hover:border-[#3f3f46] focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/20"
            }
            ${className}`}
          {...props}
        />
        {error && <p className="mt-1.5 text-xs text-[#ef4444]">{error}</p>}
        {hint && !error && <p className="mt-1.5 text-xs text-[#71717a]">{hint}</p>}
      </div>
    );
  }
);

Textarea.displayName = "Textarea";
export { Textarea };
