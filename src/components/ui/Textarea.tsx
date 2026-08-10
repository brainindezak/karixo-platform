"use client";

import { TextareaHTMLAttributes, forwardRef, useId } from "react";

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, hint, className = "", ...props }, ref) => {
    const labelId = useId();
    return (
      <div className="w-full">
        {label && (
          <label htmlFor={labelId} className="block text-sm font-medium text-text-secondary mb-1.5">
            {label}
            {props.required && <span className="text-danger mr-1">*</span>}
          </label>
        )}
        <textarea
          ref={ref}
          id={label ? labelId : undefined}
          dir="auto"
          className={`w-full bg-surface border rounded-xl px-4 py-3 text-sm text-text
            placeholder:text-text-faint transition-all duration-200 outline-none resize-none
            ${
              error
                ? "border-danger focus:ring-2 focus:ring-danger/20"
                : "border-border hover:border-border-light focus:border-accent focus:ring-2 focus:ring-accent/20"
            }
            ${className}`}
          {...props}
        />
        {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
        {hint && !error && <p className="mt-1.5 text-xs text-text-muted">{hint}</p>}
      </div>
    );
  }
);

Textarea.displayName = "Textarea";
export { Textarea };
