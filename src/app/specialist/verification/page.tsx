"use client";

import { useState, useEffect, useCallback } from "react";
import { CheckCircle, Clock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { authHeaders } from "@/components/auth/session";
import type {
  VerificationPolicy,
  VerificationPolicyRequirement,
} from "@/core/trust/verificationPolicy";
import { DocumentSubmissionCard, type VerificationDoc } from "./document-submission";

// The requirement set, the required/optional flag and the fulfilled state all
// come from the server-resolved `verificationPolicy`. The page never re-derives
// risk, classifies a service or decides what a service needs.

// Presentation routing only. The policy already tells us what is required and
// whether it is done; this map only sends the specialist to the EXISTING
// surface where each evidence type is actually handled.
interface EvidenceTarget {
  href: string;
  labelFa: string;
  descriptionFa: string;
  statusSurfaceOnly: boolean;
}

function evidenceTarget(evidence: VerificationPolicyRequirement): EvidenceTarget {
  if (evidence.kind === "history") {
    return {
      href: "/specialist/profile",
      labelFa: "تکمیل سابقه در پروفایل",
      descriptionFa: "سابقهٔ کاری و سال‌های تجربه در بخش پروفایل ثبت می‌شود.",
      statusSurfaceOnly: false,
    };
  }
  if (evidence.key.startsWith("portfolio:")) {
    return {
      href: "/specialist/profile",
      labelFa: "افزودن نمونه‌کار در پروفایل",
      descriptionFa: "نمونه‌کارها در بخش پروفایل افزوده می‌شوند.",
      statusSurfaceOnly: false,
    };
  }
  // references / portfolio-or-reference have no specialist-facing entry flow;
  // this surface is status/review information only.
  return {
    href: "/specialist/qualifications",
    labelFa: "بررسی وضعیت تاییدیه",
    descriptionFa: "این مورد اختیاری است و در صورت وجود، در بررسی کارشناسی ثبت می‌شود.",
    statusSurfaceOnly: true,
  };
}

export default function VerificationPage() {
  const [docs, setDocs] = useState<VerificationDoc[]>([]);
  const [policy, setPolicy] = useState<VerificationPolicy | null>(null);
  const [policyError, setPolicyError] = useState(false);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (): Promise<{ documents: VerificationDoc[]; policy: VerificationPolicy }> => {
    const response = await fetch("/api/specialists/me", { headers: authHeaders(), cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.success || !data.data?.verificationPolicy) throw new Error("verification state unavailable");
    return {
      documents: (data.data.documents ?? []) as VerificationDoc[],
      policy: data.data.verificationPolicy as VerificationPolicy,
    };
  }, []);

  const refreshProfile = useCallback(async (): Promise<VerificationDoc[]> => {
    const next = await fetchProfile();
    setDocs(next.documents);
    setPolicy(next.policy);
    setPolicyError(false);
    return next.documents;
  }, [fetchProfile]);

  useEffect(() => {
    let active = true;
    void fetchProfile()
      .then((next) => {
        if (!active) return;
        setDocs(next.documents);
        setPolicy(next.policy);
        setPolicyError(false);
      })
      .catch(() => { if (active) setPolicyError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [fetchProfile]);

  const isVerified = policy?.identityApproved ?? false;
  const requiredTotal = policy?.documentSummary?.required ?? 0;
  const approvedRequired = policy?.documentSummary?.requiredSatisfied ?? 0;
  const progress = policy?.documentSummary?.percent ?? 0;

  return (
    <AppPage maxWidth="3xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/dashboard"
          backLabel="بازگشت به میز کار"
          title="احراز هویت و مدارک"
          description="کارت ملی و عکس سلفی پایهٔ احراز هویت است. مدارک تخصصی/مجوز بسته به خدماتی که انتخاب می‌کنید لازم می‌شوند."
        />

        <Alert tone="info" title="احراز صلاحیت بر اساس خدمات شماست">
          سطح مدارک موردنیاز به خدماتی که انتخاب کرده‌اید بستگی دارد. برای دیدن وضعیت هر خدمت و اینکه چه مدرکی لازم است، به{" "}
          <a href="/specialist/qualifications" className="font-bold text-accent hover:underline">
            صفحهٔ احراز صلاحیت خدمات
          </a>{" "}
          بروید. اگر هنوز خدمتی انتخاب نکرده‌اید، ابتدا از بخش{" "}
          <a href="/specialist/services" className="font-bold text-accent hover:underline">
            نحوه ارائه خدمات
          </a>{" "}
          خدمات خود را مشخص کنید.
        </Alert>

        {loading ? (
          <p className="py-10 text-center text-sm text-text-muted">در حال بارگذاری وضعیت مدارک...</p>
        ) : policyError || !policy ? (
          <Alert tone="danger" title="خطا در دریافت وضعیت احراز هویت">
            وضعیت موردنیاز بر اساس خدمات شما دریافت نشد. لطفاً دوباره تلاش کنید یا با پشتیبانی تماس بگیرید.
          </Alert>
        ) : (
          <>
            <div className={`rounded-2xl border p-6 ${isVerified ? "border-success/30 bg-success/8" : "border-warning/30 bg-warning/8"}`}>
              <div className="flex items-center gap-4">
                <div className={`flex h-14 w-14 items-center justify-center rounded-2xl ${isVerified ? "bg-success/15 text-success" : "bg-warning/15 text-warning"}`}>
                  {isVerified ? <CheckCircle size={28} /> : <Clock size={28} />}
                </div>
                <div className="flex-1">
                  <h2 className="mb-1 text-base font-bold text-text">
                    {isVerified ? "حساب شما احراز هویت شده است" : "فرآیند احراز هویت در جریان است"}
                  </h2>
                  <p className="text-xs text-text-secondary">
                    {isVerified
                      ? "نشان تایید کاریکسو روی پروفایل شما نمایش داده می‌شود."
                      : `${approvedRequired.toLocaleString("fa-IR")} از ${requiredTotal.toLocaleString("fa-IR")} مدرک ضروری تایید شده است`}
                  </p>
                </div>
              </div>
              <div className="mt-4 h-2 overflow-hidden rounded-full border border-border bg-surface-muted">
                <div
                  className={`h-full transition-all ${isVerified ? "bg-success" : "bg-warning"}`}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            {policy.services.length > 0 && (
              <div className="rounded-2xl border p-5 border-border bg-surface-muted/50">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-text">حساسیت خدمات انتخابی</h3>
                  {policy.effectiveRisk ? (
                    <Badge
                      variant={
                        policy.effectiveRisk === "CRITICAL"
                          ? "danger"
                          : policy.effectiveRisk === "HIGH"
                            ? "danger"
                            : policy.effectiveRisk === "MEDIUM"
                              ? "warning"
                              : "success"
                      }
                      size="sm"
                    >
                      {policy.effectiveRisk === "CRITICAL"
                        ? "بحرانی ⚫"
                        : policy.effectiveRisk === "HIGH"
                          ? "زیاد 🔴"
                          : policy.effectiveRisk === "MEDIUM"
                            ? "متوسط 🟡"
                            : "کم 🟢"}
                    </Badge>
                  ) : (
                    <Badge variant="default" size="sm">در حال بررسی</Badge>
                  )}
                  {policy.requiresLicense && <Badge variant="danger" size="sm">پروانه قانونی لازم است</Badge>}
                  {policy.needsSupport && <Badge variant="warning" size="sm">نیاز به بررسی پشتیبانی</Badge>}
                </div>
                <p className="mt-2 text-xs text-text-secondary">
                  {policy.services.map((s) => `${s.serviceName} (${s.riskLabelFa ?? "بدون طبقه‌بندی"})`).join("، ")}
                </p>
              </div>
            )}

            {policy.needsSupport && (
              <Alert tone="warning" title="یکی از خدمات انتخابی در طبقه‌بندی ریسک تعریف نشده است">
                برای این خدمت پیش از ادامه، با پشتیبانی کاریکسو تماس بگیرید.
              </Alert>
            )}

            <Alert tone="info" title="چرا احراز هویت لازم است؟">
              تایید مدارک هویت و مهارت، اعتماد کارفرما را افزایش می‌دهد و امکان تسویه به شبا را پس از تایید مالی باز می‌کند. مدارک پس از بارگذاری توسط کارشناسان بررسی می‌شوند.
            </Alert>

            <div className="space-y-3">
              <h3 className="text-sm font-bold text-text">مدارک شناسایی و مهارتی</h3>
              {policy.documentRequirements.map((requirement) => (
                <DocumentSubmissionCard
                  key={requirement.documentType}
                  requirement={requirement}
                  documents={docs}
                  onSubmitted={refreshProfile}
                />
              ))}
            </div>

            {policy.evidenceRequirements.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-text">شواهد تخصصی خدمات</h3>
                <p className="text-xs text-text-secondary">
                  سابقهٔ کاری و نمونه‌کار از طریق پروفایل تکمیل می‌شوند. موارد اختیاری/معرف فقط در صفحهٔ تاییدیهٔ خدمات بررسی یا ثبت می‌شوند.
                </p>
                {policy.evidenceRequirements.map((evidence: VerificationPolicyRequirement) => {
                  const target = evidenceTarget(evidence);
                  return (
                    <div key={evidence.key} className="surface-card p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1">
                          <div className="mb-1 flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-text">{evidence.labelFa}</h4>
                            {evidence.required ? (
                              <Badge variant="danger" size="sm">الزامی</Badge>
                            ) : (
                              <Badge variant="default" size="sm">اختیاری</Badge>
                            )}
                            {evidence.done ? (
                              <Badge variant="success" size="sm">تکمیل شده</Badge>
                            ) : evidence.required ? (
                              <Badge variant="warning" size="sm">لازم است</Badge>
                            ) : (
                              <Badge variant="default" size="sm">اختیاری / در صورت وجود</Badge>
                            )}
                          </div>
                          {evidence.serviceName && (
                            <p className="text-[11px] text-text-faint">خدمت: {evidence.serviceName}</p>
                          )}
                          {target.descriptionFa && (
                            <p className="mt-1 text-[11px] text-text-faint">{target.descriptionFa}</p>
                          )}
                          {evidence.evidenceHintFa && (
                            <p className="mt-1 text-xs text-text-muted">{evidence.evidenceHintFa}</p>
                          )}
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="shrink-0"
                          onClick={() => window.location.assign(target.href)}
                        >
                          {target.labelFa}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </AppPage>
  );
}
