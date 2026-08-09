import type { ReactNode } from "react";
import { FinanceGuard } from "@/components/auth/RouteGuard";

export default function FinanceLayout({ children }: { children: ReactNode }) {
  return <FinanceGuard>{children}</FinanceGuard>;
}
