"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Globe,
  Home,
  MapPin,
  Clock,
  Zap,
  Info,
  Save,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { KarixoBrandLink } from "@/components/ui/KarixoLogo";
import { Badge } from "@/components/ui/Badge";
import { LocationPicker } from "@/components/ui/LocationPicker";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { SpecialtySelector } from "@/components/specialist/SpecialtySelector";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";
import { CITY_BY_SLUG } from "@/db/geography";
import { DELIVERY_MODE_LABELS, type DeliveryMode, PRICE_OVERRIDE_BOUNDS } from "@/core/specialist/deliveryCapabilities";
import { ShieldCheck } from "lucide-react";
import type { SpecialistServiceCatalogEntry } from "@/core/specialist/serviceCatalog";
import type { PrimaryServiceSelection } from "@/components/specialist/SpecialtySelector";
import { firstIncompleteSpecialistOnboardingPath } from "@/core/specialist/onboardingState";
import { queryKeys } from "@/core/hooks/queries/keys";

// The picker is DB-authoritative and retains root category, subcategory, optional
// catalog group, service risk, and public catalog keywords for robust search.
interface CatalogEntry extends SpecialistServiceCatalogEntry {
  riskLabelFa: string | null;
}

interface CapabilityForm {
  deliveryModes: DeliveryMode[];
  requiresVisit: boolean;
  requiresScheduling: boolean;
  acceptsUrgent: boolean;
  cityIds: string[];
  radiusKm: string;
  allowsOutsideArea: boolean;
  durationMinutes: string;
  customerPrerequisites: string;
  acceptsMilestoneWork: boolean;
  isActive: boolean;
  /**
   * This specialist's own price for the service, in Toman, as raw input text.
   * Empty means "no override" and the catalog floor (`services.min_price`)
   * applies — the precedence already implemented in `api/bookings`. Validated
   * server-side by `parseDeliveryInput`; the client never decides whether a
   * price is acceptable.
   */
  priceOverride: string;
}

interface SavedConfig extends CapabilityForm {
  id: string;
  serviceId: string;
  serviceName: string;
  categoryName: string | null;
  isHybrid: boolean;
}

interface ServiceBookingConfigRow {
  id: string;
  serviceId: string;
  serviceName: string;
  categoryName: string | null;
  deliveryModes: DeliveryMode[];
  requiresVisit: boolean;
  requiresScheduling: boolean;
  acceptsUrgent: boolean;
  serviceArea?: { cityIds?: string[]; radiusKm?: number | null; allowsOutsideArea?: boolean } | null;
  durationMinutes?: number | null;
  customerPrerequisites?: string | null;
  acceptsMilestoneWork: boolean;
  isActive: boolean;
  priceOverride?: number | null;
  isHybrid: boolean;
}

interface ServiceBookingConfigSnapshot {
  success: boolean;
  data: {
    catalog?: CatalogEntry[];
    configs?: ServiceBookingConfigRow[];
    platformPayment?: { note?: string | null };
  };
}

const EMPTY: CapabilityForm = {
  deliveryModes: [],
  requiresVisit: false,
  requiresScheduling: false,
  acceptsUrgent: false,
  cityIds: [],
  radiusKm: "",
  allowsOutsideArea: false,
  durationMinutes: "",
  customerPrerequisites: "",
  acceptsMilestoneWork: false,
  isActive: true,
  priceOverride: "",
};

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        playClickTick();
        onChange(!checked);
      }}
      className={`w-full text-right rounded-2xl border px-4 py-3 transition-colors ${
        checked ? "bg-blue-500/10 border-blue-500/40" : "bg-zinc-950 border-zinc-800 hover:border-zinc-700"
      }`}
      aria-pressed={checked}
      aria-label={label}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-bold text-white">{label}</span>
        <span
          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
            checked ? "bg-blue-600" : "bg-zinc-700"
          }`}
          aria-hidden="true"
        >
          <span
            className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
              checked ? "right-0.5" : "right-5"
            }`}
          />
        </span>
      </div>
      {hint && <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">{hint}</p>}
    </button>
  );
}

