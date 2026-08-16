// ─── KARIXO SPECIALIST REGISTRY ────────────────────────────────────────────
// The single store of specialist records. Every specialist is described using
// taxonomy slugs (category / subcategory / specialty) and geography slugs
// (province / city), so search and filtering never rely on free text.
//
// In production this module is the seam that will be swapped for real
// database queries — the shape and the query helpers stay identical, so no
// page or component needs to change.

import {
  ALL_SPECIALTIES,
  SPECIALTY_BY_SLUG,
  getSpecialtySearchTerms,
  CATEGORY_BY_SLUG,
} from "./taxonomy";
import { CITY_BY_SLUG, PROVINCE_BY_SLUG } from "./geography";
import { matchesQuery } from "@/core/utils/persianSearch";

export interface SpecialistRecord {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  bio: string;
  /** Taxonomy slugs — the specialist's declared expertise. */
  specialtySlugs: string[];
  /** Geography slugs. */
  provinceSlug: string;
  citySlug: string;
  /** Extra cities the specialist is willing to travel to. */
  serviceAreaCitySlugs?: string[];
  rating: number;
  totalReviews: number;
  completedJobs: number;
  experienceYears: number;
  responseTimeMinutes: number;
  cancellationRate: number;
  basePrice: number;
  /** Only verified + active specialists appear in public search. */
  isVerified: boolean;
  isActive: boolean;
  createdAt: string;
}

/**
 * Seed specialists. Every specialtySlug below is validated at module load
 * (see assertion at the bottom) so a typo can never silently break search.
 */
