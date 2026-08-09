"use client";

// ─── KARIXO DEV QUICK-LOGIN PANEL ─────────────────────────────────────────
// Renders ONLY when DEV_TOOLS_ENABLED is true (NODE_ENV !== "production" OR
// NEXT_PUBLIC_USE_MOCK_API === "true"). In a real production deployment this
// component always returns null — no test data, phone numbers, or one-click
// login is ever exposed to real end-users.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, LogIn, Copy, Check } from "lucide-react";
import { DEV_TOOLS_ENABLED } from "@/core/dev/devMode";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { broadcastAuthChange } from "@/core/hooks/useCurrentUser";
import { showToast } from "@/components/ui/Toast";
import { toPersianNumber } from "@/core/utils/validation";

export function DevQuickLoginPanel() {
  const router = useRouter();
  const [loadingPhone, setLoadingPhone] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  // Defense in depth: even if this component were imported somewhere
  // without an outer gate, it never renders outside dev/mock mode.
  if (!DEV_TOOLS_ENABLED) return null;

  const copyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(phone);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard not available — non-critical */
    }
  };

  const directLogin = async (phone: string) => {
    setLoadingPhone(phone);
    try {
      const res = await fetch("/api/auth/dev-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();

      if (res.ok && data.data?.token) {
        localStorage.setItem("karixo_token", data.data.token);
        localStorage.setItem("karixo_user", JSON.stringify(data.data.user));
        broadcastAuthChange();
        showToast("success", data.message || "ورود مستقیم موفق بود");
        router.push((data.data.redirectPath || "/client/dashboard") as never);
      } else {
        showToast("error", data.message || "ورود مستقیم ناموفق بود");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setLoadingPhone(null);
    }
  };

  return (
    <div className="mt-6 rounded-2xl border border-[#f59e0b]/25 bg-[#f59e0b]/5 p-4">
      <div className="mb-3 flex items-center gap-2">
        <FlaskConical size={16} className="text-[#f59e0b]" />
        <p className="text-xs font-bold text-[#f59e0b]">
          پنل ورود سریع توسعه‌دهنده
        </p>
        <span className="rounded-full bg-[#f59e0b]/15 px-2 py-0.5 text-[9px] text-[#f59e0b]">
          فقط محیط توسعه
        </span>
      </div>

      <p className="mb-3 text-[10px] leading-relaxed text-[#a1a1aa]">
        این بخش فقط زمانی نمایش داده می‌شود که <code className="font-mono">NODE_ENV=development</code> یا{" "}
        <code className="font-mono">NEXT_PUBLIC_USE_MOCK_API=true</code> باشد و در نسخه نهایی محصول برای
        کاربران عادی هرگز نمایش داده نمی‌شود.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {TEST_ACCOUNTS.map((account) => (
          <div
            key={account.id}
            className="flex items-center gap-2.5 rounded-xl border border-[#27272a] bg-[#18181b] p-2.5"
          >
            <span className="shrink-0 text-lg">{account.emoji}</span>

            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold text-[#fafafa]">{account.roleLabel}</div>
              <button
                onClick={() => copyPhone(account.phone)}
                className="flex items-center gap-1 text-[10px] font-mono text-[#71717a] hover:text-[#a1a1aa] transition-colors"
                dir="ltr"
                title="کپی شماره"
              >
                {copied === account.phone ? (
                  <Check size={10} className="text-[#22c55e]" />
                ) : (
                  <Copy size={10} />
                )}
                {account.phone}
              </button>
              <div className="text-[9px] text-[#52525b]">
                OTP: {toPersianNumber(account.otp)}
              </div>
            </div>

            <button
              onClick={() => directLogin(account.phone)}
              disabled={loadingPhone !== null}
              className="flex shrink-0 items-center gap-1 rounded-lg bg-[#3b82f6] px-2.5 py-1.5 text-[10px]
                font-medium text-white transition-colors hover:bg-[#2563eb] disabled:opacity-50"
            >
              {loadingPhone === account.phone ? (
                <span className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <LogIn size={11} />
              )}
              ورود مستقیم
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
