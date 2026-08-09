"use client";

import { InputHTMLAttributes, forwardRef, useState } from "react";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  icon?: React.ReactNode;
  leftIcon?: React.ReactNode;
  success?: boolean;
  loading?: boolean;
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, icon, leftIcon, success, loading, className = "", ...props }, ref) => {
    const [focused, setFocused] = useState(false);

    return (
      <div className="w-full">
        {label && (
          <label className="block text-sm font-medium text-[#a1a1aa] mb-1.5">
            {label}
            {props.required && <span className="text-[#ef4444] mr-1">*</span>}
          </label>
        )}
        <div className="relative">
          {icon && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717a]">{icon}</span>
          )}
          <input
            ref={ref}
            dir="auto"
            onFocus={(e) => {
              setFocused(true);
              props.onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              props.onBlur?.(e);
            }}
            className={`w-full bg-[#18181b] border rounded-xl px-4 py-2.5 text-sm text-[#fafafa]
              placeholder:text-[#52525b] transition-all duration-200 outline-none
              ${icon ? "pr-10" : ""} ${leftIcon ? "pl-10" : ""}
              ${
                error
                  ? "border-[#ef4444] focus:border-[#ef4444] focus:ring-2 focus:ring-[#ef4444]/20"
                  : success
                  ? "border-[#22c55e] focus:border-[#22c55e] focus:ring-2 focus:ring-[#22c55e]/20"
                  : focused
                  ? "border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/20"
                  : "border-[#27272a] hover:border-[#3f3f46]"
              }
              ${className}`}
            {...props}
          />
          {leftIcon && (
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#71717a]">{leftIcon}</span>
          )}
          {loading && (
            <span className="absolute left-3 top-1/2 -translate-y-1/2">
              <svg className="animate-spin h-4 w-4 text-[#3b82f6]" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            </span>
          )}
        </div>
        {error && <p className="mt-1.5 text-xs text-[#ef4444]">{error}</p>}
        {hint && !error && <p className="mt-1.5 text-xs text-[#71717a]">{hint}</p>}
      </div>
    );
  }
);

Input.displayName = "Input";
export { Input, type InputProps };
