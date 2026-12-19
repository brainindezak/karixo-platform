import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireServerPageRole } from "@/app/api/_lib/page-guard";

// Specialist discovery is a customer marketplace, not a public directory.
// The page/API enforce the same role boundary; removing robots indexing avoids
// advertising routes that intentionally require an authenticated customer.
export const metadata: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

export default async function CustomerSpecialistsLayout({ children }: { children: ReactNode }) {
  await requireServerPageRole(["client"]);
  return <>{children}</>;
}
