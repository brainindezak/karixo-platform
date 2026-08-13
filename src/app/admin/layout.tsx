import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminGuard } from "@/components/auth/RouteGuard";

export const metadata: Metadata = {
  title: "پنل مدیریت | کاریکسو",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
    noimageindex: true,
  },
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminGuard>{children}</AdminGuard>;
}