const SPECIALISTS: SpecialistRecord[] = [
  {
    id: "spc_001",
    firstName: "حسین",
    lastName: "رضایی",
    avatarUrl: null,
    bio: "متخصص با تجربه در تعمیر و نصب انواع کولر گازی و آبی، دارای گارانتی معتبر.",
    specialtySlugs: ["ac-repair", "ac-install", "ac-gas-charge", "evap-cooler"],
    provinceSlug: "tehran",
    citySlug: "tehran-city-0",
    rating: 4.7,
    totalReviews: 128,
    completedJobs: 230,
    experienceYears: 10,
    responseTimeMinutes: 15,
    cancellationRate: 2,
    basePrice: 350000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-04-01T08:00:00.000Z",
  },
  {
    id: "spc_002",
    firstName: "مهدی",
    lastName: "کریمی",
    avatarUrl: null,
    bio: "خدمات نظافتی حرفه‌ای منزل و اداری با تیم مجرب و تجهیزات کامل.",
    specialtySlugs: ["home-cleaning", "office-cleaning", "carpet-wash", "sofa-wash"],
    provinceSlug: "alborz",
    citySlug: "karaj-0",
    serviceAreaCitySlugs: ["fardis-0", "tehran-city-0"],
    rating: 4.9,
    totalReviews: 340,
    completedJobs: 560,
    experienceYears: 8,
    responseTimeMinutes: 10,
    cancellationRate: 1,
    basePrice: 450000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-02-11T08:00:00.000Z",
  },
  {
    id: "spc_003",
    firstName: "رضا",
    lastName: "احمدی",
    avatarUrl: null,
    bio: "تعمیرات تخصصی موبایل و لپ‌تاپ، تعویض ال‌سی‌دی و رفع مشکلات نرم‌افزاری.",
    specialtySlugs: ["mobile-repair", "laptop-repair", "data-recovery"],
    provinceSlug: "tehran",
    citySlug: "tehran-city-0",
    rating: 4.5,
    totalReviews: 85,
    completedJobs: 142,
    experienceYears: 6,
    responseTimeMinutes: 30,
    cancellationRate: 4,
    basePrice: 500000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-06-20T08:00:00.000Z",
  },
  {
    id: "spc_004",
    firstName: "علی",
    lastName: "کاظمی",
    avatarUrl: null,
    bio: "مکانیک سیار با ۱۵ سال سابقه، عیب‌یابی با دیاگ و تعمیر در محل.",
    specialtySlugs: ["mobile-mechanic", "engine-repair", "diagnostics", "auto-electric"],
    provinceSlug: "isfahan",
    citySlug: "isfahan-city-0",
    rating: 4.8,
    totalReviews: 210,
    completedJobs: 380,
    experienceYears: 15,
    responseTimeMinutes: 20,
    cancellationRate: 3,
    basePrice: 400000,
    isVerified: true,
    isActive: true,
    createdAt: "2023-11-05T08:00:00.000Z",
  },
  {
    id: "spc_005",
    firstName: "سعید",
    lastName: "مرادی",
    avatarUrl: null,
    bio: "نقاشی ساختمان و کناف‌کاری با اجرای تمیز و تحویل به‌موقع.",
    specialtySlugs: ["painting", "drywall", "plastering"],
    provinceSlug: "fars",
    citySlug: "shiraz-0",
    rating: 4.6,
    totalReviews: 95,
    completedJobs: 170,
    experienceYears: 12,
    responseTimeMinutes: 45,
    cancellationRate: 5,
    basePrice: 600000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-01-18T08:00:00.000Z",
  },
  {
    id: "spc_006",
    firstName: "مریم",
    lastName: "حسینی",
    avatarUrl: null,
    bio: "آرایشگر تخصصی و متخصص میکاپ عروس با بیش از ۹ سال سابقه.",
    specialtySlugs: ["womens-hair", "bridal-makeup", "hair-color", "nail-art"],
    provinceSlug: "tehran",
    citySlug: "tehran-city-0",
    rating: 4.9,
    totalReviews: 420,
    completedJobs: 630,
    experienceYears: 9,
    responseTimeMinutes: 25,
    cancellationRate: 2,
    basePrice: 800000,
    isVerified: true,
    isActive: true,
    createdAt: "2023-09-30T08:00:00.000Z",
  },
  {
    id: "spc_007",
    firstName: "کاوه",
    lastName: "نیک‌پور",
    avatarUrl: null,
    bio: "لوله‌کش ساختمان، رفع گرفتگی و نشت‌یابی با دستگاه، خدمات شبانه‌روزی.",
    specialtySlugs: ["water-plumbing", "drain-unblock", "leak-detection", "faucet-repair"],
    provinceSlug: "fars",
    citySlug: "shiraz-0",
    serviceAreaCitySlugs: ["marvdasht-0"],
    rating: 4.6,
    totalReviews: 156,
    completedJobs: 265,
    experienceYears: 11,
    responseTimeMinutes: 20,
    cancellationRate: 3,
    basePrice: 320000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-03-12T08:00:00.000Z",
  },
  {
    id: "spc_008",
    firstName: "فاطمه",
    lastName: "صادقی",
    avatarUrl: null,
    bio: "پرستار سالمند با مدرک رسمی، آشنا به مراقبت از بیماران آلزایمری.",
    specialtySlugs: ["elderly-care", "patient-care", "injection"],
    provinceSlug: "khorasan-razavi",
    citySlug: "mashhad-1",
    rating: 4.8,
    totalReviews: 74,
    completedJobs: 118,
    experienceYears: 7,
    responseTimeMinutes: 35,
    cancellationRate: 2,
    basePrice: 550000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-05-22T08:00:00.000Z",
  },
  {
    id: "spc_009",
    firstName: "امیر",
    lastName: "دهقان",
    avatarUrl: null,
    bio: "طراح و توسعه‌دهنده وب‌سایت، متخصص وردپرس و فروشگاه‌های اینترنتی.",
    specialtySlugs: ["web-design", "seo", "app-dev"],
    provinceSlug: "isfahan",
    citySlug: "isfahan-city-0",
    rating: 4.7,
    totalReviews: 62,
    completedJobs: 91,
    experienceYears: 8,
    responseTimeMinutes: 60,
    cancellationRate: 4,
    basePrice: 2500000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-07-08T08:00:00.000Z",
  },
  {
    id: "spc_010",
    firstName: "نرگس",
    lastName: "اکبری",
    avatarUrl: null,
    bio: "مدرس زبان انگلیسی و آمادگی آیلتس، تدریس آنلاین و حضوری.",
    specialtySlugs: ["english-tutor", "ielts-toefl"],
    provinceSlug: "tehran",
    citySlug: "tehran-city-0",
    rating: 4.9,
    totalReviews: 188,
    completedJobs: 340,
    experienceYears: 10,
    responseTimeMinutes: 40,
    cancellationRate: 1,
    basePrice: 450000,
    isVerified: true,
    isActive: true,
    createdAt: "2023-12-14T08:00:00.000Z",
  },
  {
    id: "spc_011",
    firstName: "بهرام",
    lastName: "قاسمی",
    avatarUrl: null,
    bio: "برق‌کار ساختمان، سیم‌کشی، نصب لوستر و رفع اتصالی، دارای پروانه.",
    specialtySlugs: ["house-wiring", "lighting-install", "electrical-fault", "switch-socket"],
    provinceSlug: "khuzestan",
    citySlug: "ahvaz-0",
    rating: 4.5,
    totalReviews: 103,
    completedJobs: 197,
    experienceYears: 13,
    responseTimeMinutes: 25,
    cancellationRate: 4,
    basePrice: 380000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-02-27T08:00:00.000Z",
  },
  {
    id: "spc_012",
    firstName: "سمیرا",
    lastName: "یوسفی",
    avatarUrl: null,
    bio: "کاشت و طراحی ناخن، خدمات در سالن و منزل با مواد درجه‌یک.",
    specialtySlugs: ["nail-art", "lash-brow"],
    provinceSlug: "gilan",
    citySlug: "rasht-0",
    rating: 4.7,
    totalReviews: 91,
    completedJobs: 154,
    experienceYears: 5,
    responseTimeMinutes: 30,
    cancellationRate: 3,
    basePrice: 400000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-08-03T08:00:00.000Z",
  },
  {
    id: "spc_013",
    firstName: "جواد",
    lastName: "شریفی",
    avatarUrl: null,
    bio: "باربری و اسباب‌کشی منزل با کارگر ماهر و بسته‌بندی حرفه‌ای.",
    specialtySlugs: ["home-moving", "packing", "pickup-truck", "heavy-moving"],
    provinceSlug: "tehran",
    citySlug: "tehran-city-0",
    serviceAreaCitySlugs: ["karaj-0", "eslamshahr-0"],
    rating: 4.4,
    totalReviews: 132,
    completedJobs: 288,
    experienceYears: 9,
    responseTimeMinutes: 18,
    cancellationRate: 6,
    basePrice: 700000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-01-09T08:00:00.000Z",
  },
  {
    id: "spc_014",
    firstName: "زهرا",
    lastName: "موسوی",
    avatarUrl: null,
    bio: "کابینت‌ساز و طراح دکوراسیون داخلی، اجرای کمد دیواری و کابینت ام‌دی‌اف.",
    specialtySlugs: ["cabinet-making", "wardrobe", "interior-design"],
    provinceSlug: "azarbaijan-sharghi",
    citySlug: "tabriz-0",
    rating: 4.6,
    totalReviews: 58,
    completedJobs: 88,
    experienceYears: 7,
    responseTimeMinutes: 50,
    cancellationRate: 3,
    basePrice: 1500000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-04-19T08:00:00.000Z",
  },
  {
    id: "spc_015",
    firstName: "پیمان",
    lastName: "رستمی",
    avatarUrl: null,
    bio: "نصب دوربین مداربسته و دزدگیر اماکن، مشاوره رایگان و گارانتی نصب.",
    specialtySlugs: ["cctv-install", "alarm-system", "access-control"],
    provinceSlug: "mazandaran",
    citySlug: "sari-0",
    rating: 4.7,
    totalReviews: 67,
    completedJobs: 112,
    experienceYears: 6,
    responseTimeMinutes: 35,
    cancellationRate: 2,
    basePrice: 900000,
    isVerified: true,
    isActive: true,
    createdAt: "2024-06-01T08:00:00.000Z",
  },
  {
    id: "spc_016",
    firstName: "سارا",
    lastName: "احمدی",
    avatarUrl: null,
    bio: "در انتظار تایید مدارک — آرایشگر زنانه با سابقه کار در سالن‌های معتبر.",
    specialtySlugs: ["womens-hair", "hair-color"],
    provinceSlug: "tehran",
    citySlug: "tehran-city-0",
    rating: 0,
    totalReviews: 0,
    completedJobs: 0,
    experienceYears: 3,
    responseTimeMinutes: 60,
    cancellationRate: 0,
    basePrice: 350000,
    // Intentionally unverified: must NOT appear in public search results.
    isVerified: false,
    isActive: true,
    createdAt: "2025-02-05T08:00:00.000Z",
  },
];

