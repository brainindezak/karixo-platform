"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Phone, ArrowLeft, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { showToast } from "@/components/ui/Toast";
import { broadcastAuthChange } from "@/core/hooks/useCurrentUser";
import { KarixoLogo } from "@/components/ui/KarixoLogo";
import {
  LoginHeroPanel,
  LoginPageBackground,
} from "@/components/auth/LoginHeroPanel";

import { sanitizeRedirectUrl } from "@/core/security/securityHelpers";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNextUrl = searchParams.get("next");
  const nextUrl = sanitizeRedirectUrl(rawNextUrl);

  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [loading, setLoading] = useState(false);
  const [timer, setTimer] = useState(0);

  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => {
        setTimer((t) => t - 1);
      }, 1000);

      return () => clearInterval(interval);
    }
  }, [timer]);

  const handleRequestOtp = async () => {
    const cleaned = phone.replace(/[\s\-()]+/g, "");

    if (!/^09\d{9}$/.test(cleaned)) {
      showToast(
        "error",
        "شماره موبایل معتبر نیست. مثال: ۰۹۱۲۳۴۵۶۷۸۹"
      );
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: cleaned,
          register: false,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        setStep("otp");
        setTimer(120);

        showToast("success", "کد تأیید ارسال شد");

        // Auto-fill only when the backend explicitly provides a dev OTP.
        // This does not render any development UI.
        if (data._dev_otp) {
          setOtp(data._dev_otp.split(""));
        }

        setTimeout(() => {
          otpRefs.current[0]?.focus();
        }, 100);
      } else {
        showToast(
          "error",
          data.message || "خطا در ارسال کد"
        );
      }
    } catch {
      showToast(
        "error",
        "خطا در ارتباط با سرور"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (
    index: number,
    value: string
  ) => {
    if (!/^\d*$/.test(value)) return;

    const newOtp = [...otp];

    newOtp[index] = value.slice(-1);

    setOtp(newOtp);

    // Auto-advance
    if (value && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }

    // Auto-submit
    if (
      newOtp.every((d) => d) &&
      newOtp.join("").length === 6
    ) {
      handleVerifyOtp(newOtp.join(""));
    }
  };

  const handleKeyDown = (
    index: number,
    e: React.KeyboardEvent
  ) => {
    if (
      e.key === "Backspace" &&
      !otp[index] &&
      index > 0
    ) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtp = async (
    code?: string
  ) => {
    const finalCode = code || otp.join("");

    if (finalCode.length !== 6) {
      showToast(
        "error",
        "کد تأیید ۶ رقمی را وارد کنید"
      );
      return;
    }

    setLoading(true);

    try {
      const cleaned = phone.replace(
        /[\s\-()]+/g,
        ""
      );

      const res = await fetch(
        "/api/auth/otp/verify",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            phone: cleaned,
            code: finalCode,
          }),
        }
      );

      const data = await res.json();

      if (res.ok && data.data?.user) {
        // Session is an HttpOnly cookie — the raw token is never stored
        // client-side. We only persist the user profile for UI display.
        localStorage.setItem(
          "karixo_user",
          JSON.stringify(data.data.user)
        );

        broadcastAuthChange();

        showToast(
          "success",
          "خوش آمدید!"
        );

        const role = data.data.user.role;

        if (nextUrl) {
          router.push(nextUrl as never);
        } else if (
          role === "admin" ||
          role === "super_admin"
        ) {
          router.push("/admin/dashboard");
        } else if (role === "specialist") {
          router.push("/specialist/dashboard");
        } else {
          router.push("/client/dashboard");
        }
      } else {
        showToast(
          "error",
          data.message ||
            "کد تأیید نامعتبر است"
        );
      }
    } catch {
      showToast(
        "error",
        "خطا در ارتباط با سرور"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full min-w-0 max-w-full flex">
      {/* Single, continuous background for the whole screen */}
      <LoginPageBackground />

      {/* Right desktop / brand hero */}
      <LoginHeroPanel />

      {/* Left desktop / full-width mobile login form */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">

          {/* Mobile logo */}
          <div className="lg:hidden flex justify-center mb-10">
            <KarixoLogo size={48} />
          </div>

          {/* Header */}
          <div className="mb-8">
            <h2 className="text-2xl font-bold mb-2">
              {step === "phone"
                ? "ورود به حساب"
                : "تأیید کد"}
            </h2>

            <p className="text-sm text-text-secondary">
              {step === "phone"
                ? "شماره موبایل خود را وارد کنید"
                : `کد ۶ رقمی ارسال شده به ${phone} را وارد کنید`}
            </p>
          </div>

          {/* Phone step */}
          {step === "phone" ? (
            <div className="space-y-4">
              <Input
                label="شماره موبایل"
                placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value)
                }
                icon={<Phone size={18} />}
                type="tel"
                dir="ltr"
                required
              />

              <Button
                className="w-full"
                size="lg"
                onClick={handleRequestOtp}
                loading={loading}
              >
                دریافت کد تأیید
                <ArrowLeft
                  size={18}
                  className="mr-1"
                />
              </Button>
            </div>
          ) : (
            /* OTP step */
            <div className="space-y-6">

              {/* OTP inputs */}
              <div
                className="flex justify-center gap-2"
                dir="ltr"
              >
                {otp.map((digit, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      otpRefs.current[i] = el;
                    }}
                    value={digit}
                    onChange={(e) =>
                      handleOtpChange(
                        i,
                        e.target.value
                      )
                    }
                    onKeyDown={(e) =>
                      handleKeyDown(i, e)
                    }
                    maxLength={1}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    aria-label={`رقم ${
                      i + 1
                    } کد تأیید`}
                    className="w-12 h-14 bg-surface border border-border rounded-2xl text-center text-xl
                      font-bold text-text outline-none focus:border-accent focus:ring-2 focus:ring-accent/20
                      transition-all"
                  />
                ))}
              </div>

              {/* Verify */}
              <Button
                className="w-full"
                size="lg"
                onClick={() =>
                  handleVerifyOtp()
                }
                loading={loading}
                disabled={otp.some(
                  (d) => !d
                )}
              >
                تأیید و ورود
                <KeyRound
                  size={18}
                  className="mr-1"
                />
              </Button>

              {/* Resend timer */}
              <div className="text-center">
                {timer > 0 ? (
                  <p className="text-sm text-text-muted">
                    ارسال مجدد کد تا{" "}
                    {Math.floor(
                      timer / 60
                    ).toLocaleString("fa-IR")}
                    :
                    {(timer % 60).toLocaleString(
                      "fa-IR",
                      {
                        minimumIntegerDigits: 2,
                      }
                    )}
                  </p>
                ) : (
                  <button
                    onClick={handleRequestOtp}
                    className="text-sm text-accent hover:underline"
                  >
                    ارسال مجدد کد
                  </button>
                )}
              </div>

              {/* Change phone */}
              <button
                onClick={() =>
                  setStep("phone")
                }
                className="w-full text-sm text-text-secondary hover:text-text transition-colors"
              >
                اصلاح شماره موبایل
              </button>
            </div>
          )}

          {/* Register link */}
          <div className="mt-8 pt-8 border-t border-border text-center">
            <p className="text-sm text-text-muted">
              حساب کاربری ندارید؟{" "}
              <Link
                href="/register"
                className="text-accent hover:underline font-medium"
              >
                ثبت‌نام کنید
              </Link>
            </p>
          </div>

        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-bg" />
      }
    >
      <LoginForm />
    </Suspense>
  );
}