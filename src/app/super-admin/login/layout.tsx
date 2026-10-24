import type { Metadata } from "next";
import type { ReactNode } from "react";

// Organizational entry — never indexed, never treated as a public page.
export const metadata: Metadata = {
  title: { absolute: "ورود مدیر ارشد | کاریکسو" },
  description: "ورودی اختصاصی مدیر ارشد سامانه کاریکسو — دسترسی با احراز هویت دومرحله‌ای یا کلید عبور",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
    noimageindex: true,
  },
  alternates: {
    canonical: "/super-admin/login",
  },
};

export default function LoginEntryLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
