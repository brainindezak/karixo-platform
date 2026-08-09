import type { ReactNode } from "react";
import { SpecialistGuard } from "@/components/auth/RouteGuard";

export default function SpecialistLayout({ children }: { children: ReactNode }) {
  return <SpecialistGuard>{children}</SpecialistGuard>;
}
