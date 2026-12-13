import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireServerPagePermission } from "@/app/api/_lib/page-guard";
import { identityTargetAttested, pilotDecisionMaker, pilotEnvironment, pilotReviewer } from "@/services/identity/pilot-config";
import { isWebAuthnEligibleRole } from "@/services/webauthn/webauthn-service";
import { ReviewPanel } from "@/app/identity-verification/review/review-panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "رسیدگی هویتی پشتیبانی | کاریکسو",
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
  referrer: "no-referrer",
};

export default async function SupportIdentityReviewPage() {
  const staff = await requireServerPagePermission(["support.identity.review", "admin.specialists.verify"], "support");
  if (!pilotEnvironment(process.env) || !(await identityTargetAttested(process.env)) ||
      !pilotReviewer(process.env, staff.id, staff.role)) notFound();

  return <main dir="rtl" className="mx-auto max-w-5xl space-y-4 px-4 py-8">
    <h1 className="text-2xl font-bold">رسیدگی به پرونده‌های هویتی آزمایشی</h1>
    <p className="text-sm leading-7 text-text-secondary">
      این صف فقط روی محیط staging مجزای مجاز فعال است. مشاهدهٔ جزئیات و تصمیم‌ها نیازمند احراز مجدد و دسترسی هویتی اختصاصی است؛ نتیجهٔ این پرونده‌ها مجوز قانونی یا دسترسی marketplace صادر نمی‌کند.
    </p>
    <ReviewPanel canDecide={pilotDecisionMaker(process.env, staff.id, staff.role)} allowPasskey={isWebAuthnEligibleRole(staff.role)} />
  </main>;
}
