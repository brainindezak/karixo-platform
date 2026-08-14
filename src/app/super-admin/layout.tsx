import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SuperAdminGuard } from "@/components/auth/RouteGuard";

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default function SuperAdminLayout({ children }: { children: ReactNode }) {
  return <SuperAdminGuard>{children}</SuperAdminGuard>;
}
