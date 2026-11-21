import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { SESSION_COOKIE, validateSessionAccount } from "@/app/api/_lib/session-manager";
import { pilotEnvironment, pilotReviewer } from "@/services/identity/pilot-config";
import { ReviewPanel } from "./review-panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "بررسی پرونده‌های آزمایشی", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function IdentityReviewPage() {
  if (!pilotEnvironment(process.env)) notFound();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = token ? await validateSessionAccount(token) : null;
  if (!user || !pilotReviewer(process.env, user.id, user.role)) notFound();
  return <main dir="rtl" className="mx-auto max-w-4xl space-y-4 px-4 py-8">
    <h1 className="text-2xl font-bold">پرونده‌های احراز هویت آزمایشی</h1>
    <p>صف فقط‌خواندنی؛ این صفحه امکان تأیید، رد، اصلاح یا تغییر سیاست ندارد.</p>
    <ReviewPanel />
  </main>;
}
