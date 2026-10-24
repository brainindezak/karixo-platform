"use client";

// ─── KARIXO STAFF LOGIN SCREEN ─────────────────────────────────────────────
// One component, one visual language, five organizational entries:
//
//   /admin/login            (all staff roles)
//   /super-admin/login      (super_admin)
//   /moderator/login        (moderator, admin, super_admin)
//   /finance/login          (financial_manager, admin, super_admin)
//   /support/desk/login     (support_agent, admin, super_admin)
//
// It reuses the exact same background + hero panel as the public /login screen
// so every entry looks like part of the same product, while the ENTRY ITSELF is
// the only thing that differs: copy, allowed roles and whether the passkey
// ceremony is offered.
//
// Security posture (all enforced server-side; this file only reflects it):
//   • the `entry` key is sent with every request, and the server rejects a
//     role that the entry does not list (WRONG_ENTRY);
//   • passkeys are a staff credential, so the public entry no longer offers
//     one — the button here is rendered only for entries that accept
//     admin / super_admin;
//   • the destination after success is the SERVER's `redirectPath`, never a
//     client-side role guess.

import { useEffect, useMemo, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Fingerprint, KeyRound, Phone, ShieldCheck } from "lucide-react";
import {
  browserSupportsWebAuthn,
  startAuthentication,
} from "@simplewebauthn/browser";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { OtpInput } from "@/components/ui/OtpInput";
import { showToast } from "@/components/ui/Toast";
import { KarixoLogo } from "@/components/ui/KarixoLogo";
import {
  LoginHeroPanel,
  LoginPageBackground,
} from "@/components/auth/LoginHeroPanel";
import { broadcastAuthChange } from "@/core/hooks/useCurrentUser";
import { authService } from "@/core/services/authService";
import { sanitizeRedirectUrl } from "@/core/security/securityHelpers";
import {
  AUTH_ENTRIES,
  AUTH_ENTRY_LIST,
  PUBLIC_ENTRY_PATH,
  type AuthEntryDefinition,
  type AuthEntryKey,
} from "@/core/auth/entries";