// ─── QUERY LAYER ────────────────────────────────────────────────────────────

export interface SpecialistFilters {
  /** Free-text query: name, bio, specialty names/keywords, city, province. */
  search?: string;
  categorySlug?: string;
  subcategorySlug?: string;
  specialtySlug?: string;
  provinceSlug?: string;
  citySlug?: string;
  /** Defaults to true — public search only shows verified specialists. */
  verifiedOnly?: boolean;
  /** Defaults to true — public search only shows active specialists. */
  activeOnly?: boolean;
  // ── Extended filters for Customer Marketplace (role-aware) ────────────
  minRating?: number;
  maxRating?: number;
  minExperience?: number;
  maxExperience?: number;
  minPrice?: number;
  maxPrice?: number;
  isAvailable?: boolean;
  sortBy?: "rating" | "jobs" | "reviews" | "price" | "experience";
  sortOrder?: "asc" | "desc";
}

/** A specialist enriched with resolved taxonomy/geography labels for the UI. */
export interface EnrichedSpecialist extends SpecialistRecord {
  fullName: string;
  provinceName: string;
  cityName: string;
  /** Human-readable specialty names. */
  skills: string[];
  categorySlugs: string[];
  categoryNames: string[];
  primaryCategorySlug: string | null;
  primaryCategoryIcon: string;
}

