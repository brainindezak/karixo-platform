import type { ReactNode } from "react";
import { SupportDeskGuard } from "@/components/auth/RouteGuard";

/** Scoped to /support/desk only — the public /support page stays untouched. */
export default function SupportDeskLayout({ children }: { children: ReactNode }) {
  return <SupportDeskGuard>{children}</SupportDeskGuard>;
}
