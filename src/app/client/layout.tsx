import type { ReactNode } from "react";
import { ClientGuard } from "@/components/auth/RouteGuard";

export default function ClientLayout({ children }: { children: ReactNode }) {
  return <ClientGuard>{children}</ClientGuard>;
}