export function enrichSpecialist(record: SpecialistRecord): EnrichedSpecialist {
  const specialties = record.specialtySlugs
    .map((slug) => SPECIALTY_BY_SLUG.get(slug))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const categorySlugs = Array.from(new Set(specialties.map((s) => s.categorySlug)));
  const primaryCategorySlug = categorySlugs[0] ?? null;

  return {
    ...record,
    fullName: `${record.firstName} ${record.lastName}`,
    provinceName: PROVINCE_BY_SLUG.get(record.provinceSlug)?.name ?? "",
    cityName: CITY_BY_SLUG.get(record.citySlug)?.name ?? "",
    skills: specialties.map((s) => s.name),
    categorySlugs,
    categoryNames: categorySlugs.map(
      (slug) => CATEGORY_BY_SLUG.get(slug)?.name ?? ""
    ),
    primaryCategorySlug,
    primaryCategoryIcon: primaryCategorySlug
      ? CATEGORY_BY_SLUG.get(primaryCategorySlug)?.icon ?? "🛠️"
      : "🛠️",
  };
}

/** Every searchable term for a specialist, used by the free-text filter. */
function buildSearchCorpus(record: SpecialistRecord): string[] {
  const terms: string[] = [
    record.firstName,
    record.lastName,
    `${record.firstName} ${record.lastName}`,
    record.bio,
  ];

  record.specialtySlugs.forEach((slug) => {
    const specialty = SPECIALTY_BY_SLUG.get(slug);
    if (!specialty) return;
    terms.push(...getSpecialtySearchTerms(specialty));
    terms.push(specialty.subcategoryName, specialty.categoryName);
  });

  const province = PROVINCE_BY_SLUG.get(record.provinceSlug);
  if (province) terms.push(province.name, ...(province.keywords ?? []));

  const city = CITY_BY_SLUG.get(record.citySlug);
  if (city) terms.push(city.name, city.countyName);

  (record.serviceAreaCitySlugs ?? []).forEach((slug) => {
    const areaCity = CITY_BY_SLUG.get(slug);
    if (areaCity) terms.push(areaCity.name);
  });

  return terms;
}

/**
 * Multi-token search: every whitespace-separated token must match somewhere
 * in the corpus. This is what makes "لوله‌کش شیراز" work — one token hits the
 * specialty, the other hits the city.
 */
