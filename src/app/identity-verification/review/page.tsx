import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireServerPagePermission } from "@/app/api/_lib/page-guard";
import { identityTargetAttested, pilotDecisionMaker, pilotEnvironment, pilotReviewer } from "@/services/identity/pilot-config";
import { isWebAuthnEligibleRole } from "@/services/webauthn/webauthn-service";
import { ReviewPanel } from "./review-panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "بررسی پرونده‌های آزمایشی", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function IdentityReviewPage() {
  if (!pilotEnvironment(process.env) || !(await identityTargetAttested(process.env))) notFound();
  const staff = await requireServerPagePermission(["admin.specialists.verify", "support.identity.review"], "support");
  if (!pilotReviewer(process.env, staff.id, staff.role)) notFound();
  return <main dir="rtl" className="mx-auto max-w-4xl space-y-4 px-4 py-8">
    <h1 className="text-2xl font-bold">پرونده‌های احراز هویت آزمایشی</h1>
    <p>پرونده‌ها، تصمیم‌های مستقل و رویدادهای ممیزی را بررسی کنید. هیچ تصمیمی پاسخ سرویس را بازنویسی نمی‌کند.</p>
    <ReviewPanel canDecide={pilotDecisionMaker(process.env, staff.id, staff.role)} allowPasskey={isWebAuthnEligibleRole(staff.role)} />
  </main>;
}
