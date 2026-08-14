import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SupportDeskGuard } from "@/components/auth/RouteGuard";

export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

/** Scoped to /support/desk only — the public /support page stays untouched. */
export default function SupportDeskLayout({ children }: { children: ReactNode }) {
  return <SupportDeskGuard>{children}</SupportDeskGuard>;
}
