"use client";

import { useState } from "react";

interface AvatarProps {
  src?: string | null;
  alt?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  fallback?: string;
  className?: string;
}

const sizes = {
  xs: "w-6 h-6 text-xs",
  sm: "w-8 h-8 text-sm",
  md: "w-10 h-10 text-base",
  lg: "w-12 h-12 text-lg",
  xl: "w-16 h-16 text-xl",
};

export function Avatar({ src, alt, size = "md", fallback, className = "" }: AvatarProps) {
  const [error, setError] = useState(false);
  const showImage = src && !error;

  const displayText = fallback || alt || "ک";
  const initial = displayText.slice(0, 1);

  return (
    <div
      className={`rounded-full bg-[#3b82f6]/20 flex items-center justify-center font-bold shrink-0 overflow-hidden ${
        sizes[size]
      } ${className}`}
    >
      {showImage ? (
        <img
          src={src}
          alt={alt || "آواتار"}
          className="w-full h-full object-cover"
          onError={() => setError(true)}
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
}
