import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SpecialistGuard } from "@/components/auth/RouteGuard";

export const metadata: Metadata = {
  title: "پنل متخصص | کاریکسو",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
  },
};

export default function SpecialistLayout({ children }: { children: ReactNode }) {
  return <SpecialistGuard>{children}</SpecialistGuard>;
}
