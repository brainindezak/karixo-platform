"use client";

// A specialist selects exactly one required primary service. Optional
// subcategory tags are stored on that single claim; they never create extra
// service claims or delivery configurations.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  Search,
  ShieldCheck,
  Plus,
  Loader2,
} from "lucide-react";
import { showToast } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { matchesQuery } from "@/core/utils/persianSearch";

interface CatalogSpecialty {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  risk: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | null;
  requiresLicense: boolean;
  keywords?: string[];
}
interface CatalogGroup {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  keywords?: string[];
  specialties: CatalogSpecialty[];
}
interface CatalogSubcategory {
  id: string;
  slug: string;
  name: string;
  isActive: boolean;
  keywords?: string[];
  groups: CatalogGroup[];
  /** Direct and grouped services in a flat compatibility list. */
  specialties: CatalogSpecialty[];
}
interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
  icon: string | null;
  isActive: boolean;
  keywords?: string[];
  subcategories: CatalogSubcategory[];
}
interface CatalogSpecialtyWithPath extends CatalogSpecialty {
  categoryId: string;
  categoryName: string;
  categoryKeywords: string[];
  subcategoryId: string;
  subcategoryName: string;
  subcategoryKeywords: string[];
  groupId: string | null;
  groupName: string | null;
  groupKeywords: string[];
}

export interface PrimaryServiceSelection {
  serviceId: string;
  serviceSlug: string;
  serviceName: string;
  categoryId: string | null;
  categoryName: string | null;
  subcategoryId: string | null;
  subcategoryName: string | null;
  groupId: string | null;
  groupName: string | null;
  subcategoryIds: string[];
  claimActive: boolean;
  serviceActive: boolean;
  risk: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | null;
  riskLabelFa: string | null;
  requiresLicense: boolean;
  qualificationStatus: string;
  qualificationExpiresAt: string | null;
}

interface SpecialtySelectorProps {
  onSelectionLoaded?: (selection: PrimaryServiceSelection | null) => void;
  onSaved?: (selection: PrimaryServiceSelection | null) => void;
}

const RISK_STYLE: Record<string, string> = {
  LOW: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10",
  MEDIUM: "text-amber-400 border-amber-500/30 bg-amber-500/10",
  HIGH: "text-orange-400 border-orange-500/30 bg-orange-500/10",
  CRITICAL: "text-red-400 border-red-500/30 bg-red-500/10",
};
const RISK_LABEL: Record<string, string> = {
  LOW: "کم‌ریسک",
  MEDIUM: "ریسک متوسط",
  HIGH: "پرریسک",
  CRITICAL: "مجوزی",
};

type SelectionPayload = {
  serviceId: string;
  subcategoryIds: string[];
};

