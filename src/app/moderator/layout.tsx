import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ModeratorGuard } from "@/components/auth/RouteGuard";

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default function ModeratorLayout({ children }: { children: ReactNode }) {
  return <ModeratorGuard>{children}</ModeratorGuard>;
}