export default function SpecialistServicesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [configLoading, setConfigLoading] = useState(true);
  const [configLoadError, setConfigLoadError] = useState(false);
  const configLoadSequence = useRef(0);
  const [saving, setSaving] = useState(false);
  const [configs, setConfigs] = useState<SavedConfig[]>([]);
  const [configRevision, setConfigRevision] = useState(0);
  const [draftForm, setDraftForm] = useState<{
    serviceId: string;
    revision: number;
    value: CapabilityForm;
  } | null>(null);
  const [areaProvince, setAreaProvince] = useState("");
  const [areaCity, setAreaCity] = useState("");
  const [platformNote, setPlatformNote] = useState("");
  const [primaryService, setPrimaryService] = useState<PrimaryServiceSelection | null>(null);
  const primaryServiceIdRef = useRef<string | null>(null);
  // The DB-backed active catalog powers the qualification preview. The one
  // primary service itself is selected and persisted by SpecialtySelector.
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);

  const fetchConfigSnapshot = useCallback(async () => {
    const response = await fetch("/api/specialists/me/service-booking-configs", { headers: authHeaders() });
    const data = await response.json().catch(() => null) as ServiceBookingConfigSnapshot | null;
    if (!response.ok || !data?.success) throw new Error("service_config_unavailable");
    return data;
  }, []);

  const applyConfigSnapshot = useCallback((data: ServiceBookingConfigSnapshot) => {
    setCatalog(data.data.catalog ?? []);
    setPlatformNote(data.data.platformPayment?.note ?? "");
    setConfigs(
      (data.data.configs ?? []).map((config) => ({
        id: config.id,
        serviceId: config.serviceId,
        serviceName: config.serviceName,
        categoryName: config.categoryName,
        deliveryModes: config.deliveryModes,
        requiresVisit: config.requiresVisit,
        requiresScheduling: config.requiresScheduling,
        acceptsUrgent: config.acceptsUrgent,
        cityIds: config.serviceArea?.cityIds ?? [],
        radiusKm: config.serviceArea?.radiusKm != null ? String(config.serviceArea.radiusKm) : "",
        allowsOutsideArea: Boolean(config.serviceArea?.allowsOutsideArea),
        durationMinutes: config.durationMinutes != null ? String(config.durationMinutes) : "",
        customerPrerequisites: config.customerPrerequisites ?? "",
        acceptsMilestoneWork: config.acceptsMilestoneWork,
        isActive: config.isActive,
        priceOverride: config.priceOverride != null ? String(config.priceOverride) : "",
        isHybrid: config.isHybrid,
      })),
    );
    setConfigRevision((revision) => revision + 1);
  }, []);

  const load = useCallback(() => {
    const sequence = ++configLoadSequence.current;
    setConfigLoading(true);
    setConfigLoadError(false);
    fetchConfigSnapshot()
      .then((data) => {
        if (sequence === configLoadSequence.current) applyConfigSnapshot(data);
      })
      .catch(() => {
        if (sequence === configLoadSequence.current) setConfigLoadError(true);
      })
      .finally(() => {
        if (sequence !== configLoadSequence.current) return;
        setConfigLoading(false);
        setLoading(false);
      });
  }, [applyConfigSnapshot, fetchConfigSnapshot]);

  useEffect(() => {
    let cancelled = false;
    const sequence = ++configLoadSequence.current;
    fetchConfigSnapshot()
      .then((data) => {
        if (!cancelled && sequence === configLoadSequence.current) applyConfigSnapshot(data);
      })
      .catch(() => {
        if (!cancelled && sequence === configLoadSequence.current) setConfigLoadError(true);
      })
      .finally(() => {
        if (cancelled || sequence !== configLoadSequence.current) return;
        setConfigLoading(false);
        setLoading(false);
      });
    return () => {
      cancelled = true;
      // Invalidate any reload started while this initial effect was mounted too.
      configLoadSequence.current += 1;
    };
  }, [applyConfigSnapshot, fetchConfigSnapshot]);

  const primaryServiceId = primaryService?.serviceId ?? "";
  const savedConfig = configs.find((config) => config.serviceId === primaryServiceId);
  const savedForm = useMemo<CapabilityForm>(() => savedConfig ? {
    deliveryModes: savedConfig.deliveryModes,
    requiresVisit: savedConfig.requiresVisit,
    requiresScheduling: savedConfig.requiresScheduling,
    acceptsUrgent: savedConfig.acceptsUrgent,
    cityIds: savedConfig.cityIds,
    radiusKm: savedConfig.radiusKm,
    allowsOutsideArea: savedConfig.allowsOutsideArea,
    durationMinutes: savedConfig.durationMinutes,
    customerPrerequisites: savedConfig.customerPrerequisites,
    acceptsMilestoneWork: savedConfig.acceptsMilestoneWork,
    isActive: savedConfig.isActive,
    priceOverride: savedConfig.priceOverride,
  } : EMPTY, [savedConfig]);
  const form = draftForm?.serviceId === primaryServiceId && draftForm.revision === configRevision
    ? draftForm.value
    : savedForm;
  const setForm = useCallback<Dispatch<SetStateAction<CapabilityForm>>>((nextValue) => {
    if (!primaryServiceId) return;
    setDraftForm((currentDraft) => {
      const currentForm = currentDraft?.serviceId === primaryServiceId && currentDraft.revision === configRevision
        ? currentDraft.value
        : savedForm;
      return {
        serviceId: primaryServiceId,
        revision: configRevision,
        value: typeof nextValue === "function" ? nextValue(currentForm) : nextValue,
      };
    });
  }, [configRevision, primaryServiceId, savedForm]);

  const formDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(savedForm),
    [form, savedForm],
  );
  const needsArea = form.deliveryModes.includes("on_site") || form.deliveryModes.includes("in_person");
  const isOnlineOnly = form.deliveryModes.includes("online") && !needsArea;
  const selectedService = primaryServiceId ? catalog.find((entry) => entry.id === primaryServiceId) ?? null : null;
  const selectedRisk = selectedService;

  const toggleMode = (mode: DeliveryMode) => {
    playClickTick();
    setForm((f) => ({
      ...f,
      deliveryModes: f.deliveryModes.includes(mode)
        ? f.deliveryModes.filter((m) => m !== mode)
        : [...f.deliveryModes, mode],
    }));
  };

  const addCity = () => {
    if (!areaCity) return;
    playClickTick();
    setForm((f) => ({
      ...f,
      cityIds: f.cityIds.includes(areaCity) ? f.cityIds : [...f.cityIds, areaCity],
    }));
    setAreaCity("");
  };

  const handlePrimarySelectionLoaded = useCallback((selection: PrimaryServiceSelection | null) => {
    primaryServiceIdRef.current = selection?.serviceId ?? null;
    setPrimaryService(selection);
  }, []);

  const handlePrimarySelectionSaved = useCallback((selection: PrimaryServiceSelection | null) => {
    const nextId = selection?.serviceId ?? null;
    const changed = primaryServiceIdRef.current !== nextId;
    primaryServiceIdRef.current = nextId;
    setPrimaryService(selection);
    if (changed) load();
  }, [load]);

  const handleSave = async () => {
    if (!primaryService?.serviceId) {
      showToast("error", "ابتدا یک خدمت اصلی انتخاب و ذخیره کنید");
      return;
    }
    if (configLoading || configLoadError) {
      showToast("error", "برای جلوگیری از جایگزینی ناخواسته، ابتدا تنظیمات ذخیره‌شده را دوباره بارگذاری کنید");
      return;
    }
    if (!primaryService.serviceActive) {
      showToast("error", "این خدمت از کاتالوگ فعال خارج شده است؛ ابتدا خدمت اصلی دیگری انتخاب کنید");
      return;
    }
    setSaving(true);
    playClickTick();
    try {
      const res = await fetch("/api/specialists/me/service-booking-configs", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          serviceId: primaryService.serviceId,
          subcategoryIds: primaryService.subcategoryIds,
          deliveryModes: form.deliveryModes,
          requiresVisit: form.requiresVisit,
          requiresScheduling: form.requiresScheduling,
          acceptsUrgent: form.acceptsUrgent,
          serviceArea: {
            cityIds: form.cityIds,
            radiusKm: form.radiusKm ? Number(form.radiusKm) : null,
            allowsOutsideArea: form.allowsOutsideArea,
          },
          durationMinutes: form.durationMinutes ? Number(form.durationMinutes) : null,
          customerPrerequisites: form.customerPrerequisites,
          acceptsMilestoneWork: form.acceptsMilestoneWork,
          isActive: form.isActive,
          // Empty → null → the catalog floor applies. The server re-validates
          // the number and rejects anything out of range (PRICE_OVERRIDE_INVALID)
          // instead of clamping, so a specialist is never charged a price they
          // did not enter.
          priceOverride: form.priceOverride.trim() === "" ? null : Number(form.priceOverride),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        playSuccessChime();
        showToast("success", data.message || "ذخیره شد");
        load();
        // Refresh the server-derived surfaces so locks/nav reflect this save
        // immediately instead of after the cache window. During the
        // onboarding journey (?onboarding=1), continue to the FIRST
        // incomplete step computed from fresh DB facts — never from local
        // state — and stay put entirely if the facts cannot be read
        // (fail-closed: a temporary read error must not redirect, loop, or
        // unlock anything).
        void queryClient.invalidateQueries({ queryKey: queryKeys.specialistCapabilities.all });
        void queryClient.invalidateQueries({ queryKey: queryKeys.specialistOnboarding.all });
        void queryClient.invalidateQueries({ queryKey: queryKeys.specialistQualifications.all });
        const onboardingJourney =
          new URLSearchParams(window.location.search).get("onboarding") === "1";
        if (onboardingJourney) {
          try {
            const factsResponse = await fetch("/api/specialists/me/onboarding", {
              cache: "no-store",
              headers: authHeaders(),
            });
            const factsBody = await factsResponse.json().catch(() => null);
            const facts = factsBody?.success ? factsBody.data?.facts : null;
            const nextPath = facts ? firstIncompleteSpecialistOnboardingPath(facts) : null;
            // Funnel: registration ← service + delivery-method choice ←
            // «احراز هویت و صلاحیت خدمت» page. Once the service setup is
            // saved, the specialist lands on the identity page next.
            if (nextPath === null && facts) {
              router.replace("/specialist/trust");
            }
            // nextPath === "/specialist/services": the incomplete step is
            // still this page (config not valid yet) — staying is correct.
          } catch {
            // Facts unreadable: remain on this page with the saved state.
          }
        }
      } else {
        showToast("error", data.message || "خطا در ذخیره");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSaving(false);
    }
  };


  if (loading) {
    return (
      <div className="min-h-screen bg-[#050507] text-white flex items-center justify-center text-xs text-zinc-400">
        در حال بارگذاری نحوه ارائه خدمات...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050507] text-white flex flex-col font-sans">
      <ToastContainer />
      <header className="bg-[#050507]/80 backdrop-blur-xl border-b border-zinc-800/80 sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <KarixoBrandLink size={28} />
            <Link
              href="/specialist/dashboard"
              className="flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
            >
              <ArrowRight size={16} />
              <span>بازگشت به میز کار</span>
            </Link>
          </div>
          <h1 className="font-bold text-sm text-white">تنظیم خدمت اصلی</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full min-w-0">
        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6">
          <p className="text-xs text-zinc-300 leading-relaxed">
            یک خدمت اصلی را از طبقه‌بندی فعال کاریکسو انتخاب کنید و فقط نحوهٔ ارائهٔ همان خدمت را تنظیم کنید. پس از ذخیره، مستقیم به صفحهٔ «احراز هویت و صلاحیت خدمت» می‌روید؛ سطح احراز صلاحیت و مجوز احتمالی لازم برای آن خدمت در{" "}
            <Link href="/specialist/trust#identity" className="font-bold text-blue-400 hover:underline">
              همان صفحه
            </Link>{" "}
            دنبال کنید. شیوه پرداخت توسط کاریکسو تعیین می‌شود.
          </p>
          {platformNote && (
            <p className="mt-3 text-[11px] text-zinc-500 flex items-start gap-2">
              <Info size={14} className="text-blue-400 shrink-0 mt-0.5" />
              {platformNote}
            </p>
          )}
        </div>

        <section className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-4" aria-labelledby="specialty-claims-title">
          <div>
            <h2 id="specialty-claims-title" className="font-bold text-sm text-white">انتخاب یک خدمت اصلی</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
              انتخاب دقیقاً یک خدمت از کاتالوگ فعال الزامی است. می‌توانید صفر، یک یا چند زیرشاخهٔ مرتبط را به‌صورت اختیاری انتخاب کنید؛ خالی بودن زیرشاخه‌ها مانع ذخیره یا ادامهٔ ثبت‌نام نمی‌شود.
            </p>
          </div>
          <SpecialtySelector
            onSelectionLoaded={handlePrimarySelectionLoaded}
            onSaved={handlePrimarySelectionSaved}
          />
        </section>

        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6 space-y-5">
          <h2 className="font-bold text-sm text-white">تنظیم نحوهٔ ارائهٔ خدمت اصلی</h2>
          {primaryService ? (
            <p className="text-[11px] text-zinc-400">
              روش ارائه، قیمت و محدودهٔ زیر فقط برای «{primaryService.serviceName}» ذخیره می‌شود. برای خدمت اصلی دیگری باید انتخاب خود را در بخش بالا تغییر دهید.
            </p>
          ) : (
            <p className="text-[11px] text-amber-200">
              ابتدا یک خدمت اصلی را در بخش بالا انتخاب کنید. تنظیم این بخش فقط پس از انتخاب خدمت اصلی ذخیره می‌شود.
            </p>
          )}
          {configLoading && (
            <p className="text-[11px] text-zinc-400" role="status">در حال بارگذاری تنظیمات ذخیره‌شدهٔ خدمت...</p>
          )}
          {configLoadError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3" role="alert">
              <p className="text-[11px] text-amber-100">تنظیمات ذخیره‌شده دریافت نشد؛ تا بارگذاری موفق، ذخیرهٔ تغییرات غیرفعال است.</p>
              <Button type="button" size="sm" variant="outline" onClick={() => load()} disabled={configLoading}>
                تلاش دوباره
              </Button>
            </div>
          )}
          {primaryService && !primaryService.serviceActive && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-[11px] text-amber-100" role="alert">
              خدمت اصلی فعلی از کاتالوگ فعال خارج شده است؛ تنظیمات آن دیگر قابل ویرایش نیست. برای ادامه، یک خدمت فعال دیگر انتخاب کنید.
            </p>
          )}

          {/* Qualification requirement preview for the chosen service, so the
              specialist knows up front what احراز صلاحیت this service needs. */}
          {selectedRisk && (
            <div
              className={`rounded-2xl border p-4 ${
                selectedRisk.requiresLicense
                  ? "border-red-500/30 bg-red-500/5"
                  : selectedRisk.risk === "HIGH"
                    ? "border-amber-500/30 bg-amber-500/5"
                    : "border-blue-500/20 bg-blue-500/5"
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <ShieldCheck size={14} className="text-blue-400" />
                <span className="text-xs font-bold text-white">
                  سطح احراز صلاحیت این خدمت: {selectedRisk.riskLabelFa ?? selectedRisk.risk}
                </span>
              </div>
              {selectedRisk.requiresLicense ? (
                <p className="text-[11px] text-red-300 leading-relaxed">
                  این خدمت نیازمند پروانه/مجوز قانونی معتبر است و پس از تایید مدارک توسط تیم کاریکسو قابل ارائه می‌شود.
                </p>
              ) : selectedRisk.risk === "LOW" ? (
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  این خدمت کم‌ریسک است؛ با تایید هویت به‌صورت خودکار تایید می‌شود.
                </p>
              ) : (
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  برای این خدمت پس از تایید هویت، بررسی مدارک/سابقه لازم است.
                </p>
              )}
              {selectedRisk.evidenceHints.length > 0 && (
                <p className="mt-1.5 text-[11px] text-zinc-500">
                  مدارک/شواهد پیشنهادی: {selectedRisk.evidenceHints.join("، ")}
                </p>
              )}
              <Link
                href="/specialist/trust"
                className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-blue-400 hover:underline"
              >
                ادامه جهت احراز هویت و صلاحیت خدمت
                <ArrowRight size={12} />
              </Link>
            </div>
          )}

          <fieldset
            disabled={saving || configLoading || configLoadError || !primaryServiceId || !primaryService?.serviceActive}
            aria-label="تنظیمات نحوهٔ ارائهٔ خدمت اصلی"
            className="space-y-5 disabled:opacity-60"
          >
          <div>
            <p className="text-xs font-medium text-zinc-300 mb-2">روش ارائه</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: "online" as const, icon: <Globe size={16} />, hint: "مشاوره، فایل، پروژه از راه دور" },
                  { id: "in_person" as const, icon: <Home size={16} />, hint: "مشتری به محل شما می‌آید" },
                  { id: "on_site" as const, icon: <MapPin size={16} />, hint: "شما به محل مشتری می‌روید" },
                ] as const
              ).map((m) => {
                const on = form.deliveryModes.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMode(m.id)}
                    aria-pressed={on}
                    aria-label={DELIVERY_MODE_LABELS[m.id]}
                    className={`rounded-2xl border p-3 text-right transition-colors ${
                      on ? "bg-blue-500/10 border-blue-500/40" : "bg-zinc-950 border-zinc-800"
                    }`}
                  >
                    <div className={`mb-1 ${on ? "text-blue-400" : "text-zinc-500"}`}>{m.icon}</div>
                    <div className="text-xs font-bold text-white">{DELIVERY_MODE_LABELS[m.id]}</div>
                    <div className="text-[10px] text-zinc-400 mt-0.5">{m.hint}</div>
                  </button>
                );
              })}
            </div>
            {form.deliveryModes.includes("online") && needsArea && (
              <p className="text-[11px] text-cyan-400 mt-2">حالت ترکیبی: آنلاین و حضوری با هم فعال است.</p>
            )}
          </div>

          {form.deliveryModes.length > 0 && (
            <div className="space-y-3">
              {!isOnlineOnly && (
                <Toggle
                  checked={form.requiresVisit}
                  onChange={(v) => setForm((f) => ({ ...f, requiresVisit: v }))}
                  label="نیاز به بازدید اولیه"
                  hint="قبل از شروع کار یک نوبت بازدید هماهنگ می‌شود."
                />
              )}
              <Toggle
                checked={form.requiresScheduling}
                onChange={(v) => setForm((f) => ({ ...f, requiresScheduling: v }))}
                label="نیاز به زمان‌بندی"
                hint="روز و ساعت کار از قبل مشخص می‌شود. تقویم کاری در بخش رزرو تنظیم می‌شود."
              />
              <Toggle
                checked={form.acceptsUrgent}
                onChange={(v) => setForm((f) => ({ ...f, acceptsUrgent: v }))}
                label="پذیرش درخواست فوری"
              />
              <Toggle
                checked={form.isActive}
                onChange={(v) => setForm((f) => ({ ...f, isActive: v }))}
                label="این خدمت فعال باشد"
              />
            </div>
          )}

          {needsArea && (
            <div className="space-y-3 border-t border-zinc-800 pt-4">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <MapPin size={14} className="text-blue-400" />
                محدوده خدمت
              </h3>
              <p className="text-[11px] text-zinc-500">آدرس دقیق منزل نمایش داده نمی‌شود؛ فقط شهر یا شعاع خدمت.</p>
              <LocationPicker
                provinceSlug={areaProvince}
                citySlug={areaCity}
                onChange={({ provinceSlug, citySlug }) => {
                  setAreaProvince(provinceSlug);
                  setAreaCity(citySlug);
                }}
              />
              <Button type="button" size="sm" variant="outline" className="border-zinc-800 text-xs" onClick={addCity} disabled={!areaCity}>
                <Plus size={14} className="ml-1" />
                افزودن شهر به محدوده
              </Button>
              {form.cityIds.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {form.cityIds.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, cityIds: f.cityIds.filter((c) => c !== id) }))}
                      className="px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-xs text-blue-300"
                    >
                      {CITY_BY_SLUG.get(id)?.name ?? id} ×
                    </button>
                  ))}
                </div>
              )}
              <label className="block text-xs text-zinc-300" htmlFor="cap-radius">
                شعاع خدمت (کیلومتر)
              </label>
              <input
                id="cap-radius"
                type="number"
                min={0}
                max={500}
                value={form.radiusKm}
                onChange={(e) => setForm((f) => ({ ...f, radiusKm: e.target.value }))}
                aria-label="شعاع خدمت به کیلومتر"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-blue-500"
              />
              <Toggle
                checked={form.allowsOutsideArea}
                onChange={(v) => setForm((f) => ({ ...f, allowsOutsideArea: v }))}
                label="امکان ارائه خارج از این محدوده با هماهنگی"
              />
            </div>
          )}

          {form.requiresScheduling && (
            <p className="text-[11px] text-zinc-400 flex items-center gap-2">
              <Clock size={14} className="text-cyan-400" />
              ساعات و ظرفیت روزانه را در{" "}
              <Link href="/specialist/booking" className="text-blue-400 hover:underline">
                تقویم کاری
              </Link>{" "}
              تنظیم کنید.
            </p>
          )}

          {form.deliveryModes.length > 0 && (
            <>
              <label className="block text-xs text-zinc-300" htmlFor="cap-duration">
                مدت تقریبی (دقیقه) — اختیاری
              </label>
              <input
                id="cap-duration"
                type="number"
                min={0}
                value={form.durationMinutes}
                onChange={(e) => setForm((f) => ({ ...f, durationMinutes: e.target.value }))}
                aria-label="مدت تقریبی خدمت به دقیقه"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-blue-500"
              />
              {/* ── Per-service price (writes `service_booking_configs.price_override`)
                  This is the price the booking engine actually charges: it reads
                  `serviceConfig?.priceOverride ?? service.minPrice`. Left empty,
                  the catalog floor applies — the pre-existing behaviour. The
                  bounds come from the column's decimal(15,2) precision and are
                  re-checked server-side; a rejected price surfaces the API's own
                  Persian message rather than being clamped silently. */}
              <label className="block text-xs text-zinc-300" htmlFor="cap-price">
                قیمت این خدمت (تومان) — اختیاری
              </label>
              <input
                id="cap-price"
                type="number"
                min={PRICE_OVERRIDE_BOUNDS.min}
                max={PRICE_OVERRIDE_BOUNDS.max}
                step={1}
                inputMode="numeric"
                value={form.priceOverride}
                onChange={(e) => setForm((f) => ({ ...f, priceOverride: e.target.value }))}
                aria-label="قیمت اختصاصی این خدمت به تومان"
                placeholder="خالی = قیمت پایه کاتالوگ"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-blue-500"
              />
              <p className="text-[11px] text-zinc-500">
                اگر خالی بگذارید، قیمت پایه کاتالوگ برای این خدمت اعمال می‌شود. این قیمت فقط
                روی پیشنهاد خود شما اثر دارد.
              </p>
              <label className="block text-xs text-zinc-300" htmlFor="cap-prereq">
                اطلاعاتی که مشتری باید از قبل بدهد — اختیاری
              </label>
              <textarea
                id="cap-prereq"
                rows={2}
                value={form.customerPrerequisites}
                onChange={(e) => setForm((f) => ({ ...f, customerPrerequisites: e.target.value }))}
                aria-label="پیش‌نیاز اطلاعات مشتری"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white outline-none focus:border-blue-500 resize-none"
              />
              <Toggle
                checked={form.acceptsMilestoneWork}
                onChange={(v) => setForm((f) => ({ ...f, acceptsMilestoneWork: v }))}
                label="آماده انجام کار مرحله‌ای هستم"
                hint="این فقط اعلام آمادگی است. نحوه پرداخت را سیاست کاریکسو مشخص می‌کند."
              />
            </>
          )}

          <Button
            onClick={handleSave}
            loading={saving}
            disabled={!primaryServiceId}
            className="w-full cta-shine bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-2xl py-3.5 text-xs"
          >
            <Save size={14} className="ml-1" />
            ذخیره نحوه ارائهٔ خدمت اصلی
          </Button>
          </fieldset>

          {savedConfig && savedConfig.isActive && savedConfig.deliveryModes.length > 0 && (
            <div className="mt-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
              <p className="text-xs font-bold text-emerald-300 flex items-center gap-2">
                <ShieldCheck size={16} />
                نحوهٔ ارائهٔ خدمت ذخیره شد
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                ثبت‌نام شما کامل شد. مرحلهٔ بعد، احراز هویت و صلاحیت خدمت است: هویت، مدارک و مجوز قانونی لازم برای خدمتتان را در صفحهٔ «احراز هویت و صلاحیت خدمت» تکمیل کنید تا صلاحیت خدمتتان ثبت شود.
              </p>
              {formDirty ? (
                <p className="mt-3 text-[11px] font-bold text-amber-300">
                  ابتدا تغییرات را ذخیره کنید، سپس برای احراز هویت و صلاحیت خدمت ادامه دهید.
                </p>
              ) : (
                <Link
                  href="/specialist/trust"
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-4 py-3.5 text-xs font-bold text-white transition-colors hover:bg-blue-500"
                >
                  ادامه جهت احراز هویت و صلاحیت خدمت
                  <ArrowRight size={14} className="rotate-180" />
                </Link>
              )}
            </div>
          )}
        </div>

        <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-6">
          <h2 className="font-bold text-sm text-white mb-4">وضعیت تنظیمات خدمت اصلی</h2>
          {configLoading ? (
            <p className="text-xs text-zinc-500">در حال دریافت وضعیت تنظیمات...</p>
          ) : configLoadError ? (
            <p className="text-xs text-amber-200">وضعیت تنظیمات تا بارگذاری موفق از سرور قابل تأیید نیست.</p>
          ) : !primaryServiceId ? (
            <p className="text-xs text-zinc-500">پس از انتخاب خدمت اصلی، تنظیمات نحوهٔ ارائه در اینجا نمایش داده می‌شود.</p>
          ) : configs.length === 0 ? (
            <p className="text-xs text-zinc-500">برای «{primaryService?.serviceName}» هنوز نحوهٔ ارائه‌ای ذخیره نشده است.</p>
          ) : (
            configs.map((config) => (
              <div key={config.id} className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4">
                <div className="font-bold text-sm text-white">{config.serviceName}</div>
                {config.categoryName && <div className="mt-0.5 text-[11px] text-zinc-500">{config.categoryName}</div>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {config.deliveryModes.map((mode) => (
                    <Badge key={mode} variant="info" size="sm">{DELIVERY_MODE_LABELS[mode]}</Badge>
                  ))}
                  {!config.isActive && <Badge variant="default" size="sm">غیرفعال</Badge>}
                  {config.acceptsUrgent && (
                    <Badge variant="warning" size="sm"><Zap size={10} className="ml-0.5" /> فوری</Badge>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}
