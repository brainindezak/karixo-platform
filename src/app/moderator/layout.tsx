import type { ReactNode } from "react";
import { ModeratorGuard } from "@/components/auth/RouteGuard";

export default function ModeratorLayout({ children }: { children: ReactNode }) {
  return <ModeratorGuard>{children}</ModeratorGuard>;
}
