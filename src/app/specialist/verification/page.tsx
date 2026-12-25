import Link from "next/link";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { SpecialistOnboardingVerification } from "./SpecialistOnboardingVerification";

/**
 * Mission 9: identity verification is an OPTIONAL trust step in the trust
 * center — never an activation gate. The specialist's activity is already
 * free; completing Shahkar + PersonInfo earns the identity tag and points.
 * The full مرکز اعتماد و اعتبار حرفه‌ای lives at /specialist/trust.
 */
export default function VerificationPage() {
  return (
    <AppPage maxWidth="3xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/trust"
          backLabel="بازگشت به مرکز اعتماد"
          title="احراز هویت (اختیاری)"
          description="فعالیت شما همین حالا آزاد است. استعلام شاهکار و اطلاعات هویتی فقط برای بالا بردن اعتماد انجام می‌شود و انجام ندادن آن هیچ محدودیتی ایجاد نمی‌کند."
        />
        <Alert tone="info" title="نام شما از استعلام می‌آید و ثابت می‌ماند">
          نام، نام خانوادگی و شماره موبایل حساب شما از استعلام‌های هویتی و ثبت‌نام گرفته می‌شوند و پس از تأیید قابل تغییر نیستند.{" "}
          <Link href="/specialist/trust" className="font-bold text-accent hover:underline">مرکز اعتماد و اعتبار حرفه‌ای</Link>{" "}
          همهٔ مراحل اختیاری ساختن اعتماد را یکجا نشان می‌دهد.
        </Alert>
        <SpecialistOnboardingVerification />
      </div>
    </AppPage>
  );
}
