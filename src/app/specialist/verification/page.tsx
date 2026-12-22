import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { SpecialistOnboardingVerification } from "./SpecialistOnboardingVerification";

/**
 * Integrated onboarding verification, in registration order:
 *   1. Shahkar mobile <-> national-code match (api.ir)
 *   2. PersonInfo official identity inquiry (api.ir) — locks the legal name
 *   3. Private personnel photo (optional; admin-reviewed; never blocks)
 * Steps 1 + 2 alone confirm the identity and activate the specialist panel.
 * Service-specific qualification evidence lives on its own post-activation
 * surface and is deliberately not base identity proof.
 */
export default function VerificationPage() {
  return (
    <AppPage maxWidth="3xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/dashboard"
          backLabel="بازگشت به میز کار"
          title="احراز هویت"
          description="سه گام به ترتیب: تطبیق شاهکار، استعلام اطلاعات هویتی و ارسال عکس پرسنلی. با تکمیل دو گام اول، پنل متخصص شما فعال می‌شود."
        />
        <Alert tone="info" title="نام شما از استعلام می‌آید و ثابت می‌ماند">
          نام، نام خانوادگی و شماره موبایل حساب شما از استعلام‌های هویتی و ثبت‌نام گرفته می‌شوند و پس از تأیید قابل تغییر نیستند. مدارک تخصصی وابسته به خدمت پس از فعال‌سازی در{" "}
          <Link href="/specialist/qualifications" className="font-bold text-accent hover:underline">صفحهٔ احراز صلاحیت خدمات</Link>{" "}
          بررسی می‌شوند.
        </Alert>
        <SpecialistOnboardingVerification />
      </div>
    </AppPage>
  );
}
