"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  CheckCircle,
  Clock,
  AlertTriangle,
  XCircle,
  FileText,
  Plus,
  ChevronLeft,
  Ban,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { authHeaders } from "@/components/auth/session";
import { playClickTick } from "@/core/sound/soundEngine";
import { DELIVERY_MODE_LABELS, type DeliveryMode } from "@/core/specialist/deliveryCapabilities";
import { DocumentSubmissionCard, type VerificationDoc } from "../verification/document-submission";
import type { VerificationPolicy, VerificationPolicyRequirement } from "@/core/trust/verificationPolicy";
import { IDENTITY_REQUIRED_DOCUMENT_TYPES } from "@/core/trust/identityStatus";

interface QualService {
  serviceId: string;
  serviceSlug: string;
  serviceName: string;
  categoryId: string;
  categoryName: string | null;
  claimActive: boolean;
  serviceRegistration: { configured: boolean; deliveryModes: DeliveryMode[] };
  risk: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | null;
  riskLabelFa: string | null;
  requiresLicense: boolean;
  allowExperiential?: boolean;
  evidenceHints: string[];
  status: string;
  statusLabelFa: string;
  path: string | null;
  pathLabelFa: string | null;
  qualified: boolean;
  eligibilityCode: string;
  nextActionFa: string;
  expiresAt: string | null;
  decisionSource: "engine" | "admin" | "legacy" | null;
  evaluatedAt: string | null;
  reasonCode: string | null;
  reviewNote: string | null;
  missingEvidence: string[];
}

interface QualData {
  identity: {
    status: string;
    state: string;
    approved: boolean;
    nationalCardApproved: boolean;
    selfieApproved: boolean;
    licenseApproved: boolean;
    certificateApproved: boolean;
  };
  summary: {
    totalServices: number;
    approved: number;
    pending: number;
    reviewRequired: number;
    rejected: number;
    suspended: number;
    needsLicense: number;
    unconfiguredServices: number;
    actionRequired: number;
  };
  services: QualService[];
}

interface SpecialistVerificationData {
  documents: VerificationDoc[];
  verificationPolicy: VerificationPolicy;
}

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
  return {
    href: "/specialist/qualifications",
    labelFa: "بررسی وضعیت تاییدیه",
    descriptionFa: "این مورد اختیاری است و در صورت وجود، در بررسی کارشناسی ثبت می‌شود.",
    statusSurfaceOnly: true,
  };
}

function statusVisual(svc: QualService): {
  variant: "success" | "warning" | "danger" | "info" | "default";
  icon: React.ReactNode;
} {
  if (svc.qualified) return { variant: "success", icon: <CheckCircle size={13} /> };
  if (svc.status === "rejected") return { variant: "danger", icon: <XCircle size={13} /> };
  if (svc.status === "suspended") return { variant: "danger", icon: <Ban size={13} /> };
  if (svc.status === "review_required") return { variant: "warning", icon: <AlertTriangle size={13} /> };
  return { variant: "warning", icon: <Clock size={13} /> };
}