export function SpecialtySelector({ onSelectionLoaded, onSaved }: SpecialtySelectorProps) {
  const [catalog, setCatalog] = useState<CatalogCategory[] | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [selected, setSelected] = useState<PrimaryServiceSelection | null>(null);
  const [loadingSelection, setLoadingSelection] = useState(true);
  const [selectionError, setSelectionError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState("");
  const [activeSubcategory, setActiveSubcategory] = useState("");
  const [activeGroup, setActiveGroup] = useState("");
  const [search, setSearch] = useState("");
  const selectionCallbacks = useRef({ onSelectionLoaded, onSaved });

  useEffect(() => {
    selectionCallbacks.current = { onSelectionLoaded, onSaved };
  }, [onSelectionLoaded, onSaved]);

  const fetchSelection = useCallback(async () => {
    const response = await fetch("/api/specialists/me/specialties", { headers: authHeaders() });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) throw new Error("selection_unavailable");
    return (data.data?.primaryService ?? data.data?.selected?.[0] ?? null) as PrimaryServiceSelection | null;
  }, []);

  const loadSelection = useCallback(async (saved = false) => {
    setLoadingSelection(true);
    setSelectionError(false);
    try {
      const next = await fetchSelection();
      setSelected(next);
      if (saved) selectionCallbacks.current.onSaved?.(next);
      else selectionCallbacks.current.onSelectionLoaded?.(next);
    } catch {
      setSelected(null);
      if (saved) selectionCallbacks.current.onSaved?.(null);
      else selectionCallbacks.current.onSelectionLoaded?.(null);
      setSelectionError(true);
    } finally {
      setLoadingSelection(false);
    }
  }, [fetchSelection]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/catalog/active")
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d?.success) setCatalog(d.data.categories ?? []);
        else setCatalogError(true);
      })
      .catch(() => !cancelled && setCatalogError(true));
    fetchSelection()
      .then((next) => {
        if (cancelled) return;
        setSelected(next);
        selectionCallbacks.current.onSelectionLoaded?.(next);
      })
      .catch(() => {
        if (cancelled) return;
        setSelected(null);
        selectionCallbacks.current.onSelectionLoaded?.(null);
        setSelectionError(true);
      })
      .finally(() => {
        if (!cancelled) setLoadingSelection(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchSelection]);

  const selectedActiveIds = useMemo(
    () => new Set(selected?.claimActive ? [selected.serviceId] : []),
    [selected],
  );
  const category = catalog?.find((item) => item.id === activeCategory) ?? null;
  const subcategory = category?.subcategories.find((item) => item.id === activeSubcategory) ?? null;
  const group = subcategory?.groups.find((item) => item.id === activeGroup) ?? null;
  const selectableGroups = subcategory?.groups.filter((item) =>
    item.isActive && item.specialties.some((service) => service.isActive),
  ) ?? [];
  const primaryCategory = selected?.categoryId
    ? catalog?.find((item) => item.id === selected.categoryId) ?? null
    : null;

  const allSpecialties = useMemo(() => (catalog ?? []).flatMap((root) =>
    root.subcategories.flatMap((sub) => {
      const paths = [
        ...sub.groups.flatMap((catalogGroup) => catalogGroup.specialties.map((service) => ({
          service,
          groupId: catalogGroup.id,
          groupName: catalogGroup.name,
        }))),
        ...sub.specialties
          .filter((service) => !sub.groups.some((catalogGroup) => catalogGroup.specialties.some((grouped) => grouped.id === service.id)))
          .map((service) => ({ service, groupId: null, groupName: null })),
      ];
      return paths.map(({ service, groupId, groupName }) => ({
        ...service,
        categoryId: root.id,
        categoryName: root.name,
        categoryKeywords: root.keywords ?? [],
        subcategoryId: sub.id,
        subcategoryName: sub.name,
        subcategoryKeywords: sub.keywords ?? [],
        groupId,
        groupName,
        groupKeywords: sub.groups.find((item) => item.id === groupId)?.keywords ?? [],
      }));
    }),
  ), [catalog]);
  const globalSearchResults = useMemo(() => {
    const query = search.trim();
    if (!query) return [];
    // Keep every match reachable. Capping here made services after the first
    // 60 disappear even when the active catalog contained 901 valid choices.
    return allSpecialties.filter((service) => [
      service.name,
      service.categoryName,
      service.subcategoryName,
      service.groupName ?? "",
      ...(service.keywords ?? []),
      ...(service.categoryKeywords ?? []),
      ...(service.subcategoryKeywords ?? []),
      ...(service.groupKeywords ?? []),
    ].some((term) => matchesQuery(term, query)));
  }, [allSpecialties, search]);
  const filteredSpecialties = useMemo(() => {
    if (!activeCategory || !activeSubcategory) return [];
    const query = search.trim();
    return allSpecialties.filter((service) =>
      service.categoryId === activeCategory &&
      service.subcategoryId === activeSubcategory &&
      (activeGroup ? service.groupId === activeGroup : service.groupId === null) &&
      (!query || [service.name, ...(service.keywords ?? [])].some((term) => matchesQuery(term, query))),
    );
  }, [activeCategory, activeGroup, activeSubcategory, allSpecialties, search]);

  const persist = async ({ serviceId, subcategoryIds }: SelectionPayload): Promise<boolean> => {
    if (loadingSelection || selectionError || saving) return false;
    setSaving(true);
    try {
      const response = await fetch("/api/specialists/me/specialties", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ serviceId, subcategoryIds }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        showToast("error", data?.message || "ذخیرهٔ انتخاب خدمت ناموفق بود");
        await loadSelection();
        fetch("/api/catalog/active")
          .then((r) => r.json())
          .then((result) => result?.success && setCatalog(result.data.categories ?? []))
          .catch(() => undefined);
        return false;
      }
      showToast("success", data?.message || "خدمت اصلی ذخیره شد");
      await loadSelection(true);
      return true;
    } catch {
      showToast("error", "خطا در ارتباط با سرور؛ وضعیت خدمت دوباره بررسی می‌شود");
      // The request may have committed even if the response was lost. Refresh
      // the canonical DB state so the picker never presents a stale selection.
      await loadSelection();
      return false;
    } finally {
      setSaving(false);
    }
  };

  const choosePrimaryService = (service: CatalogSpecialtyWithPath) => {
    const relatedSubcategoryIds = selected?.categoryId === service.categoryId
      ? (selected.subcategoryIds ?? []).filter((id) =>
          primaryCategory?.subcategories.some((item) => item.id === id && item.isActive),
        )
      : [];
    void persist({ serviceId: service.id, subcategoryIds: relatedSubcategoryIds })
      .then((saved) => saved && setPickerOpen(false));
  };

  const toggleRelatedSubcategory = (subcategoryId: string) => {
    if (!selected) return;
    const currentIds = new Set(selected.subcategoryIds ?? []);
    if (currentIds.has(subcategoryId)) currentIds.delete(subcategoryId);
    else currentIds.add(subcategoryId);
    void persist({ serviceId: selected.serviceId, subcategoryIds: [...currentIds] });
  };

  const activeSubcategoryNames = new Map(
    (primaryCategory?.subcategories ?? []).map((item) => [item.id, item.name]),
  );
  const selectedRelatedSubcategories = (selected?.subcategoryIds ?? [])
    .map((id) => activeSubcategoryNames.get(id))
    .filter((name): name is string => Boolean(name));

  const primaryServicePath = selected
    ? [selected.categoryName, selected.subcategoryName, selected.groupName].filter(Boolean).join(" · ")
    : "";

  const renderServiceChoice = (service: CatalogSpecialtyWithPath) => {
    const checked = selectedActiveIds.has(service.id);
    return (
      <button
        key={service.id}
        type="button"
        onClick={() => choosePrimaryService(service)}
        disabled={saving}
        aria-pressed={checked}
        title={service.risk ? RISK_LABEL[service.risk] : undefined}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors ${checked
          ? "border-blue-500 bg-blue-600/25 text-blue-200"
          : "border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700 hover:text-white"}`}
      >
        {checked && <Check size={12} />}
        {service.name}
        {service.requiresLicense && <ShieldCheck size={11} className="text-amber-400" aria-label="نیازمند مجوز" />}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {loadingSelection ? (
        <p className="flex items-center gap-2 text-[11px] text-zinc-500">
          <Loader2 size={12} className="animate-spin" /> در حال بارگذاری خدمت اصلی ذخیره‌شده...
        </p>
      ) : selectionError ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 px-4 py-5 text-center" role="alert">
          <p className="text-xs text-amber-200">دریافت انتخاب ذخیره‌شده ممکن نشد؛ برای جلوگیری از تغییر ناخواسته، ویرایش موقتاً غیرفعال است.</p>
          <button type="button" onClick={() => void loadSelection()} className="mt-3 rounded-lg border border-amber-500/40 px-3 py-2 text-xs text-amber-100 hover:bg-amber-500/10">
            تلاش دوباره
          </button>
        </div>
      ) : selected ? (
        <div className="rounded-2xl border border-blue-500/25 bg-blue-500/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-blue-300">خدمت اصلی الزامی</p>
              <p className="mt-1 text-sm font-bold text-white">{selected.serviceName}</p>
              {primaryServicePath && <p className="mt-1 text-[10px] text-zinc-400">{primaryServicePath}</p>}
            </div>
            <div className="flex items-center gap-2">
              {selected.risk && (
                <span className={`rounded-full border px-2 py-1 text-[9px] ${RISK_STYLE[selected.risk] ?? ""}`}>
                  {selected.riskLabelFa ?? RISK_LABEL[selected.risk] ?? selected.risk}
                </span>
              )}
              {selected.requiresLicense && <ShieldCheck size={14} className="text-amber-400" aria-label="نیازمند مجوز" />}
            </div>
          </div>
          {selectedRelatedSubcategories.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-zinc-500">زیرشاخه‌های مرتبط:</span>
              {selectedRelatedSubcategories.map((name) => (
                <span key={name} className="rounded-full border border-blue-500/20 px-2 py-1 text-[9px] text-blue-200">{name}</span>
              ))}
            </div>
          )}
          <p className="mt-3 text-[10px] leading-relaxed text-zinc-500">
            سطح احراز صلاحیت خدمت جداگانه بررسی می‌شود؛ انتخاب خدمت به‌معنای تأیید هویت یا صلاحیت حرفه‌ای نیست.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-amber-500/40 bg-amber-500/5 px-4 py-5 text-center">
          <p className="text-xs font-bold text-amber-100">انتخاب یک خدمت اصلی الزامی است</p>
          <p className="mt-1 text-[11px] text-zinc-400">برای ادامهٔ ثبت‌نام، دقیقاً یک خدمت از کاتالوگ فعال انتخاب کنید.</p>
        </div>
      )}

      {selected && primaryCategory && (
        <fieldset disabled={saving || loadingSelection || selectionError} className="space-y-2 disabled:opacity-60">
          <legend className="text-xs font-medium text-zinc-200">زیرشاخه‌های مرتبط با خدمت اصلی (اختیاری، چندانتخابی)</legend>
          <p className="text-[10px] leading-relaxed text-zinc-500">
            می‌توانید هیچ زیرشاخه‌ای یا چند مورد را انتخاب کنید؛ خالی گذاشتن این بخش مانع ذخیره یا ادامهٔ ثبت‌نام نیست.
          </p>
          {primaryCategory.subcategories.length === 0 ? (
            <p className="text-[10px] text-zinc-600">زیرشاخهٔ فعالی برای این دسته در کاتالوگ وجود ندارد.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {primaryCategory.subcategories.filter((item) => item.isActive).map((item) => {
                const checked = selected.subcategoryIds?.includes(item.id) ?? false;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleRelatedSubcategory(item.id)}
                    disabled={saving || loadingSelection || selectionError}
                    aria-pressed={checked}
                    className={`rounded-full border px-3 py-1.5 text-[10px] transition-colors ${checked
                      ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-200"
                      : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500"}`}
                  >
                    {checked && <Check size={11} className="me-1 inline" />}
                    {item.name}
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>
      )}

      <button
        type="button"
        onClick={() => setPickerOpen((current) => !current)}
        disabled={saving || loadingSelection || selectionError}
        className="inline-flex items-center gap-2 rounded-xl border border-blue-600/40 bg-blue-600/10 px-4 py-2 text-[11px] font-bold text-blue-300 transition-colors hover:bg-blue-600/20 disabled:cursor-not-allowed disabled:opacity-50"
        aria-expanded={pickerOpen}
      >
        {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
        {pickerOpen ? "بستن فهرست" : selected ? "تغییر خدمت اصلی" : "انتخاب خدمت اصلی"}
      </button>

      {pickerOpen && (
        <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3 sm:p-4">
          {catalogError ? (
            <p className="text-[11px] text-red-400">بارگذاری فهرست خدمات ناموفق بود — صفحه را تازه کنید.</p>
          ) : !catalog ? (
            <p className="flex items-center gap-2 text-[11px] text-zinc-500"><Loader2 size={12} className="animate-spin" /> در حال بارگذاری فهرست رسمی...</p>
          ) : (
            <>
              <div className="relative">
                <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="جستجو در خدمات فعال کاتالوگ..."
                  aria-label="جستجوی خدمات رسمی"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 ps-9 pe-3 text-[11px] text-white outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                <button type="button" onClick={() => { setActiveCategory(""); setActiveSubcategory(""); setActiveGroup(""); setSearch(""); }} className="hover:text-white">
                  دسته‌بندی‌ها
                </button>
                {category && (
                  <>
                    <ChevronLeft size={12} />
                    <button type="button" onClick={() => { setActiveSubcategory(""); setActiveGroup(""); setSearch(""); }} className="hover:text-white">
                      {category.icon} {category.name}
                    </button>
                  </>
                )}
                {subcategory && (
                  <>
                    <ChevronLeft size={12} />
                    <button type="button" onClick={() => { setActiveGroup(""); setSearch(""); }} className={group ? "hover:text-white" : "text-white"}>
                      {subcategory.name}
                    </button>
                  </>
                )}
                {group && (
                  <>
                    <ChevronLeft size={12} />
                    <span className="text-white">{group.name}</span>
                  </>
                )}
              </div>

              {search.trim() ? (
                <div className="space-y-2">
                  <p className="text-[10px] text-zinc-500" aria-live="polite">
                    {globalSearchResults.length.toLocaleString("fa-IR")} خدمت در کاتالوگ فعال یافت شد
                  </p>
                  <div className="flex max-h-72 flex-wrap gap-2 overflow-y-auto pe-1">
                    {globalSearchResults.length === 0 ? (
                      <p className="text-[11px] text-zinc-500">خدمت فعالی با این عبارت در کاتالوگ رسمی یافت نشد.</p>
                    ) : globalSearchResults.map((service) => {
                      const checked = selectedActiveIds.has(service.id);
                      return (
                        <button
                          key={service.id}
                          type="button"
                          onClick={() => choosePrimaryService(service)}
                          disabled={saving}
                          aria-pressed={checked}
                          className={`flex flex-col items-start rounded-xl border px-3 py-2 text-right transition-colors ${checked
                            ? "border-blue-500 bg-blue-600/20 text-blue-100"
                            : "border-zinc-800 bg-zinc-900/60 text-zinc-200 hover:border-blue-500/50"}`}
                        >
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium">
                            {checked && <Check size={12} />}{service.name}
                            {service.requiresLicense && <ShieldCheck size={11} className="text-amber-400" aria-label="نیازمند مجوز" />}
                          </span>
                          <span className="text-[9px] text-zinc-500">{[service.categoryName, service.subcategoryName, service.groupName].filter(Boolean).join(" · ")}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[9px] text-zinc-600">انتخاب هر مورد، خدمت اصلی قبلی را جایگزین می‌کند؛ در هر زمان فقط یک خدمت اصلی نگه داشته می‌شود.</p>
                </div>
              ) : (
                <>
                  {!category && (
                    <div className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto pe-1 sm:grid-cols-3">
                      {(catalog ?? []).map((item) => {
                        const count = item.subcategories.reduce((sum, sub) => sum + sub.specialties.length, 0);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => { setActiveCategory(item.id); setActiveSubcategory(""); setActiveGroup(""); setSearch(""); }}
                            className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-right transition-colors hover:border-blue-500/50 hover:bg-zinc-900"
                          >
                            <span className="shrink-0 text-lg">{item.icon ?? "🗂️"}</span>
                            <span className="min-w-0">
                              <span className="block truncate text-[11px] font-bold text-white">{item.name}</span>
                              <span className="block text-[9px] text-zinc-500">{count} خدمت</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {category && !subcategory && (
                    <div className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto pe-1 sm:grid-cols-2">
                      {category.subcategories.length === 0 && <p className="col-span-full text-[11px] text-zinc-500">زیرشاخهٔ فعالی برای این دسته وجود ندارد.</p>}
                      {category.subcategories.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => { setActiveSubcategory(item.id); setActiveGroup(""); setSearch(""); }}
                          className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-right transition-colors hover:border-blue-500/50 hover:bg-zinc-900"
                        >
                          <span className="truncate text-[11px] font-bold text-white">{item.name}</span>
                          <span className="shrink-0 text-[9px] text-zinc-500">{item.specialties.length} خدمت</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {category && subcategory && !group && (
                    <div className="space-y-4">
                      {selectableGroups.length > 0 && (
                        <section className="space-y-2" aria-label="گروه‌های تخصصی">
                          <p className="text-[10px] font-medium text-zinc-400">گروه تخصصی</p>
                          <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pe-1 sm:grid-cols-2">
                            {selectableGroups.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => { setActiveGroup(item.id); setSearch(""); }}
                                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-right transition-colors hover:border-blue-500/50 hover:bg-zinc-900"
                              >
                                <span className="truncate text-[11px] font-bold text-white">{item.name}</span>
                                <span className="shrink-0 text-[9px] text-zinc-500">{item.specialties.length} خدمت</span>
                              </button>
                            ))}
                          </div>
                        </section>
                      )}
                      {(filteredSpecialties.length > 0 || selectableGroups.length === 0) && (
                        <section className="space-y-2" aria-label="خدمات این زیرشاخه">
                          {selectableGroups.length > 0 && <p className="text-[10px] font-medium text-zinc-400">خدمات مستقیم این زیرشاخه</p>}
                          <div className="flex max-h-64 flex-wrap gap-2 overflow-y-auto pe-1">
                            {filteredSpecialties.length === 0 && <p className="text-[11px] text-zinc-500">خدمتی در این زیرشاخه یافت نشد.</p>}
                            {filteredSpecialties.map(renderServiceChoice)}
                          </div>
                        </section>
                      )}
                    </div>
                  )}
                  {category && subcategory && group && (
                    <div className="flex max-h-64 flex-wrap gap-2 overflow-y-auto pe-1">
                      {filteredSpecialties.length === 0 && <p className="text-[11px] text-zinc-500">خدمتی در این گروه یافت نشد.</p>}
                      {filteredSpecialties.map(renderServiceChoice)}
                    </div>
                  )}
                </>
              )}
              <p className="text-[9px] leading-relaxed text-zinc-600">
                کاتالوگ فقط خدمات فعال را نشان می‌دهد. انتخاب خدمت به‌معنای تأیید هویت یا صلاحیت نیست؛ صلاحیت حرفه‌ای هر خدمت جداگانه بررسی می‌شود.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