function StaffLoginForm({ entry }: { entry: AuthEntryDefinition }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = sanitizeRedirectUrl(searchParams.get("next"));
  const prefilledPhone = searchParams.get("phone") ?? "";

  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState(prefilledPhone);
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [phoneError, setPhoneError] = useState("");
  const [otpError, setOtpError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [timer, setTimer] = useState(0);
  const [totpRequired, setTotpRequired] = useState(false);
  const [totp, setTotp] = useState("");
  const [totpError, setTotpError] = useState("");
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [webauthnSupported] = useState(() => browserSupportsWebAuthn());
  const [passkeyLoading, setPasskeyLoading] = useState(false);

  // The other organizational entries, minus the one being viewed.
  const siblingEntries = useMemo(
    () => AUTH_ENTRY_LIST.filter((e) => e.staff && e.key !== entry.key),
    [entry.key]
  );

  useEffect(() => {
    if (timer <= 0) return;
    const interval = setInterval(() => setTimer((t) => t - 1), 1000);
    return () => clearInterval(interval);
  }, [timer]);

  // A person bounced here from the public screen already proved their phone,
  // but that attempt consumed the OTP challenge. Derived (not state-in-effect)
  // so there is no cascading render on mount.
  const notice =
    prefilledPhone && !noticeDismissed && step === "phone"
      ? "شماره شما از ورود عمومی منتقل شد؛ برای ادامه کد تأیید جدید دریافت کنید."
      : "";

  const cleanedPhone = phone.replace(/[\s\-()]+/g, "");

  const query = () => {
    const params = new URLSearchParams();
    if (nextUrl) params.set("next", nextUrl);
    if (cleanedPhone) params.set("phone", cleanedPhone);
    const q = params.toString();
    return q ? `?${q}` : "";
  };

  const handleRequestOtp = async () => {
    if (!/^09\d{9}$/.test(cleanedPhone)) {
      setPhoneError("شماره موبایل معتبر نیست. مثال: ۰۹۱۲۳۴۵۶۷۸۹");
      showToast("error", "شماره موبایل معتبر نیست. مثال: ۰۹۱۲۳۴۵۶۷۸۹");
      return;
    }
    setPhoneError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // `register: false` — a staff entry never creates an account.
        body: JSON.stringify({ phone: cleanedPhone, register: false, entry: entry.key }),
      });
      const data = await res.json();

      if (res.ok) {
        setStep("otp");
        setTimer(120);
        setOtpError(false);
        setTotpRequired(false);
        setTotp("");
        setNoticeDismissed(true);
        showToast("success", "کد تأیید ارسال شد");
        if (data._dev_otp) setOtp(String(data._dev_otp).split(""));
      } else {
        showToast("error", data.message || "خطا در ارسال کد");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  /** Re-issue the OTP without leaving the verification step. */
  const requestCodeSilently = async () => {
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleanedPhone, register: false, entry: entry.key }),
      });
      const data = await res.json();
      if (res.ok) {
        setTimer(120);
        if (data._dev_otp) setOtp(String(data._dev_otp).split(""));
      }
    } catch {
      // Non-fatal: the user can still press «ارسال مجدد کد».
    }
  };

  const handleVerifyOtp = async (code?: string, totpCode?: string) => {
    const finalCode = code || otp.join("");
    if (finalCode.length !== 6) {
      setOtpError(true);
      showToast("error", "کد تأیید ۶ رقمی را وارد کنید");
      return;
    }
    if (totpRequired && !totpCode) {
      setTotpError("کد احراز دومرحله‌ای الزامی است");
      return;
    }

    setLoading(true);
    setOtpError(false);
    setTotpError("");

    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: cleanedPhone,
          code: finalCode,
          entry: entry.key,
          ...(totpCode ? { totp: totpCode } : {}),
          ...(nextUrl ? { next: nextUrl } : {}),
        }),
      });
      const data = await res.json();

      // Second factor (TOTP) is required for this staff account. The OTP
      // challenge was consumed by this attempt (the OTP itself was correct), so
      // fetch a fresh code silently — otherwise the retry would fail on an
      // already-used challenge and the staff member would be stuck.
      if (data.error === "TOTP_REQUIRED") {
        // The account has no authenticator enrolled yet — re-sending a code
        // cannot help, so surface the message and stop.
        if (data.reason === "totp_enrollment_required") {
          showToast("error", data.message || "ابتدا احراز دومرحله‌ای را فعال کنید");
          return;
        }

        setTotpRequired(true);
        setTotpError(data.message || "کد احراز دومرحله‌ای را وارد کنید");
        setOtp(["", "", "", "", "", ""]);
        setOtpError(false);
        showToast(
          "error",
          data.message || "برای این حساب احراز دومرحله‌ای لازم است؛ کد تأیید تازه ارسال شد"
        );
        void requestCodeSilently();
        return;
      }

      // The account belongs to a different audience → the server names the
      // entry that owns it. We never guess a destination on the client.
      if (data.error === "WRONG_ENTRY") {
        showToast("error", data.message || "این حساب در این ورودی مجاز نیست");
        const target = typeof data.loginPath === "string" ? data.loginPath : null;
        if (target && target.startsWith("/")) {
          const params = new URLSearchParams();
          if (nextUrl) params.set("next", nextUrl);
          // Carry the phone over so the correct entry pre-fills it.
          if (cleanedPhone) params.set("phone", cleanedPhone);
          const q = params.toString();
          router.push((q ? `${target}?${q}` : target) as never);
        }
        return;
      }

      if (data.error === "REGISTRATION_REQUIRED") {
        showToast("error", "این شماره ثبت‌نام نشده است؛ ابتدا از صفحه ثبت‌نام حساب بسازید");
        return;
      }

      if (res.ok && data.data?.user) {
        // The HttpOnly session cookie is the authoritative credential; the
        // localStorage object is only a UI mirror for the session store.
        localStorage.setItem("karixo_user", JSON.stringify(data.data.user));
        broadcastAuthChange();
        showToast("success", "خوش آمدید!");

        const destination = data.data.redirectPath as string | undefined;
        if (destination && destination.startsWith("/")) {
          router.push(destination as never);
        }
        return;
      }

      setOtpError(true);
      showToast("error", data.message || "کد تأیید نامعتبر است");
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setLoading(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setPasskeyLoading(true);
    try {
      const begin = await authService.beginWebAuthnLogin(nextUrl || null, entry.key);
      if (!begin.success || !begin.options) {
        showToast("error", begin.message || "ورود با کلید عبور در دسترس نیست");
        return;
      }

      const response = await startAuthentication({
        optionsJSON: begin.options as Parameters<typeof startAuthentication>[0]["optionsJSON"],
      });

      const finish = await authService.finishWebAuthnLogin(response, nextUrl || null, entry.key);

      if (finish.success && finish.redirectPath) {
        if (finish.user) {
          localStorage.setItem("karixo_user", JSON.stringify(finish.user));
          broadcastAuthChange();
        }
        showToast("success", "ورود با کلید عبور موفقیت‌آمیز بود");
        router.push(finish.redirectPath as never);
        return;
      }

      showToast("error", finish.message || "ورود با کلید عبور ناموفق بود");
    } catch (err) {
      showToast("error", "ورود با کلید عبور ناموفق بود");
      console.error("[staff-login] passkey", err);
    } finally {
      setPasskeyLoading(false);
    }
  };

  const heading = step === "phone" ? entry.title : totpRequired ? "تأیید دومرحله‌ای" : "تأیید کد";
  const subheading =
    step === "phone"
      ? entry.subtitle
      : totpRequired
      ? "کد ۶ رقمی برنامه احراز هویت (Authenticator) را وارد کنید"
      : `کد ۶ رقمی ارسال شده به ${phone} را وارد کنید`;

  return (
    <div className="flex min-h-screen w-full min-w-0 max-w-full">
      <LoginPageBackground />

      <LoginHeroPanel
        title="کاریکسو"
        subtitle={entry.heroSubtitle}
        tagline={entry.heroTagline}
      />

      <div className="relative z-10 flex flex-1 items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md rounded-2xl border border-border/70 bg-bg/70 p-6 shadow-elevated backdrop-blur-md sm:p-8 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none">
          <div className="mb-8 flex justify-center lg:hidden">
            <KarixoLogo size={48} />
          </div>

          <div className="mb-8">
            <span className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-medium text-white/80 backdrop-blur-sm">
              <ShieldCheck size={13} aria-hidden="true" />
              {entry.label}
            </span>

            <h2 className="mb-2 text-2xl font-bold">{heading}</h2>
            <p className="text-sm text-text-secondary">{subheading}</p>
          </div>

          {notice && step === "phone" && (
            <p className="mb-4 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning" role="status">
              {notice}
            </p>
          )}

          {step === "phone" ? (
            <div className="space-y-4">
              <Input
                label="شماره موبایل سازمانی"
                placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (phoneError) setPhoneError("");
                }}
                icon={<Phone size={18} />}
                type="tel"
                dir="ltr"
                required
                error={phoneError}
                hint="شماره باید با ۰۹ شروع شود"
              />

              <Button className="w-full" size="lg" onClick={handleRequestOtp} loading={loading}>
                دریافت کد تأیید
                <ArrowLeft size={18} className="mr-1" />
              </Button>

              {entry.passkey && webauthnSupported && (
                <>
                  <div className="flex items-center gap-3 py-1">
                    <span className="h-px flex-1 bg-border" />
                    <span className="text-xs text-text-muted">یا</span>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                  <Button
                    variant="outline"
                    className="w-full"
                    size="lg"
                    onClick={handlePasskeyLogin}
                    loading={passkeyLoading}
                  >
                    <Fingerprint size={18} className="ml-1" />
                    ورود با کلید عبور
                  </Button>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <OtpInput
                value={otp}
                onChange={(next) => {
                  setOtp(next);
                  setOtpError(false);
                }}
                // Organizational entries do NOT auto-submit: the second factor
                // (when enrolled) is entered in the same step, and a premature
                // verify would consume the single-use OTP challenge.
                onComplete={() => setOtpError(false)}
                disabled={loading}
                error={otpError}
              />
              {otpError && (
                <p className="text-center text-xs text-danger" role="alert">
                  کد وارد شده نامعتبر است
                </p>
              )}

              {/* Staff entries always expose the second-factor field: filling it
                  together with the OTP keeps the OTP challenge single-use and
                  avoids a new SMS on every attempt. */}
              <Input
                label={totpRequired ? "کد احراز دومرحله‌ای" : "کد احراز دومرحله‌ای (در صورت فعال بودن)"}
                placeholder="۱۲۳۴۵۶"
                value={totp}
                onChange={(e) => {
                  setTotp(e.target.value.replace(/\D/g, "").slice(0, 6));
                  if (totpError) setTotpError("");
                }}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                error={totpError}
                hint={
                  totpRequired
                    ? "کد تأیید تازه ارسال شد؛ کد پیامکی جدید و کد برنامه Authenticator را وارد کنید"
                    : "از برنامه Authenticator روی دستگاه شما — برای حساب‌های دارای 2FA الزامی است"
                }
                required={totpRequired}
              />

              <Button
                className="w-full"
                size="lg"
                onClick={() => handleVerifyOtp(undefined, totpRequired ? totp : undefined)}
                loading={loading}
                disabled={otp.some((d) => !d) || (totpRequired && totp.length !== 6)}
              >
                تأیید و ورود
                <KeyRound size={18} className="mr-1" />
              </Button>

              <div className="text-center">
                {timer > 0 ? (
                  <p className="num-tabular text-sm text-text-muted">
                    ارسال مجدد کد تا{" "}
                    {Math.floor(timer / 60).toLocaleString("fa-IR")}:
                    {(timer % 60).toLocaleString("fa-IR", {
                      minimumIntegerDigits: 2,
                    })}
                  </p>
                ) : (
                  <button onClick={handleRequestOtp} className="text-sm text-accent hover:underline">
                    ارسال مجدد کد
                  </button>
                )}
              </div>

              <button
                onClick={() => {
                  setStep("phone");
                  setOtp(["", "", "", "", "", ""]);
                  setOtpError(false);
                  setTotpRequired(false);
                  setTotp("");
                  setTotpError("");
                }}
                className="w-full text-sm text-text-secondary transition-colors hover:text-text"
              >
                اصلاح شماره موبایل
              </button>
            </div>
          )}

          {/* ── Entry navigation ─────────────────────────────────────────
              Staff members never land on the public screen by accident, and
              a customer who wandered in here gets a one-click way out. */}
          <div className="mt-8 space-y-4 border-t border-border pt-6">
            <Link
              href={`${PUBLIC_ENTRY_PATH}${query()}`}
              className="block text-center text-sm text-text-muted transition-colors hover:text-text-secondary"
            >
              ورود کاربران عادی (مشتری و متخصص)
            </Link>

            {siblingEntries.length > 0 && (
              <div className="space-y-2">
                <p className="text-center text-[11px] text-text-faint">سایر ورودی‌های سازمانی</p>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {siblingEntries.map((sibling) => (
                    <Link
                      key={sibling.key}
                      href={`${sibling.path}${query()}`}
                      className="rounded-full border border-border px-2.5 py-1 text-[11px] text-text-muted transition-colors hover:border-accent/40 hover:text-text-secondary"
                    >
                      {sibling.label}
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <p className="text-center text-[11px] leading-relaxed text-text-faint">
              این صفحه مخصوص کارکنان کاریکسو است. تمام ورودها ثبت و قابل بررسی‌اند.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Screen shell keyed by entry — one thin page per organizational address. */
export function StaffLoginScreen({ entryKey }: { entryKey: AuthEntryKey }) {
  const entry = AUTH_ENTRIES[entryKey];

  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <StaffLoginForm entry={entry} />
    </Suspense>
  );
}
