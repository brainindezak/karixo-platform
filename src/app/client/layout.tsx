import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ClientGuard } from "@/components/auth/RouteGuard";

export const metadata: Metadata = {
  title: "پنل مشتری | کاریکسو",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
  },
};

export default function ClientLayout({ children }: { children: ReactNode }) {
  return <ClientGuard>{children}</ClientGuard>;
}
