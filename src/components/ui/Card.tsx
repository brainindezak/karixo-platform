"use client";

import { HTMLAttributes, forwardRef } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "bordered" | "elevated";
  padding?: "none" | "sm" | "md" | "lg";
}

const variants = {
  default: "bg-[#18181b]",
  bordered: "bg-[#18181b] border border-[#27272a]",
  elevated: "bg-[#18181b] border border-[#27272a] shadow-xl",
};

const paddings = {
  none: "",
  sm: "p-4",
  md: "p-6",
  lg: "p-8",
};

const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ variant = "bordered", padding = "md", className = "", ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={`rounded-3xl transition-all duration-200 ${variants[variant]} ${paddings[padding]} ${className}`}
        {...props}
      />
    );
  }
);

Card.displayName = "Card";
export { Card, type CardProps };
