"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ShieldCheck,
  KeyRound,
  Smartphone,
  Monitor,
  Trash2,
  Copy,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { showToast } from "@/components/ui/Toast";
import { AppPage } from "@/components/layout/AppPage";
import { PageHeader } from "@/components/ui/PageHeader";
import { useCurrentUser } from "@/core/hooks/useCurrentUser";
import {
  authService,
  type SessionDevice,
} from "@/core/services/authService";

const STAFF_ROLES = [
  "moderator",
  "support_agent",
  "financial_manager",
  "admin",
  "super_admin",
] as const;

function isStaffRole(role?: string): boolean {
  return !!role && (STAFF_ROLES as readonly string[]).includes(role);
}

function formatDate(value?: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function shortAgent(agent: string | null): string {
  if (!agent) return "دستگاه ناشناخته";
  if (/android/i.test(agent)) return "اندروید";
  if (/iphone|ipad|ios/i.test(agent)) return "iOS";
  if (/windows/i.test(agent)) return "ویندوز";
  if (/macintosh|mac os/i.test(agent)) return "مک";
  if (/linux/i.test(agent)) return "لینوکس";
  return agent.slice(0, 48);
}

export default function SecurityPage() {
  const session = useCurrentUser();
  const user = session.user;

  // Recovery codes
  const [activeCodes, setActiveCodes] = useState<number | null>(null);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [generating, setGenerating] = useState(false);

  // TOTP
  const [totpStatus, setTotpStatus] = useState<"unknown" | "enrolled" | "not_enrolled" | "pending">("unknown");
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpUrl, setTotpUrl] = useState<string | null>(null);
  const [totpToken, setTotpToken] = useState("");
  const [totpVerifying, setTotpVerifying] = useState(false);

  // Sessions
  const [devices, setDevices] = useState<SessionDevice[]>([]);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    const codesRes = await authService.getRecoveryCodesStatus();
    if (codesRes.success) setActiveCodes(codesRes.activeCount ?? 0);

    const sessionsRes = await authService.listSessions();
    if (sessionsRes.success) setDevices(sessionsRes.sessions ?? []);

    // TOTP status is inferred from the enroll endpoint's conflict signal is
    // not available; we keep the local state derived by user actions plus a
    // light "test a code" that returns success only when enrolled.
  }, []);

  useEffect(() => {
    if (!user) return;
    // Deferred by one macrotask so no setState runs synchronously inside the
    // effect body (react-hooks/set-state-in-effect). UI behavior is unchanged
    // — the load is async either way and the sections show their loading
    // placeholders until the data arrives.
    const timer = setTimeout(() => void loadStatus(), 0);
    return () => clearTimeout(timer);
  }, [user, loadStatus]);

  async function handleGenerateCodes() {
    if (!user) return;
    setGenerating(true);
    try {
      const res = await authService.generateRecoveryCodes();
      if (res.success && res.codes) {
        setNewCodes(res.codes);
        setActiveCodes(res.codes.length);
        showToast("success", "کدهای بازیابی ساخته شدند");
      } else {
        showToast("error", res.message || "خطا در ساخت کدهای بازیابی");
      }
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopyCodes() {
    if (!newCodes) return;
    try {
      await navigator.clipboard.writeText(newCodes.join("\n"));
      showToast("success", "کدها کپی شدند");
    } catch {
      showToast("error", "کپی خودکار ممکن نیست — کدها را دستی کپی کنید");
    }
  }

  async function handleEnrollTotp() {
    if (!user) return;
    const res = await authService.enrollTotp(`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim());
    if (res.success && res.secret && res.otpauthUrl) {
      setTotpSecret(res.secret);
      setTotpUrl(res.otpauthUrl);
      setTotpStatus("pending");
      showToast("success", "کد امنیتی را ذخیره و سپس آن را تایید کنید");
    } else {
      showToast("error", res.message || "خطا در فعال‌سازی");
    }
  }

  async function handleConfirmTotp() {
    if (!totpToken.trim()) return;
    setTotpVerifying(true);
    try {
      const res = await authService.verifyTotp(totpToken.trim());
      if (res.success) {
        setTotpStatus("enrolled");
        setTotpSecret(null);
        setTotpUrl(null);
        setTotpToken("");
        showToast("success", "احراز دومرحله‌ای فعال شد");
      } else {
        showToast("error", res.message || "کد نامعتبر است");
      }
    } finally {
      setTotpVerifying(false);
    }
  }

  async function handleRevoke(id: string) {
    setRevokingId(id);
    try {
      const res = await authService.revokeSession(id);
      if (res.success) {
        showToast("success", "نشست قطع شد");
        setDevices((prev) =>
          prev.map((d) => (d.id === id ? { ...d, revokedAt: new Date().toISOString() } : d))
        );
      } else {
        showToast("error", res.error || res.message || "خطا در قطع نشست");
      }
    } finally {
      setRevokingId(null);
    }
  }

  const staff = isStaffRole(user?.role);

  return (
    <AppPage>
      <PageHeader title="امنیت حساب" description="کدهای بازیابی، ورود دومرحله‌ای و دستگاه‌ها" />

      <div className="space-y-6">
        {/* ── Recovery codes ── */}
        <Card className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <KeyRound className="h-6 w-6 text-accent" aria-hidden />
            <h2 className="text-lg font-bold">کدهای بازیابی</h2>
            <Badge variant="success">{activeCodes ?? "…"} کد فعال</Badge>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            اگر به پیامک دسترسی ندارید (سفر، تعویض سیم‌کارت یا قطعی اپراتور)، با یکی از
            کدهای بازیابی می‌توانید وارد حساب شوید. هر کد فقط یک‌بار قابل استفاده است و
            ساخت مجموعه جدید، کدهای قبلی را باطل می‌کند.
          </p>

          {newCodes ? (
            <div className="rounded-lg border border-border bg-muted/40 p-4 mb-4" dir="ltr">
              <div className="grid grid-cols-2 gap-2 font-mono text-sm">
                {newCodes.map((c, i) => (
                  <span key={c} className="tracking-wide">
                    {i + 1}. {c}
                  </span>
                ))}
              </div>
              <Button variant="outline" size="sm" className="mt-3" onClick={handleCopyCodes}>
                <Copy className="h-4 w-4 ml-2" aria-hidden />
                کپی همه کدها
              </Button>
              <p className="mt-2 text-xs text-danger">
                این کدها فقط همین حالا نمایش داده می‌شوند — قبل از بستن صفحه آن‌ها را ذخیره کنید.
              </p>
            </div>
          ) : (
            <Button onClick={handleGenerateCodes} disabled={generating}>
              <RefreshCw className="h-4 w-4 ml-2" aria-hidden />
              {generating ? "در حال ساخت…" : "ساخت کدهای بازیابی"}
            </Button>
          )}
        </Card>

        {/* ── Staff TOTP ── */}
        {staff && (
          <Card className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <ShieldCheck className="h-6 w-6 text-accent" aria-hidden />
              <h2 className="text-lg font-bold">ورود دومرحله‌ای (TOTP)</h2>
              {totpStatus === "enrolled" && <Badge>فعال</Badge>}
            </div>

            {totpStatus === "not_enrolled" || totpStatus === "unknown" ? (
              <>
                <p className="text-sm text-muted-foreground mb-4">
                  با فعال‌سازی ورود دومرحله‌ای، علاوه بر کد پیامکی، برای ورود به حساب
                  کارمندی به کد اپلیکیشن احراز هویت (مثل Google Authenticator) نیاز خواهید داشت.
                </p>
                <Button onClick={handleEnrollTotp}>
                  <Smartphone className="h-4 w-4 ml-2" aria-hidden />
                  فعال‌سازی ورود دومرحله‌ای
                </Button>
              </>
            ) : totpStatus === "pending" ? (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  کد امنیتی را در اپلیکیشن احراز هویت اضافه کنید (یا از لینک زیر استفاده کنید)
                  و کد شش‌رقمی را برای تایید وارد کنید.
                </p>
                {totpUrl && (
                  <a
                    href={totpUrl}
                    className="text-sm text-accent underline break-all"
                    dir="ltr"
                  >
                    {totpUrl}
                  </a>
                )}
                {totpSecret && (
                  <div className="rounded-lg border border-border bg-muted/40 p-3 font-mono text-sm" dir="ltr">
                    {totpSecret}
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <Input
                    value={totpToken}
                    onChange={(e) => setTotpToken(e.target.value)}
                    placeholder="کد ۶ رقمی"
                    inputMode="numeric"
                    maxLength={6}
                    className="max-w-[160px]"
                  />
                  <Button onClick={handleConfirmTotp} disabled={totpVerifying}>
                    {totpVerifying ? "در حال تایید…" : "تایید و فعال‌سازی"}
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                ورود دومرحله‌ای برای حساب شما فعال است — در ورود بعدی علاوه بر کد پیامکی،
                کد اپلیکیشن احراز هویت خواسته می‌شود.
              </p>
            )}
          </Card>
        )}

        {/* ── Sessions ── */}
        <Card className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <Monitor className="h-6 w-6 text-accent" aria-hidden />
            <h2 className="text-lg font-bold">دستگاه‌ها و نشست‌ها</h2>
          </div>
          {devices.length === 0 ? (
            <p className="text-sm text-muted-foreground">در حال بارگذاری نشست‌ها…</p>
          ) : (
            <ul className="space-y-3">
              {devices.map((d) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between gap-4 rounded-lg border border-border p-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{shortAgent(d.userAgent)}</span>
                      {d.isCurrent ? <Badge variant="info">این دستگاه</Badge> : null}
                      {d.revokedAt ? <Badge variant="danger">قطع شده</Badge> : null}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      آخرین فعالیت: {formatDate(d.lastUsedAt)} · IP: {d.ipAddress || "—"}
                    </div>
                  </div>
                  {!d.isCurrent && !d.revokedAt && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleRevoke(d.id)}
                      disabled={revokingId === d.id}
                    >
                      <Trash2 className="h-4 w-4 ml-2" aria-hidden />
                      قطع نشست
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </AppPage>
  );
}
