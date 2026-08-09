import type { ReactNode } from "react";
import { SuperAdminGuard } from "@/components/auth/RouteGuard";

export default function SuperAdminLayout({ children }: { children: ReactNode }) {
  return <SuperAdminGuard>{children}</SuperAdminGuard>;
}
