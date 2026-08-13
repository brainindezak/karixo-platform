import type { Metadata } from "next";
import type { ReactNode } from "react";
import { FinanceGuard } from "@/components/auth/RouteGuard";

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default function FinanceLayout({ children }: { children: ReactNode }) {
  return <FinanceGuard>{children}</FinanceGuard>;
}