export default function SpecialistQualificationsPage() {
  const [data, setData] = useState<QualData | null>(null);
  const [loading, setLoading] = useState(true);
  const [verificationData, setVerificationData] = useState<SpecialistVerificationData | null>(null);
  const [verificationLoading, setVerificationLoading] = useState(true);
  const [verificationError, setVerificationError] = useState(false);

  const refreshVerificationData = useCallback(async (): Promise<VerificationDoc[]> => {
    const response = await fetch("/api/specialists/me", { headers: authHeaders(), cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (!response.ok || !body?.success || !Array.isArray(body.data?.documents) ||
        !Array.isArray(body.data?.verificationPolicy?.documentRequirements)) {
      throw new Error("qualification-document-state-unavailable");
    }
    const next: SpecialistVerificationData = {
      documents: body.data.documents as VerificationDoc[],
      verificationPolicy: body.data.verificationPolicy as VerificationPolicy,
    };
    setVerificationData(next);
    setVerificationError(false);
    return next.documents;
  }, []);

  useEffect(() => {
    let active = true;
    const start = setTimeout(() => {
      void refreshVerificationData()
        .catch(() => { if (active) setVerificationError(true); })
        .finally(() => { if (active) setVerificationLoading(false); });
    }, 0);
    return () => { active = false; clearTimeout(start); };
  }, [refreshVerificationData]);

  useEffect(() => {
    fetch("/api/specialists/me/qualifications", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setData(d.data);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  // Identity already approved (live Shahkar + PersonInfo, or legacy review)
  // ⇒ the legacy national-card/selfie upload cards are retired for this
  // account. Only the identity RESULT is shown (the gate banner above);
  // the server refuses those uploads too, so the form and the API can
  // never disagree. Professional documents (license/certificate) stay.
  const policy = verificationData?.verificationPolicy ?? null;
  const policyIdentityApproved = Boolean(policy?.identityApproved);
  const visibleDocumentRequirements = (policy?.documentRequirements ?? []).filter(
    (requirement) =>
      !(
        policyIdentityApproved &&
        (IDENTITY_REQUIRED_DOCUMENT_TYPES as readonly string[]).includes(requirement.documentType)
      )
  );

  return (
    <AppPage maxWidth="4xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/specialist/dashboard"
          backLabel="بازگشت به میز کار"
          title="احراز صلاحیت خدمات"
          description="وضعیت هر خدمتی که انتخاب کرده‌اید، مدارک لازم و اقدام بعدی برای فعال‌سازی آن را اینجا دنبال کنید."
          actions={
            <Link href="/specialist/services" onClick={playClickTick}>
              <Button size="sm">
                <Plus size={15} />
                افزودن یا ویرایش خدمات
              </Button>
            </Link>
          }
        />

        {loading ? (
          <div className="space-y-3">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : !data ? (
          <Alert tone="danger" title="خطا در دریافت اطلاعات">
            دریافت وضعیت احراز صلاحیت با خطا مواجه شد. لطفاً دوباره تلاش کنید.
          </Alert>
        ) : (
          <>
            {/* ── Identity gate ── */}
            <div
              className={`rounded-2xl border p-5 ${
                data.identity.approved
                  ? "border-success/30 bg-success/8"
                  : "border-warning/30 bg-warning/8"
              }`}
            >
              <div className="flex items-start gap-4">
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
                    data.identity.approved ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
                  }`}
                >
                  {data.identity.approved ? <CheckCircle size={24} /> : <Clock size={24} />}
                </div>
                <div className="flex-1">
                  <h2 className="mb-1 text-sm font-bold text-text">
                    {data.identity.approved
                      ? "احراز هویت شما تایید شده است"
                      : "برای فعال‌سازی خدمات ابتدا احراز هویت را تکمیل کنید"}
                  </h2>
                  <p className="text-xs text-text-secondary">
                    {data.identity.approved
                      ? "خدمات کم‌ریسک شما پس از تایید هویت به‌صورت خودکار فعال می‌شوند."
                      : "احراز هویت با تطبیق شاهکار و استعلام اطلاعات هویتی در صفحهٔ احراز هویت تکمیل می‌شود؛ پس از تأیید هویت، هر خدمت بر اساس مدارک تخصصی خودش بررسی می‌شود."}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {/* Per-document identity badges belong to the retired
                        upload flow. Once the identity itself is approved the
                        banner above carries the result — no stale «—» badges
                        next to a completed identity. */}
                    {!data.identity.approved && (
                      <>
                        <Badge variant={data.identity.nationalCardApproved ? "success" : "default"} size="sm">
                          کارت ملی {data.identity.nationalCardApproved ? "✓" : "—"}
                        </Badge>
                        <Badge variant={data.identity.selfieApproved ? "success" : "default"} size="sm">
                          عکس سلفی {data.identity.selfieApproved ? "✓" : "—"}
                        </Badge>
                      </>
                    )}
                    {data.identity.licenseApproved && (
                      <Badge variant="info" size="sm">
                        مجوز تایید‌شده
                      </Badge>
                    )}
                    {data.identity.certificateApproved && (
                      <Badge variant="info" size="sm">
                        گواهینامه تایید‌شده
                      </Badge>
                    )}
                  </div>
                </div>
                {!data.identity.approved && (
                  <Link href="/specialist/verification" onClick={playClickTick}>
                    <Button size="sm" variant="outline">
                      <FileText size={14} />
                      ادامهٔ احراز هویت
                    </Button>
                  </Link>
                )}
              </div>
            </div>

            <section className="space-y-3" aria-labelledby="qualification-documents-title">
              <div>
                <h2 id="qualification-documents-title" className="text-sm font-bold text-text">مدارک صلاحیت خدمات</h2>
                <p className="mt-1 text-xs leading-6 text-text-secondary">
                  {policyIdentityApproved
                    ? "احراز هویت شما کامل شده است و بارگذاری کارت ملی یا عکس سلفی برای آن لازم نیست؛ مدارک زیر فقط شواهد تخصصی وابسته به خدمات انتخاب‌شده‌اند."
                    : "مدارک لازم بر اساس خدمات انتخاب‌شده از سمت سرور تعیین می‌شوند. احراز هویت از مسیر جداگانهٔ شاهکار و استعلام اطلاعات هویتی انجام می‌شود و جایگزین آن نیستند."}
                </p>
              </div>
              {verificationLoading ? (
                <CardSkeleton />
              ) : verificationError || !verificationData ? (
                <Alert tone="danger" title="وضعیت مدارک دریافت نشد">
                  فهرست مدارک موردنیاز دریافت نشد؛ برای جلوگیری از بارگذاری در پروندهٔ اشتباه دوباره تلاش کنید.
                  <Button size="sm" variant="outline" className="mt-3" onClick={() => {
                    setVerificationLoading(true);
                    void refreshVerificationData().catch(() => setVerificationError(true))
                      .finally(() => setVerificationLoading(false));
                  }}>تلاش دوباره</Button>
                </Alert>
              ) : visibleDocumentRequirements.length > 0 ? (
                <div className="space-y-3">
                  {visibleDocumentRequirements.map((requirement) => (
                    <DocumentSubmissionCard
                      key={requirement.documentType}
                      requirement={requirement}
                      documents={verificationData.documents}
                      onSubmitted={refreshVerificationData}
                    />
                  ))}
                </div>
              ) : policyIdentityApproved ? null : (
                <Alert tone="info" title="برای خدمات فعلی مدرک بارگذاری لازم نیست">
                  اگر خدمت دیگری اضافه شود، فهرست مدارک از سیاست سرور دوباره محاسبه خواهد شد.
                </Alert>
              )}
            </section>

            {verificationData?.verificationPolicy.evidenceRequirements.length ? (
              <section className="space-y-3" aria-labelledby="qualification-evidence-title">
                <div>
                  <h2 id="qualification-evidence-title" className="text-sm font-bold text-text">شواهد تخصصی خدمات</h2>
                  <p className="mt-1 text-xs text-text-secondary">
                    سابقه و نمونه‌کار از پروفایل تکمیل می‌شوند؛ موارد اختیاری یا معرف فقط طبق سیاست بازبینی نمایش داده می‌شوند.
                  </p>
                </div>
                {verificationData.verificationPolicy.evidenceRequirements.map((evidence) => {
                  const target = evidenceTarget(evidence);
                  return (
                    <article key={evidence.key} className="surface-card p-5">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-text">{evidence.labelFa}</h3>
                            <Badge variant={evidence.required ? "danger" : "default"} size="sm">
                              {evidence.required ? "الزامی" : "اختیاری"}
                            </Badge>
                            {evidence.done ? (
                              <Badge variant="success" size="sm">تکمیل شده</Badge>
                            ) : evidence.required ? (
                              <Badge variant="warning" size="sm">لازم است</Badge>
                            ) : (
                              <Badge variant="default" size="sm">اختیاری / در صورت وجود</Badge>
                            )}
                          </div>
                          {evidence.serviceName && <p className="text-[11px] text-text-muted">خدمت: {evidence.serviceName}</p>}
                          {target.descriptionFa && <p className="mt-1 text-[11px] text-text-muted">{target.descriptionFa}</p>}
                          {evidence.evidenceHintFa && <p className="mt-1 text-xs text-text-secondary">{evidence.evidenceHintFa}</p>}
                        </div>
                        <Link href={target.href} onClick={playClickTick} className="shrink-0">
                          <Button size="sm" variant="outline">{target.labelFa}</Button>
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </section>
            ) : null}

            {/* ── Summary counters ── */}
            {data.summary.totalServices > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="surface-card p-4">
                  <div className="text-success mb-1"><CheckCircle size={16} /></div>
                  <div className="num-tabular text-base font-bold text-text">
                    {data.summary.approved.toLocaleString("fa-IR")}
                  </div>
                  <div className="text-[11px] text-text-muted">خدمت تایید‌شده</div>
                </div>
                <div className="surface-card p-4">
                  <div className="text-warning mb-1"><Clock size={16} /></div>
                  <div className="num-tabular text-base font-bold text-text">
                    {(data.summary.pending + data.summary.reviewRequired).toLocaleString("fa-IR")}
                  </div>
                  <div className="text-[11px] text-text-muted">در انتظار / بازبینی</div>
                </div>
                <div className="surface-card p-4">
                  <div className="text-danger mb-1"><ShieldCheck size={16} /></div>
                  <div className="num-tabular text-base font-bold text-text">
                    {data.summary.needsLicense.toLocaleString("fa-IR")}
                  </div>
                  <div className="text-[11px] text-text-muted">نیازمند مجوز</div>
                </div>
                <div className="surface-card p-4">
                  <div className="text-accent mb-1"><AlertTriangle size={16} /></div>
                  <div className="num-tabular text-base font-bold text-text">
                    {data.summary.actionRequired.toLocaleString("fa-IR")}
                  </div>
                  <div className="text-[11px] text-text-muted">نیازمند اقدام</div>
                </div>
              </div>
            )}

            {/* ── Per-service list ── */}
            {data.services.length === 0 ? (
              <div className="surface-card">
                <EmptyState
                  icon={<ShieldCheck size={32} />}
                  title="هنوز خدمتی انتخاب نکرده‌اید"
                  description="ابتدا خدماتی را که ارائه می‌دهید انتخاب کنید تا احراز صلاحیت هر کدام مشخص شود."
                  action={
                    <Link href="/specialist/services" onClick={playClickTick}>
                      <Button size="sm">
                        <Plus size={15} />
                        انتخاب خدمات
                      </Button>
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-text">خدمات انتخاب‌شدهٔ شما</h3>
                {data.services.map((svc) => {
                  const visual = statusVisual(svc);
                  return (
                    <div key={svc.serviceId} className="surface-card p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1">
                          <div className="mb-1 flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-text">{svc.serviceName}</h4>
                            {svc.riskLabelFa && (
                              <Badge
                                variant={
                                  svc.requiresLicense
                                    ? "danger"
                                    : svc.risk === "HIGH"
                                      ? "warning"
                                      : "default"
                                }
                                size="sm"
                              >
                                ریسک {svc.riskLabelFa}
                              </Badge>
                            )}
                            <Badge variant={visual.variant} size="sm">
                              <span className="ml-1 inline-flex">{visual.icon}</span>
                              {svc.qualified ? "تایید‌شده" : svc.statusLabelFa}
                            </Badge>
                            {!svc.claimActive && (
                              <Badge variant="default" size="sm">غیرفعال</Badge>
                            )}
                            {!svc.serviceRegistration.configured && (
                              <Badge variant="warning" size="sm">نحوه ارائه ثبت نشده</Badge>
                            )}
                          </div>
                          {svc.categoryName && (
                            <p className="mb-1 text-[11px] text-text-muted">{svc.categoryName}</p>
                          )}
                          {svc.serviceRegistration.configured && (
                            <p className="mb-1 text-[11px] text-text-muted">
                              روش ارائه: {svc.serviceRegistration.deliveryModes.map((mode) => DELIVERY_MODE_LABELS[mode]).join("، ")}
                            </p>
                          )}
                          {svc.qualified && svc.pathLabelFa && (
                            <p className="text-[11px] text-success">{svc.pathLabelFa}</p>
                          )}
                          {!svc.qualified && (
                            <p className="mt-1 text-xs text-text-secondary">
                              <span className="font-bold text-text">اقدام بعدی: </span>
                              {svc.nextActionFa}
                            </p>
                          )}
                          {!svc.qualified && svc.missingEvidence.length > 0 && (
                            <p className="mt-1 text-[11px] text-text-muted">
                              برای تایید این خدمت لازم است: {svc.missingEvidence.join("، ")}
                            </p>
                          )}
                          {!svc.qualified && svc.evidenceHints.length > 0 && (
                            <p className="mt-1 text-[11px] text-text-muted">
                              مدارک/شواهد: {svc.evidenceHints.join("، ")}
                            </p>
                          )}
                          {svc.reviewNote && (svc.status === "rejected" || svc.status === "suspended" || svc.status === "review_required") && (
                            <p className="mt-1 text-[11px] text-text-secondary">
                              <span className="font-bold text-text">یادداشت تیم کاریکسو: </span>
                              {svc.reviewNote}
                            </p>
                          )}
                          {svc.expiresAt && (
                            <p className="mt-1 text-[11px] text-text-muted">
                              اعتبار مجوز تا: {new Date(svc.expiresAt).toLocaleDateString("fa-IR", { dateStyle: "medium" })}
                            </p>
                          )}
                          {(svc.decisionSource || svc.evaluatedAt) && (
                            <p className="mt-1 text-[11px] text-text-muted">
                              {svc.decisionSource === "admin"
                                ? "تصمیم: بررسی انسانی تیم کاریکسو"
                                : "تصمیم: ارزیابی خودکار سیستم"}
                              {svc.evaluatedAt
                                ? ` — آخرین ارزیابی: ${new Date(svc.evaluatedAt).toLocaleDateString("fa-IR", { dateStyle: "medium" })}`
                                : ""}
                            </p>
                          )}
                        </div>
                        {!svc.qualified && (
                          <Link
                            href={svc.serviceRegistration.configured ? "/specialist/verification" : "/specialist/services"}
                            onClick={playClickTick}
                            className="shrink-0"
                          >
                            <Button size="sm" variant="outline">
                              <ChevronLeft size={14} />
                              {svc.serviceRegistration.configured ? "ادامه احراز" : "ثبت نحوه ارائه"}
                            </Button>
                          </Link>
                        )}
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