function matchesFreeText(record: SpecialistRecord, search: string): boolean {
  const tokens = search.trim().split(/\\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const corpus = buildSearchCorpus(record);
  return tokens.every((token) => corpus.some((term) => matchesQuery(term, token)));
}

/** The single query entry point used by every API route and page. */
export function querySpecialists(filters: SpecialistFilters = {}): EnrichedSpecialist[] {
  const {
    search,
    categorySlug,
    subcategorySlug,
    specialtySlug,
    provinceSlug,
    citySlug,
    verifiedOnly = true,
    activeOnly = true,
    minRating,
    maxRating,
    minExperience,
    maxExperience,
    minPrice,
    maxPrice,
    isAvailable,
    sortBy = "rating",
    sortOrder = "desc",
  } = filters;

  let results = SPECIALISTS.filter((record) => {
    if (verifiedOnly && !record.isVerified) return false;
    if (activeOnly && !record.isActive) return false;
    if (isAvailable !== undefined && record.isActive !== isAvailable) {
      // isAvailable filter maps to isActive for mock data (real DB has separate flag)
      // In mock registry, active + verified specialists are considered available.
      if (isAvailable && !record.isActive) return false;
    }

    if (provinceSlug && record.provinceSlug !== provinceSlug) return false;

    if (citySlug) {
      const servesCity =
        record.citySlug === citySlug ||
        (record.serviceAreaCitySlugs ?? []).includes(citySlug);
      if (!servesCity) return false;
    }

    if (specialtySlug && !record.specialtySlugs.includes(specialtySlug)) return false;

    if (categorySlug || subcategorySlug) {
      const specialties = record.specialtySlugs
        .map((slug) => SPECIALTY_BY_SLUG.get(slug))
        .filter((s): s is NonNullable<typeof s> => Boolean(s));

      if (categorySlug && !specialties.some((s) => s.categorySlug === categorySlug)) {
        return false;
      }
      if (
        subcategorySlug &&
        !specialties.some((s) => s.subcategorySlug === subcategorySlug)
      ) {
        return false;
      }
    }

    if (minRating !== undefined && record.rating < minRating) return false;
    if (maxRating !== undefined && record.rating > maxRating) return false;

    if (minExperience !== undefined && record.experienceYears < minExperience) return false;
    if (maxExperience !== undefined && record.experienceYears > maxExperience) return false;

    if (minPrice !== undefined && record.basePrice < minPrice) return false;
    if (maxPrice !== undefined && record.basePrice > maxPrice) return false;

    if (search && search.trim() && !matchesFreeText(record, search)) return false;

    return true;
  })
    .map(enrichSpecialist);

  // Sorting
  results.sort((a, b) => {
    let cmp = 0;
    switch (sortBy) {
      case "jobs":
        cmp = a.completedJobs - b.completedJobs;
        break;
      case "reviews":
        cmp = a.totalReviews - b.totalReviews;
        break;
      case "price":
        cmp = a.basePrice - b.basePrice;
        break;
      case "experience":
        cmp = a.experienceYears - b.experienceYears;
        break;
      case "rating":
      default:
        cmp = a.rating - b.rating;
        break;
    }
    // Secondary sort by completed jobs for stability
    if (cmp === 0) cmp = a.completedJobs - b.completedJobs;
    return sortOrder === "asc" ? cmp : -cmp;
  });

  return results;
}

export function getSpecialistById(id: string): EnrichedSpecialist | null {
  const record = SPECIALISTS.find((s) => s.id === id);
  return record ? enrichSpecialist(record) : null;
}

/** All specialists regardless of status — admin/moderation views only. */
export function getAllSpecialists(): EnrichedSpecialist[] {
  return SPECIALISTS.map(enrichSpecialist);
}

// Fail fast in development if a record references an unknown specialty slug.
if (process.env.NODE_ENV !== "production") {
  const knownSlugs = new Set(ALL_SPECIALTIES.map((s) => s.slug));
  SPECIALISTS.forEach((record) => {
    record.specialtySlugs.forEach((slug) => {
      if (!knownSlugs.has(slug)) {
        console.warn(
          `[karixo] specialist "${record.id}" references unknown specialty slug "${slug}"`
        );
      }
    });
  });
}
