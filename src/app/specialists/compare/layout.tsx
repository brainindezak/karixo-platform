import { siteOrigin as baseUrl } from "@/services/seo/site";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireServerPageRole } from "@/app/api/_lib/page-guard";

// The compare tool is an interactive utility with no unique, stable indexable
// content (its content is user-selected specialists). Keep it out of the index.
export const metadata: Metadata = {
  title: { absolute: "مقایسه متخصصین | کاریکسو" },
  description: "ابزار مقایسه متخصصین کاریکسو",
  alternates: { canonical: `${baseUrl}/specialists` },
  robots: { index: false, follow: true },
};

export default async function CompareLayout({ children }: { children: ReactNode }) {
  // The guard used to come from the /specialists layout; it now lives here
  // so public [id] profiles are not caught by a subtree-wide client check.
  await requireServerPageRole(["client"]);
  return <>{children}</>;
}
