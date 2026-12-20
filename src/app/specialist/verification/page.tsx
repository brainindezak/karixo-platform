import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { SpecialistOnboardingVerification } from "./SpecialistOnboardingVerification";

/**
 * Base onboarding is Shahkar + PersonInfo and a private, admin-reviewed
 * personnel photo. Service-specific qualification evidence lives on its own
 * post-activation surface and is deliberately not used as base identity proof.
 */
export default function VerificationPage() {
  return (
    <AppPage maxWidth="3xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/dashboard"
          backLabel="بازگشت به میز کار"
          title="احراز هویت و عکس پرسنلی"
          description="ابتدا استعلام هویتی زندهٔ شاهکار و PersonInfo را تکمیل کنید؛ سپس عکس پرسنلی خصوصی را برای بررسی ادمین بفرستید."
        />
        <Alert tone="info" title="مدارک قدیمی به‌تنهایی فعال‌سازی را کامل نمی‌کنند">
          کارت ملی، عکس سلفی قدیمی یا نشان تایید قبلی جایگزین نتیجهٔ معتبر API.ir و تأیید عکس پرسنلی نیستند. مدارک تخصصی وابسته به خدمت پس از فعال‌سازی در{" "}
          <Link href="/specialist/qualifications" className="font-bold text-accent hover:underline">صفحهٔ احراز صلاحیت خدمات</Link>{" "}
          بررسی می‌شوند.
        </Alert>
        <SpecialistOnboardingVerification />
      </div>
    </AppPage>
  );
}
