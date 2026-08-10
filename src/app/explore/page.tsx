"use client";

import { Suspense, useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Search,
  MapPin,
  Clock,
  FileText,
  Star,
  CheckCircle,
  Filter,
  ChevronLeft,
  ShieldCheck,
  Briefcase,
  Zap,
  AlertCircle,
  Handshake,
  X,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { formatRelativeTime, formatToman } from "@/core/utils/jalali";

// M14.1: request-selection mode — /explore?request=<id> lets the customer
// pick a specialist for their own request directly from the marketplace.
interface SelectionOffer {
  id: string;
  requestId: string;
  specialistId: string;
  specialistName: string;
  specialistRating?: number;
  price: number;
  estimatedDays: number | null;
  description: string | null;
  status: string;
  createdAt: string;
}

interface SelectionRequest {
  id: string;
  title: string;
  status: string;
  categoryId: string | null;
  categoryName: string | null;
  provinceId: string | null;
  budgetMin?: number;
  budgetMax?: number;
}

interface ExploreRequest {
  id: string;
  title: string;
  excerpt: string;
  categoryName: string | null;
  provinceName: string | null;
  cityName: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  isUrgent: boolean;
  offerCount: number;
  status: string;
  createdAt: string;
}

interface ExploreSpecialist {
  id: string;
  name: string;
  bio: string | null;
  rating: number | null;
  totalReviews: number;
  completedJobs: number;
  experienceYears: number | null;
  skills: string[];
  trustScore: number;
}

interface CategoryOption {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  openRequestCount: number;
}

const STATUS_LABELS: Record<string, string> = {
  waiting_for_offers: "در انتظار پیشنهاد",
  offers_received: "دریافت پیشنهاد",
};

function formatBudget(min: number | null, max: number | null): string {
  if (min == null && max == null) return "توافقی";
  if (min != null && max != null && min === max) return `${min.toLocaleString("fa-IR")} تومان`;
  const lo = min ?? 0;
  const hi = max ?? min ?? 0;
  return `${lo.toLocaleString("fa-IR")} - ${hi.toLocaleString("fa-IR")} تومان`;
}

function ExplorePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [category, setCategory] = useState(searchParams.get("category") || "");
  const [province, setProvince] = useState(searchParams.get("province") || "");
  const [city, setCity] = useState(searchParams.get("city") || "");
  const [minBudget, setMinBudget] = useState(searchParams.get("minBudget") || "");
  const [maxBudget, setMaxBudget] = useState(searchParams.get("maxBudget") || "");
  const [urgent, setUrgent] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);

  const [requests, setRequests] = useState<ExploreRequest[]>([]);
  const [specialists, setSpecialists] = useState<ExploreSpecialist[]>([]);
  const [specSearch, setSpecSearch] = useState("");
  const [specMinRating, setSpecMinRating] = useState("");
  const [specSort, setSpecSort] = useState("rating");
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // ── M14.1: request-context selection mode (/explore?request=<id>) ──────
  const selectionRequestId = searchParams.get("request");
  const [selection, setSelection] = useState<{
    request: SelectionRequest | null;
    offers: SelectionOffer[];
    relatedSpecialists: ExploreSpecialist[];
    loadingSelection: boolean;
  }>({ request: null, offers: [], relatedSpecialists: [], loadingSelection: false });
  const [acceptingOffer, setAcceptingOffer] = useState<string | null>(null);

  useEffect(() => {
    if (!selectionRequestId) return;
    let active = true;
    (async () => {
      setSelection((prev) => ({ ...prev, loadingSelection: true }));
      try {
        const [reqRes, offRes] = await Promise.all([
          fetch(`/api/requests/${selectionRequestId}`, { headers: authHeaders() }).then((r) => r.json()),
          fetch(`/api/offers?requestId=${selectionRequestId}`, { headers: authHeaders() }).then((r) => r.json()),
        ]);
        if (!active) return;
        const request: SelectionRequest | null = reqRes.success ? reqRes.data : null;
        const offers: SelectionOffer[] = offRes.success ? offRes.data.offers || [] : [];
        setSelection({ request, offers, relatedSpecialists: [], loadingSelection: false });

        // Related specialists: same category + province as the request.
        if (request) {
          const params = new URLSearchParams();
          if (request.categoryId) params.set("category", request.categoryId);
          if (request.provinceId) params.set("province", request.provinceId);
          const specRes = await fetch(`/api/explore/specialists?${params.toString()}`);
          const specData = await specRes.json();
          if (active && specData.success) {
            setSelection((prev) => ({ ...prev, relatedSpecialists: specData.data.items || [] }));
          }
        }
      } catch {
        if (active) setSelection((prev) => ({ ...prev, loadingSelection: false }));
      }
    })();
    return () => {
      active = false;
    };
  }, [selectionRequestId]);

  const acceptOffer = async (offer: SelectionOffer) => {
    if (acceptingOffer) return;
    setAcceptingOffer(offer.id);
    try {
      const res = await fetch(`/api/offers/${offer.id}/accept`, {
        method: "POST",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message || "متخصص انتخاب شد");
        setTimeout(() => {
          router.push(`/client/payment?request=${offer.requestId}&offer=${offer.id}&amount=${offer.price}`);
        }, 800);
      } else {
        showToast("error", data.message || "خطا در انتخاب متخصص");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setAcceptingOffer(null);
    }
  };

  // Pure fetcher (no setState) — shared by the debounce handler and the effect.
  const fetchRequests = useCallback(async (q: string, cat: string, prov: string, urg: string, srt: string, pg: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (cat) params.set("category", cat);
    if (prov) params.set("province", prov);
    if (city) params.set("city", city);
    if (minBudget) params.set("minBudget", minBudget);
    if (maxBudget) params.set("maxBudget", maxBudget);
    if (urg) params.set("urgent", urg);
    if (srt) params.set("sort", srt);
    params.set("page", String(pg));
    const res = await fetch(`/api/explore/requests?${params.toString()}`);
    const data = await res.json();
    return data.success ? data.data : null;
  }, [city, minBudget, maxBudget]);

  // Debounced search input (timer lives in the handler, not an effect).
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleSearchChange = (value: string) => {
    setQuery(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setPage(1);
      fetchRequests(value, category, province, urgent, sort, 1)
        .then((data) => {
          if (data) {
            setRequests(data.items);
            setTotal(data.total);
          }
        })
        .catch(() => undefined);
    }, 300);
  };

  // Load requests whenever filters/sort/page/query change (inline async IIFE —
  // state updates only after await, guarded against unmount).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await fetchRequests(query, category, province, urgent, sort, page);
        if (active && data) {
          setRequests(data.items);
          setTotal(data.total);
        }
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [query, category, province, city, minBudget, maxBudget, urgent, sort, page, fetchRequests]);

  // Keep the URL in sync with the active filters (deep-linkable marketplace).
  useEffect(() => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (category) params.set("category", category);
    if (province) params.set("province", province);
    if (city) params.set("city", city);
    if (minBudget) params.set("minBudget", minBudget);
    if (maxBudget) params.set("maxBudget", maxBudget);
    if (urgent) params.set("urgent", urgent);
    if (sort !== "newest") params.set("sort", sort);
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `/explore?${qs}` : "/explore");
  }, [query, category, province, city, minBudget, maxBudget, urgent, sort]);

  // Initial specialists + categories load (inline async IIFE — state only
  // updates after await, guarded against unmount).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [specRes, catRes] = await Promise.all([
          fetch("/api/explore/specialists"),
          fetch("/api/explore/categories"),
        ]);
        const specData = await specRes.json();
        const catData = await catRes.json();
        if (active && specData.success) setSpecialists(specData.data.items);
        if (active && catData.success) setCategories(catData.data);
      } catch {
        /* keep previous state */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Specialist filter changes re-fetch (event-driven, not effect-driven).
  useEffect(() => {
    let active = true;
    (async () => {
      const params = new URLSearchParams();
      if (specSearch) params.set("q", specSearch);
      if (specMinRating) params.set("minRating", specMinRating);
      if (specSort) params.set("sort", specSort);
      try {
        const res = await fetch(`/api/explore/specialists?${params.toString()}`);
        const data = await res.json();
        if (active && data.success) setSpecialists(data.data.items);
      } catch {
        /* keep previous state */
      }
    })();
    return () => {
      active = false;
    };
  }, [specSearch, specMinRating, specSort]);

  const totalPages = Math.max(1, Math.ceil(total / 12));

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <ToastContainer />

      {/* M14.1: request-context selection mode — the customer picks a
          specialist for their own request from the marketplace. */}
      {selectionRequestId && (
        <section className="border-b border-surface bg-accent/5">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-accent/15 flex items-center justify-center text-accent">
                  <Handshake size={20} />
                </div>
                <div>
                  <h2 className="font-bold">
                    {selection.loadingSelection
                      ? "در حال بارگذاری درخواست..."
                      : selection.request
                      ? `انتخاب متخصص برای: ${selection.request.title}`
                      : "درخواست یافت نشد یا به آن دسترسی ندارید"}
                  </h2>
                  {selection.request && (
                    <p className="text-xs text-text-secondary mt-0.5">
                      وضعیت: {selection.request.status === "waiting_for_offers" || selection.request.status === "offers_received"
                        ? "در انتظار انتخاب متخصص"
                        : selection.request.status}
                      {" • "}دسته: {selection.request.categoryName || "—"}
                      {selection.request.budgetMax != null && ` • بودجه تا ${formatToman(selection.request.budgetMax)}`}
                    </p>
                  )}
                </div>
              </div>
              <Link
                href={`/client/requests/${selectionRequestId}`}
                className="flex items-center gap-1.5 text-sm text-text-secondary hover:text-text"
              >
                <X size={16} />
                بازگشت به درخواست
              </Link>
            </div>

            {/* Offers of this request */}
            {selection.request && (
              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {selection.offers.length === 0 && !selection.loadingSelection ? (
                  <p className="text-sm text-text-muted md:col-span-3">
                    هنوز پیشنهادی برای این درخواست ثبت نشده است. از متخصص‌های مرتبط زیر بازدید کنید.
                  </p>
                ) : (
                  selection.offers
                    .filter((o) => o.status === "pending")
                    .map((offer) => (
                      <div key={offer.id} className="bg-surface border border-border rounded-2xl p-4 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-accent/15 flex items-center justify-center text-accent font-bold text-sm shrink-0">
                              {offer.specialistName[0]}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-sm truncate">{offer.specialistName}</div>
                              <div className="text-[10px] text-text-muted">
                                {offer.specialistRating != null
                                  ? `امتیاز ${offer.specialistRating.toLocaleString("fa-IR", { maximumFractionDigits: 1 })}`
                                  : "متخصص کاریکسو"}
                              </div>
                            </div>
                          </div>
                          <Badge variant="info" size="sm">{formatToman(offer.price)}</Badge>
                        </div>
                        <p className="text-xs text-text-secondary line-clamp-2">{offer.description}</p>
                        <div className="flex items-center justify-between text-[10px] text-text-muted">
                          <span>{offer.estimatedDays?.toLocaleString("fa-IR")} روز</span>
                          <span>{formatRelativeTime(offer.createdAt)}</span>
                        </div>
                        <Button
                          size="sm"
                          loading={acceptingOffer === offer.id}
                          disabled={acceptingOffer !== null}
                          onClick={() => void acceptOffer(offer)}
                        >
                          <CheckCircle size={14} />
                          انتخاب این متخصص
                        </Button>
                      </div>
                    ))
                )}
              </div>
            )}

            {/* Related specialists (same category / province) */}
            {selection.request && selection.relatedSpecialists.length > 0 && (
              <div className="mt-4">
                <p className="text-xs text-text-muted mb-2">متخصص‌های مرتبط با این درخواست:</p>
                <div className="flex gap-2 flex-wrap">
                  {selection.relatedSpecialists.slice(0, 6).map((s) => (
                    <Link
                      key={s.id}
                      href={`/specialists/${s.id}`}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface border border-border hover:border-border-light transition-colors text-sm"
                    >
                      <span className="w-6 h-6 rounded-full bg-accent/15 flex items-center justify-center text-accent text-[10px] font-bold">
                        {s.name[0]}
                      </span>
                      <span className="font-medium">{s.name}</span>
                      <span className="flex items-center gap-0.5 text-[10px] text-warning">
                        <Star size={10} className="fill-warning" />
                        {s.rating != null ? s.rating.toLocaleString("fa-IR", { maximumFractionDigits: 1 }) : "—"}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Header */}
      <section className="border-b border-surface bg-gradient-to-b from-accent/5 to-transparent">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
          <h1 className="text-3xl sm:text-4xl font-black text-center mb-3">
            بازار خدمات <span className="text-accent">کاریکسو</span>
          </h1>
          <p className="text-center text-text-secondary mb-8 max-w-xl mx-auto">
            درخواست‌های واقعی مشتریان را ببینید، متخصص‌های برتر را کشف کنید و در پروژه‌ها مشارکت کنید
          </p>

          {/* Big search */}
          <div className="relative max-w-2xl mx-auto">
            <div className="flex items-center bg-surface border border-border rounded-2xl overflow-hidden
              focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/10 transition-all">
              <Search size={20} className="mr-4 text-text-muted shrink-0" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="جستجو در خدمات و پروژه‌ها..."
                aria-label="جستجو در بازار خدمات"
                className="flex-1 bg-transparent py-4 text-sm text-text placeholder:text-text-faint outline-none"
              />
              <Button
                size="sm"
                className="ml-2 rounded-xl"
                onClick={() => {
                  setPage(1);
                  fetchRequests(query, category, province, urgent, sort, 1)
                    .then((data) => {
                      if (data) {
                        setRequests(data.items);
                        setTotal(data.total);
                      }
                    })
                    .catch(() => undefined);
                }}
              >
                جستجو
              </Button>
            </div>
          </div>

          {/* Category chips */}
          <div className="flex flex-wrap items-center justify-center gap-2 mt-6">
            {categories.slice(0, 10).map((cat) => (
              <button
                key={cat.id}
                onClick={() => { setCategory(cat.id === category ? "" : cat.id); }}
                className={`px-4 py-2 rounded-full text-sm border transition-all ${
                  category === cat.id
                    ? "bg-accent text-white border-accent"
                    : "bg-surface border-border text-text-secondary hover:border-border-light hover:text-text"
                }`}
              >
                {cat.icon && <span className="ml-1">{cat.icon}</span>}
                {cat.name}
                <span className="mr-1 text-xs opacity-70">({cat.openRequestCount.toLocaleString("fa-IR")})</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
          {/* Filters sidebar */}
          <aside className="lg:sticky lg:top-20 h-fit space-y-4">
            <div className="bg-surface border border-border rounded-3xl p-4 space-y-4">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Filter size={16} className="text-accent" aria-hidden="true" />
                فیلترها
              </div>

              <div>
                <label className="block text-xs text-text-muted mb-1.5">استان</label>
                <select
                  value={province}
                  onChange={(e) => { setProvince(e.target.value); setCity(""); setPage(1); }}
                  className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-sm outline-none focus:border-accent"
                >
                  <option value="">همه استان‌ها</option>
                  <option value="tehran">تهران</option>
                  <option value="alborz">البرز</option>
                  <option value="isfahan">اصفهان</option>
                  <option value="fars">فارس</option>
                  <option value="khorasan-razavi">خراسان رضوی</option>
                  <option value="khuzestan">خوزستان</option>
                  <option value="azarbaijan-sharghi">آذربایجان شرقی</option>
                  <option value="mazandaran">مازندران</option>
                  <option value="gilan">گیلان</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-text-muted mb-1.5">شهر</label>
                <select
                  value={city}
                  onChange={(e) => { setCity(e.target.value); setPage(1); }}
                  className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-sm outline-none focus:border-accent"
                >
                  <option value="">همه شهرها</option>
                  <option value="tehran-city-0">تهران</option>
                  <option value="karaj-0">کرج</option>
                  <option value="isfahan-city-0">اصفهان</option>
                  <option value="shiraz-city-0">شیراز</option>
                  <option value="mashhad-city-0">مشهد</option>
                  <option value="tabriz-city-0">تبریز</option>
                  <option value="rasht-city-0">رشت</option>
                  <option value="sari-city-0">ساری</option>
                  <option value="ahvaz-city-0">اهواز</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-text-muted mb-1.5">بودجه (تومان)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={minBudget}
                    onChange={(e) => { setMinBudget(e.target.value); setPage(1); }}
                    placeholder="از"
                    dir="ltr"
                    className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-sm outline-none focus:border-accent placeholder:text-text-faint"
                  />
                  <span className="text-text-muted text-xs">تا</span>
                  <input
                    type="number"
                    value={maxBudget}
                    onChange={(e) => { setMaxBudget(e.target.value); setPage(1); }}
                    placeholder="تا"
                    dir="ltr"
                    className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-sm outline-none focus:border-accent placeholder:text-text-faint"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-text-muted mb-1.5">فوریت</label>
                <select
                  value={urgent}
                  onChange={(e) => setUrgent(e.target.value)}
                  className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-sm outline-none focus:border-accent"
                >
                  <option value="">همه</option>
                  <option value="true">فوری</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-text-muted mb-1.5">مرتب‌سازی</label>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="w-full bg-bg border border-border rounded-xl px-3 py-2 text-sm outline-none focus:border-accent"
                >
                  <option value="newest">جدیدترین</option>
                  <option value="budget">بالاترین بودجه</option>
                  <option value="offers">بیشترین پیشنهاد</option>
                </select>
              </div>
            </div>
          </aside>

          {/* Requests list */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-bold text-lg">
                درخواست‌های باز
                <span className="text-text-muted text-sm mr-2">({total.toLocaleString("fa-IR")})</span>
              </h2>
              <Link href="/client/create-request" className="text-sm text-accent hover:underline">
                درخواست جدید ثبت کنید ←
              </Link>
            </div>

            {loading ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-28 w-full rounded-3xl" />
                ))}
              </div>
            ) : error ? (
              <div className="bg-surface border border-danger/30 rounded-3xl p-10 text-center">
                <AlertCircle size={40} className="mx-auto text-danger mb-4" aria-hidden="true" />
                <h3 className="font-bold mb-1">خطا در دریافت درخواست‌ها</h3>
                <p className="text-sm text-text-muted mb-4">لطفا دوباره تلاش کنید</p>
                <Button variant="outline" size="sm" onClick={() => { setError(false); setPage(1); }}>
                  تلاش مجدد
                </Button>
              </div>
            ) : requests.length === 0 ? (
              <div className="bg-surface border border-border rounded-3xl p-12 text-center">
                <FileText size={40} className="mx-auto text-text-muted mb-4" aria-hidden="true" />
                <h3 className="font-bold mb-1">درخواستی یافت نشد</h3>
                <p className="text-sm text-text-muted">فیلترها را تغییر دهید یا درخواست جدید ثبت کنید</p>
              </div>
            ) : (
              <div className="space-y-3">
                {requests.map((r) => (
                  <Link
                    key={r.id}
                    href={`/requests/${r.id}`}
                    className="block bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1.5">
                          <h3 className="font-bold">{r.title}</h3>
                          {r.isUrgent && <Badge variant="danger">فوری</Badge>}
                        </div>
                        <p className="text-sm text-text-secondary line-clamp-2 mb-3">{r.excerpt}</p>
                        <div className="flex items-center gap-3 flex-wrap text-xs text-text-muted">
                          {r.categoryName && <Badge variant="info" size="sm">{r.categoryName}</Badge>}
                          {r.cityName && (
                            <span className="flex items-center gap-1">
                              <MapPin size={12} aria-hidden="true" />
                              {r.cityName}
                            </span>
                          )}
                          <span className="flex items-center gap-1">
                            <Clock size={12} aria-hidden="true" />
                            {formatRelativeTime(r.createdAt)}
                          </span>
                          <span className="flex items-center gap-1">
                            <FileText size={12} aria-hidden="true" />
                            {r.offerCount.toLocaleString("fa-IR")} پیشنهاد
                          </span>
                          {r.status && (
                            <Badge variant={r.status === "offers_received" ? "success" : "warning"} size="sm">
                              {STATUS_LABELS[r.status] ?? r.status}
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="text-left shrink-0">
                        <div className="font-bold text-accent">{formatBudget(r.budgetMin, r.budgetMax)}</div>
                        <ChevronLeft size={16} className="text-text-muted mr-auto mt-1" aria-hidden="true" />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-6">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  قبلی
                </Button>
                <span className="text-sm text-text-muted">
                  صفحه {page.toLocaleString("fa-IR")} از {totalPages.toLocaleString("fa-IR")}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  بعدی
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Top specialists */}
        <section className="mt-14">
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-bold text-xl flex items-center gap-2">
              <Star size={20} className="text-warning" aria-hidden="true" />
              متخصص‌های برتر
            </h2>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                value={specSearch}
                onChange={(e) => setSpecSearch(e.target.value)}
                placeholder="جستجوی متخصص..."
                className="bg-surface border border-border rounded-xl px-3 py-1.5 text-xs outline-none focus:border-accent placeholder:text-text-faint w-36"
              />
              <select
                value={specMinRating}
                onChange={(e) => setSpecMinRating(e.target.value)}
                className="bg-surface border border-border rounded-xl px-2 py-1.5 text-xs outline-none focus:border-accent"
                aria-label="حداقل امتیاز"
              >
                <option value="">همه امتیازها</option>
                <option value="4.5">۴.۵+</option>
                <option value="4">۴+</option>
                <option value="3.5">۳.۵+</option>
              </select>
              <select
                value={specSort}
                onChange={(e) => setSpecSort(e.target.value)}
                className="bg-surface border border-border rounded-xl px-2 py-1.5 text-xs outline-none focus:border-accent"
                aria-label="مرتب‌سازی متخصص‌ها"
              >
                <option value="rating">برترین امتیاز</option>
                <option value="jobs">بیشترین پروژه</option>
                <option value="reviews">بیشترین نظر</option>
              </select>
            </div>
            <Link href="/specialists" className="text-sm text-accent hover:underline">
              مشاهده همه متخصصین ←
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {specialists.map((sp) => (
              <Link
                key={sp.id}
                href={`/specialists/${sp.id}`}
                className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-12 h-12 rounded-full bg-accent/20 flex items-center justify-center text-accent font-bold shrink-0">
                    {sp.name[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{sp.name}</div>
                    <div className="flex items-center gap-1 text-xs text-text-muted">
                      <Star size={11} className="fill-warning text-warning" aria-hidden="true" />
                      {sp.rating?.toLocaleString("fa-IR", { maximumFractionDigits: 1 }) ?? "—"}
                      <span>({sp.totalReviews.toLocaleString("fa-IR")} نظر)</span>
                    </div>
                  </div>
                </div>
                {sp.skills.slice(0, 2).map((s) => (
                  <span key={s} className="inline-block text-[11px] bg-bg border border-border rounded-full px-2 py-0.5 ml-1 mb-1 text-text-secondary">
                    {s}
                  </span>
                ))}
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-border text-xs text-text-muted">
                  <span className="flex items-center gap-1">
                    <Briefcase size={12} aria-hidden="true" />
                    {sp.completedJobs.toLocaleString("fa-IR")} پروژه
                  </span>
                  <span className="flex items-center gap-1 text-success">
                    <ShieldCheck size={12} aria-hidden="true" />
                    {sp.trustScore} امتیاز اعتماد
                  </span>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-[11px] text-success flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
                    آماده همکاری
                  </span>
                  <span className="text-accent text-xs font-medium">مشاهده پروفایل</span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Marketplace CTA */}
        <section className="mt-14 mb-4">
          <div className="relative bg-gradient-to-br from-accent/20 to-accent/5 border border-accent/20 rounded-3xl p-8 sm:p-12 text-center overflow-hidden">
            <div className="relative">
              <h2 className="text-2xl sm:text-3xl font-black mb-3">
                <Zap size={26} className="inline text-warning ml-1" aria-hidden="true" />
                متخصص هستید؟
              </h2>
              <p className="text-text-secondary mb-6 max-w-lg mx-auto">
                همین حالا در بازار کاریکسو ثبت‌نام کنید، فرصت‌های واقعی را ببینید و برای پروژه‌ها پیشنهاد بدهید
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Link href="/register?role=specialist">
                  <Button size="lg">ثبت‌نام متخصصین</Button>
                </Link>
                <Link href="/specialist/opportunities">
                  <Button variant="outline" size="lg">مشاهده فرصت‌ها</Button>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}

export default function ExplorePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <ExplorePageContent />
    </Suspense>
  );
}
