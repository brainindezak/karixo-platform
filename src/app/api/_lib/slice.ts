// ─── KARIXO REQUEST/OFFER DB SLICE HELPERS ────────────────────────────────
// Shared query + serialization layer for the PostgreSQL-backed Request/Offer
// vertical slice. Every helper here is identity-safe:
//   - the caller is resolved against the `users` table (never client input)
//   - specialist identity comes from `specialist_profiles` (never client input)
//   - API output is serialized to the exact contract the UI consumes
//     (decimal → number, timestamps → ISO strings, joined names, offerCount)

import { NextRequest, NextResponse } from "next/server";
import { and, count, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  users,
  clientProfiles,
  specialistProfiles,
  requests,
  marketplaceRequests,
  offers,
  categories,
  provinces,
  cities,
  services,
  payments,
  serviceContracts,
  conversations,
  specialistServices,
  serviceBookingConfigs,
  specialistServiceQualifications,
  serviceRiskOverrides,
} from "@/db/schema";
import type { Caller } from "./session";
import { getSessionToken, validateSessionAccount } from "./session-manager";
import { allowsBrowserMutation } from "./request-origin";
import { isContactUnlocked } from "@/core/finance/contactUnlock";
import { effectivePhoneVisible } from "@/core/chat/phoneVisibility";
import {
  hasStructuredOpportunitySettings,
  matchSpecialistOpportunity,
  type SpecialistOpportunityContext,
} from "@/core/specialist/opportunityMatch";
import { getServiceRiskProfile } from "@/db/service-risk";
import { getContractByRequest } from "@/services/finance/contract-service";
import { isStaffRole } from "@/core/security/accountStatus";
import { signedProfileCall } from "@/services/profile/signed-profile-db";
import { runWithRlsUserIdentity } from "@/db/rls-identity";
import { requireSpecialistOnboardingApiAccess } from "./onboarding-access";
import {
  COMMISSION_PAYMENT_PATH,
  isCommissionLockExemptPath,
  specialistHasCommissionDue,
} from "./commission-lock";

// Second join onto users for the request owner (customer) display name.
const clientUsers = alias(users, "client_users");

// Paid payments alias — the first paid payment anchors the project timeline.
const paidPayments = alias(payments, "paid_payments");
const marketplaceRequestFields = {
  id: marketplaceRequests.id, title: marketplaceRequests.title, description: marketplaceRequests.description,
  categoryId: marketplaceRequests.categoryId, serviceId: marketplaceRequests.serviceId,
  provinceId: marketplaceRequests.provinceId, cityId: marketplaceRequests.cityId,
  budgetMin: marketplaceRequests.budgetMin, budgetMax: marketplaceRequests.budgetMax,
  isUrgent: marketplaceRequests.isUrgent, offerCount: marketplaceRequests.offerCount,
  liveOfferCount: marketplaceRequests.liveOfferCount, status: marketplaceRequests.status,
  createdAt: marketplaceRequests.createdAt, preferredDate: marketplaceRequests.preferredDate,
};

export type SpecialistRuntimeProfile = Omit<
  typeof specialistProfiles.$inferSelect,
  | "nationalCode" | "birthDate" | "address" | "commissionRate" | "trustFactors"
  | "verificationLevelUpdatedAt" | "profileCompletionScore" | "onboardingState" | "accountAgeDays"
  | "lastVerificationAt" | "trustLevel" | "trustScoreUpdatedAt"
>;

const specialistRuntimeProfileFields = {
  id: specialistProfiles.id,
  userId: specialistProfiles.userId,
  provinceId: specialistProfiles.provinceId,
  cityId: specialistProfiles.cityId,
  bio: specialistProfiles.bio,
  experienceYears: specialistProfiles.experienceYears,
  skills: specialistProfiles.skills,
  verificationStatus: specialistProfiles.verificationStatus,
  rating: specialistProfiles.rating,
  totalReviews: specialistProfiles.totalReviews,
  completedJobs: specialistProfiles.completedJobs,
  cancelledJobs: specialistProfiles.cancelledJobs,
  responseTimeMinutes: specialistProfiles.responseTimeMinutes,
  isAvailable: specialistProfiles.isAvailable,
  maxTravelDistance: specialistProfiles.maxTravelDistance,
  minProjectPrice: specialistProfiles.minProjectPrice,
  hourlyRate: specialistProfiles.hourlyRate,
  workHours: specialistProfiles.workHours,
  workHistory: specialistProfiles.workHistory,
  trustScore: specialistProfiles.trustScore,
  verificationLevel: specialistProfiles.verificationLevel,
  createdAt: specialistProfiles.createdAt,
  updatedAt: specialistProfiles.updatedAt,
};

// ─── Caller resolution (DB-authoritative) ───────────────────────────────────

export interface CallerUser {
  caller: Caller;
  user: typeof users.$inferSelect;
}

/** Resolves the session caller against the users table. 401 when absent. */
export async function requireCallerUser(
  req: NextRequest
): Promise<{ ok: true; callerUser: CallerUser } | { ok: false; res: NextResponse }> {
  // CSRF/origin guard for every authenticated mutation. Same-origin or
  // server-to-server calls pass; a cross-site browser mutation is refused
  // before any database work, even if SameSite=Lax is weakened by a
  // misconfigured or oversized cookie. GETs are never affected.
  if (!/^(GET|HEAD|OPTIONS)$/i.test(req.method) && !allowsBrowserMutation(req)) {
    return {
      ok: false,
      res: NextResponse.json(
        { error: "ORIGIN_FORBIDDEN", message: "origin درخواست مجاز نیست" },
        { status: 403 }
      ),
    };
  }

  const token = getSessionToken(req);
  const user = token ? await validateSessionAccount(token) : null;
  if (!user) return { ok: false, res: NextResponse.json(
    { error: "UNAUTHORIZED", message: "لطفا وارد شوید" }, { status: 401 },
  ) };
  if (user.role === "specialist") {
    const onboardingDenied = await requireSpecialistOnboardingApiAccess(req, user.id);
    if (onboardingDenied) return { ok: false, res: onboardingDenied };
    // Marketplace v2 commission lock: an unpaid issued commission invoice
    // blocks normal features globally (DB-derived, server-enforced here for
    // every API). Narrow exemptions (payment, callback, tickets, auth and
    // essential prior-project actions) stay reachable. See commission-lock.ts.
    const pathname = req.nextUrl?.pathname ?? "";
    if (!isCommissionLockExemptPath(pathname) && (await specialistHasCommissionDue(user.id))) {
      return {
        ok: false,
        res: NextResponse.json(
          {
            error: "SPECIALIST_COMMISSION_DUE",
            message: "دسترسی حساب شما تا پرداخت کمیسیون کاریکسو محدود شده است. برای ادامه، کمیسیون را پرداخت کنید.",
            data: { paymentPath: COMMISSION_PAYMENT_PATH },
          },
          { status: 423 },
        ),
      };
    }
  }
  return { ok: true, callerUser: { caller: { id: user.id, role: user.role }, user } };
}

/** Marketplace discovery is a customer-only surface, enforced from the session role. */
export async function requireMarketplaceClient(req: NextRequest): Promise<
  { ok: true; callerUser: CallerUser } | { ok: false; res: NextResponse }
> {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth;
  if (auth.callerUser.user.role !== "client") {
    return { ok: false, res: NextResponse.json(
      { error: "CUSTOMER_ONLY", message: "بازار متخصصان فقط برای حساب مشتری در دسترس است" },
      { status: 403 },
    ) };
  }
  return auth;
}

/** Run an authenticated route's database work under the verified session identity. */
export async function withCallerUser<T>(
  req: NextRequest,
  work: (auth: { ok: true; callerUser: CallerUser }) => Promise<T>,
): Promise<T | NextResponse> {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  return runWithRlsUserIdentity({ kind: "user", subject: auth.callerUser.user.id }, () => work(auth));
}

/**
 * Creates the specialist profile bound to a user account.
 *
 * Registration only writes the `users` row, so an account that signs up as a
 * specialist used to have no `specialist_profiles` row at all — and every
 * specialist feature (offers, portfolio, bank cards, earnings, bookings)
 * answered 403/404 forever. The profile is therefore provisioned with safe
 * defaults; the specialist completes it from the profile page.
 *
 * Idempotent: concurrent calls collapse onto the unique `user_id` constraint.
 */
export async function createSpecialistProfileForUser(
  userId: string
): Promise<SpecialistRuntimeProfile | null> {
  await signedProfileCall(
    (xid, nonce) => `karixo.profile.specialist.create.v1|${xid}|${nonce}|${userId}`,
    (xid, nonce, signature) => sql`SELECT public.karixo_profile_create_specialist(${userId},${xid}::bigint,${nonce}::uuid,${signature})`,
  );
  const [profile] = await db
    .select(specialistRuntimeProfileFields)
    .from(specialistProfiles)
    .where(eq(specialistProfiles.userId, userId))
    .limit(1);
  return profile ?? null;
}

/**
 * Specialist profile bound to a user account (or null).
 *
 * Self-healing: an account whose role is `specialist` but which predates
 * automatic provisioning gets its profile created on first use instead of
 * being locked out of the specialist workspace.
 */
export async function getSpecialistProfileForUser(
  userId: string
): Promise<SpecialistRuntimeProfile | null> {
  const [profile] = await db
    .select(specialistRuntimeProfileFields)
    .from(specialistProfiles)
    .where(eq(specialistProfiles.userId, userId))
    .limit(1);
  if (profile) return profile;

  const [user] = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (user?.role !== "specialist") return null;

  return createSpecialistProfileForUser(userId);
}

// ─── Request serialization ──────────────────────────────────────────────────

export interface RequestOutput {
  id: string;
  /** Financial contract id is included only on an accepted/selected request. */
  contractId?: string;
  contractCurrency?: string;
  /** Frozen contract amount (minor units) from the acceptance snapshot — display-only. */
  contractAmountMinor?: string;
  /** v1_escrow (legacy) | v2_direct — drives which payment vocabulary the UI may show. */
  workflowVersion?: string;
  /** Owner identity — only the owner and staff see it (masked in the marketplace feed). */
  userId: string | null;
  clientId: string | null;
  title: string;
  description: string;
  categoryId: string;
  categoryName: string | null;
  serviceId: string | null;
  serviceName: string | null;
  provinceId: string | null;
  provinceName: string | null;
  cityId: string | null;
  cityName: string | null;
  address: string | null;
  budgetMin?: number;
  budgetMax?: number;
  status: string;
  offerCount: number;
  isUrgent: boolean;
  attachments: string[];
  createdAt: string;
  updatedAt: string;
  preferredDate?: string;
  selectedSpecialistId?: string;
  selectedOfferId?: string;
  /** Customer pre-acceptance cancellation (0139) — history fields. */
  cancelledAt?: string | null;
  cancelReason?: string | null;
  selectedOffer?: {
    id: string;
    price: number;
    estimatedDays: number | null;
    specialistName: string;
    specialistPhone?: string | null;
    specialistRating?: number;
  };
}

function toNumber(v: string | null | undefined): number | undefined {
  return v == null ? undefined : Number(v);
}

/** Requests still open for bids on the marketplace. */
export const PUBLIC_MARKETPLACE_STATUSES = ["waiting_for_offers", "offers_received"];

/**
 * Fetches a single request with all display joins and returns it in the
 * exact API shape the UI consumes.
 *
 * `viewer` drives the same privacy pass as the list serializer: while a
 * request is still on the open marketplace, browsing specialists see the
 * city/province but not the client's full street address or account ids.
 */
export async function fetchRequestDetail(
  id: string,
  viewer?: { user: { id: string; role: string } }
): Promise<RequestOutput | null> {
  const rows = await db
    .select({
      request: requests,
      categoryName: categories.name,
      provinceName: provinces.name,
      cityName: cities.name,
      serviceName: services.name,
      selectedSpecialistFirstName: users.firstName,
      selectedSpecialistLastName: users.lastName,
      selectedSpecialistPhone: users.phone,
      selectedSpecialistRating: specialistProfiles.rating,
    })
    .from(requests)
    .leftJoin(categories, eq(requests.categoryId, categories.id))
    .leftJoin(provinces, eq(requests.provinceId, provinces.id))
    .leftJoin(cities, eq(requests.cityId, cities.id))
    .leftJoin(services, eq(requests.serviceId, services.id))
    .leftJoin(specialistProfiles, eq(requests.selectedSpecialistId, specialistProfiles.id))
    .leftJoin(users, eq(specialistProfiles.userId, users.id))
    .where(eq(requests.id, id))
    .limit(1);

  const row = rows[0];
  if (!row && viewer?.user.role === "specialist") {
    // Public-marketplace fallback first; invited specialists additionally
    // resolve invite-only requests here via the narrow 0130 definer accessor
    // (same public column set as the marketplace view — never the base row).
    const [publicRow] = await db.select({ request: marketplaceRequestFields, categoryName: categories.name,
      provinceName: provinces.name, cityName: cities.name, serviceName: services.name })
      .from(marketplaceRequests).leftJoin(categories,eq(marketplaceRequests.categoryId,categories.id))
      .leftJoin(provinces,eq(marketplaceRequests.provinceId,provinces.id)).leftJoin(cities,eq(marketplaceRequests.cityId,cities.id))
      .leftJoin(services,eq(marketplaceRequests.serviceId,services.id)).where(eq(marketplaceRequests.id,id)).limit(1);
    if (!publicRow) {
      const invited = await db.execute(sql`SELECT * FROM public.karixo_rls_invited_request_detail(${id})`);
      const ir = invited.rows[0] as Record<string, unknown> | undefined;
      if (!ir) return null;
      return {
        id: String(ir.id), userId: null, clientId: null,
        title: String(ir.title ?? ""), description: String(ir.description ?? ""),
        categoryId: ir.category_id ? String(ir.category_id) : null,
        categoryName: null,
        serviceId: ir.service_id ? String(ir.service_id) : null,
        serviceName: null,
        provinceId: ir.province_id ? String(ir.province_id) : null,
        provinceName: null,
        cityId: ir.city_id ? String(ir.city_id) : null,
        cityName: null,
        address: null,
        budgetMin: ir.budget_min == null ? null : Number(ir.budget_min),
        budgetMax: ir.budget_max == null ? null : Number(ir.budget_max),
        status: String(ir.status),
        offerCount: Number(ir.live_offer_count ?? 0), isUrgent: Boolean(ir.is_urgent),
        attachments: [],
        createdAt: ir.created_at ? new Date(ir.created_at as string).toISOString() : new Date(0).toISOString(),
        updatedAt: ir.created_at ? new Date(ir.created_at as string).toISOString() : new Date(0).toISOString(),
        preferredDate: ir.preferred_date ? new Date(ir.preferred_date as string).toISOString() : undefined,
      } as unknown as RequestOutput;
    }
    const r=publicRow.request;
    return { id:r.id,userId:null,clientId:null,title:r.title,description:r.description,categoryId:r.categoryId,
      categoryName:publicRow.categoryName,serviceId:r.serviceId,serviceName:publicRow.serviceName,
      provinceId:r.provinceId,provinceName:publicRow.provinceName,cityId:r.cityId,cityName:publicRow.cityName,
      address:null,budgetMin:toNumber(r.budgetMin),budgetMax:toNumber(r.budgetMax),status:r.status,
      offerCount:Number(r.liveOfferCount),isUrgent:r.isUrgent,attachments:[],createdAt:r.createdAt.toISOString(),
      updatedAt:r.createdAt.toISOString(),preferredDate:r.preferredDate?.toISOString() };
  }
  if (!row) return null;

  const r = row.request;
  const [offerCountRow] = await db
    .select({ value: count() })
    .from(offers)
    .where(eq(offers.requestId, r.id));

  let selectedOffer: RequestOutput["selectedOffer"];
  let contractId: string | undefined;
  let contractCurrency: string | undefined;
  let contractAmountMinor: string | undefined;
  let workflowVersion: string | undefined;
  if (r.selectedOfferId) {
    const [offer] = await db
      .select({
        offer: offers,
        specialistFirstName: users.firstName,
        specialistLastName: users.lastName,
        specialistPhone: users.phone,
        specialistShowPhone: users.showPhoneInChat,
        specialistRating: specialistProfiles.rating,
      })
      .from(offers)
      .leftJoin(specialistProfiles, eq(offers.specialistId, specialistProfiles.id))
      .leftJoin(users, eq(specialistProfiles.userId, users.id))
      .where(eq(offers.id, r.selectedOfferId))
      .limit(1);
    if (offer) {
      const contract = await getContractByRequest(r.id);
      contractId = contract?.id;
      contractCurrency = contract?.currency;
      contractAmountMinor = contract?.amountMinor != null ? String(contract.amountMinor) : undefined;
      workflowVersion = contract?.workflowVersion;
      const unlocked = isContactUnlocked({
        requestStatus: r.status,
        contactUnlockRule: contract?.contactUnlockRule,
        workflowVersion: contract?.workflowVersion,
      });
      // Phone visibility is the specialist's own choice (0138): the global
      // default (OFF) wins unless a per-conversation override enables it.
      // The raw number is never serialized when the owner kept it hidden.
      const [conv] = await db
        .select({ specialistShowPhone: conversations.specialistShowPhone })
        .from(conversations)
        .where(eq(conversations.requestId, r.id))
        .limit(1);
      const phoneOptIn = effectivePhoneVisible({
        globalDefault: offer.specialistShowPhone,
        conversationOverride: conv?.specialistShowPhone ?? null,
      });
      selectedOffer = {
        id: offer.offer.id,
        price: Number(offer.offer.price),
        estimatedDays: offer.offer.estimatedDays,
        specialistName: `${offer.specialistFirstName ?? ""} ${offer.specialistLastName ?? ""}`.trim() || "متخصص",
        specialistPhone: unlocked && phoneOptIn ? offer.specialistPhone : null,
        specialistRating: offer.specialistRating == null ? undefined : Number(offer.specialistRating),
      };
    }
  }

  const isMarketplaceBrowser =
    viewer?.user.role === "specialist" &&
    PUBLIC_MARKETPLACE_STATUSES.includes(r.status);

  const output: RequestOutput = {
    id: r.id,
    ...(isMarketplaceBrowser ? {} : contractId ? { contractId, contractCurrency, contractAmountMinor, workflowVersion } : {}),
    userId: isMarketplaceBrowser ? null : r.userId,
    clientId: isMarketplaceBrowser ? null : r.clientId,
    title: r.title,
    description: r.description,
    categoryId: r.categoryId,
    categoryName: row.categoryName,
    serviceId: r.serviceId,
    serviceName: row.serviceName,
    provinceId: r.provinceId,
    provinceName: row.provinceName,
    cityId: r.cityId,
    cityName: row.cityName,
    address: isMarketplaceBrowser ? null : r.address,
    budgetMin: toNumber(r.budgetMin),
    budgetMax: toNumber(r.budgetMax),
    status: r.status,
    offerCount: Number(offerCountRow?.value ?? 0),
    isUrgent: r.isUrgent,
    attachments: r.attachments,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    preferredDate: r.preferredDate?.toISOString(),
    selectedSpecialistId: r.selectedSpecialistId ?? undefined,
    selectedOfferId: r.selectedOfferId ?? undefined,
    cancelledAt: r.cancelledAt?.toISOString() ?? null,
    cancelReason: r.cancelReason ?? null,
    selectedOffer,
  };
  return output;
}

export interface RequestListFilters {
  status?: string;
  categoryId?: string;
  search?: string;
  // Specialist marketplace filters (role-based job search).
  provinceId?: string;
  cityId?: string;
  budgetMin?: string;
  budgetMax?: string;
  isUrgent?: string;
  /** Only requests with zero offers (بدون متخصص). */
  noOffersOnly?: string;
  /** urgent | multi_day | long_term — derived from isUrgent + preferredDate. */
  requiredTime?: string;
  /** For specialists: requests matching their skills/province first. */
  recommended?: string;
  /** Only requests created within the last 24 hours (جدید). */
  newOnly?: string;
}

export type SpecialistOpportunityMatchMode = "configured" | "legacy" | "unavailable" | "all";

/** Requests the current user is allowed to see (client: own; else marketplace). */
export async function fetchRequestsForCaller(
  callerUser: CallerUser,
  filters: RequestListFilters = {}
): Promise<RequestOutput[]> {
  return (await fetchRequestsForCallerWithMeta(callerUser, filters)).requests;
}

/**
 * Same list as fetchRequestsForCaller plus the specialist match mode that
 * produced it ("configured" structured settings, "legacy" skills/province
 * fallback, "unavailable" when the specialist is paused). The opportunities
 * UI uses it for an honest empty state instead of pretending the market is
 * empty.
 */
export async function fetchRequestsForCallerWithMeta(
  callerUser: CallerUser,
  filters: RequestListFilters = {}
): Promise<{ requests: RequestOutput[]; matchMode: SpecialistOpportunityMatchMode }> {
  const conditions = [];
  if (callerUser.user.role === "client") {
    conditions.push(eq(requests.userId, callerUser.user.id));
  } else if (callerUser.user.role === "specialist") {
    // Specialists only ever see marketplace-eligible requests.
    conditions.push(inArray(requests.status, ["waiting_for_offers", "offers_received"]));
  }
  if (filters.status) conditions.push(eq(requests.status, filters.status as never));
  if (filters.categoryId) conditions.push(eq(requests.categoryId, filters.categoryId));
  if (filters.search) {
    conditions.push(
      sql`(${requests.title} ilike ${`%${filters.search}%`} or ${requests.description} ilike ${`%${filters.search}%`})`
    );
  }
  if (filters.provinceId) conditions.push(eq(requests.provinceId, filters.provinceId));
  if (filters.cityId) conditions.push(eq(requests.cityId, filters.cityId));
  if (filters.budgetMin) {
    // Overlap rule: request budget range intersects [budgetMin, budgetMax].
    const min = Number(filters.budgetMin);
    if (Number.isFinite(min)) {
      conditions.push(
        sql`(${requests.budgetMax} is null or ${requests.budgetMax}::numeric >= ${min})`
      );
    }
  }
  if (filters.budgetMax) {
    const max = Number(filters.budgetMax);
    if (Number.isFinite(max)) {
      conditions.push(
        sql`(${requests.budgetMin} is null or ${requests.budgetMin}::numeric <= ${max})`
      );
    }
  }
  if (filters.isUrgent === "1") conditions.push(eq(requests.isUrgent, true));
  if (filters.isUrgent === "0") conditions.push(eq(requests.isUrgent, false));
  if (filters.requiredTime === "urgent") conditions.push(eq(requests.isUrgent, true));
  if (filters.requiredTime === "multi_day") {
    conditions.push(
      sql`(${requests.isUrgent} = false and ${requests.preferredDate} is not null and ${requests.preferredDate} <= ${new Date(Date.now() + 7 * 86400000)})`
    );
  }
  if (filters.requiredTime === "long_term") {
    conditions.push(
      sql`(${requests.isUrgent} = false and (${requests.preferredDate} is null or ${requests.preferredDate} > ${new Date(Date.now() + 7 * 86400000)}))`
    );
  }
  if (filters.noOffersOnly === "1") {
    conditions.push(
      sql`not exists (select 1 from offers where offers.request_id = ${requests.id})`
    );
  }
  if (filters.newOnly === "1") {
    conditions.push(sql`${requests.createdAt} >= ${new Date(Date.now() - 24 * 3600000)}`);
  }
  if (filters.recommended === "1" && callerUser.user.role === "specialist") {
    // "درخواست‌های مناسب من": requests whose category name matches one of
    // the specialist's skills, or located in the specialist's province.
    const profile = await getSpecialistProfileForUser(callerUser.user.id);
    if (profile) {
      const skillTerms = (profile.skills ?? [])
        .filter((s) => s.length >= 2)
        .slice(0, 10);
      const skillLike = skillTerms
        .map((s) => `%${s}%`)
        .map((p) => sql`${categories.name} ilike ${p}`)
        .map((expr) => expr);
      const matchesSkill =
        skillLike.length > 0
          ? sql`(${skillLike.reduce((acc, cur) => sql`${acc} or ${cur}`)})`
          : sql`false`;
      if (profile.provinceId) {
        conditions.push(
          sql`(${matchesSkill} or ${requests.provinceId} = ${profile.provinceId})`
        );
      } else {
        conditions.push(matchesSkill);
      }
    }
  }

  if (callerUser.user.role === "specialist") {
    const publicConditions = [inArray(marketplaceRequests.status, ["waiting_for_offers", "offers_received"] as never[])];
    if (filters.status) publicConditions.push(eq(marketplaceRequests.status, filters.status as never));
    if (filters.categoryId) publicConditions.push(eq(marketplaceRequests.categoryId, filters.categoryId));
    if (filters.search) publicConditions.push(sql`(${marketplaceRequests.title} ilike ${`%${filters.search}%`} or ${marketplaceRequests.description} ilike ${`%${filters.search}%`})`);
    if (filters.provinceId) publicConditions.push(eq(marketplaceRequests.provinceId, filters.provinceId));
    if (filters.cityId) publicConditions.push(eq(marketplaceRequests.cityId, filters.cityId));
    if (filters.budgetMin && Number.isFinite(Number(filters.budgetMin))) publicConditions.push(sql`(${marketplaceRequests.budgetMax} is null or ${marketplaceRequests.budgetMax}::numeric >= ${Number(filters.budgetMin)})`);
    if (filters.budgetMax && Number.isFinite(Number(filters.budgetMax))) publicConditions.push(sql`(${marketplaceRequests.budgetMin} is null or ${marketplaceRequests.budgetMin}::numeric <= ${Number(filters.budgetMax)})`);
    if (filters.isUrgent === "1") publicConditions.push(eq(marketplaceRequests.isUrgent, true));
    if (filters.isUrgent === "0") publicConditions.push(eq(marketplaceRequests.isUrgent, false));
    if (filters.requiredTime === "urgent") publicConditions.push(eq(marketplaceRequests.isUrgent, true));
    if (filters.requiredTime === "multi_day") publicConditions.push(sql`(${marketplaceRequests.isUrgent}=false AND ${marketplaceRequests.preferredDate} IS NOT NULL AND ${marketplaceRequests.preferredDate} <= ${new Date(Date.now()+7*86400000)})`);
    if (filters.requiredTime === "long_term") publicConditions.push(sql`(${marketplaceRequests.isUrgent}=false AND (${marketplaceRequests.preferredDate} IS NULL OR ${marketplaceRequests.preferredDate} > ${new Date(Date.now()+7*86400000)}))`);
    if (filters.newOnly === "1") publicConditions.push(sql`${marketplaceRequests.createdAt} >= ${new Date(Date.now()-24*3600000)}`);
    // NOTE: `recommended` no longer toggles matching for specialists — the
    // post-filter below ALWAYS applies the specialist's real settings so the
    // board only ever shows fitting opportunities. The parameter stays
    // accepted for backward compatibility and is intentionally ignored here.
    const rows = await db.select({ request: marketplaceRequestFields, categoryName: categories.name, provinceName: provinces.name, cityName: cities.name, serviceName: services.name })
      .from(marketplaceRequests).leftJoin(categories,eq(marketplaceRequests.categoryId,categories.id))
      .leftJoin(provinces,eq(marketplaceRequests.provinceId,provinces.id)).leftJoin(cities,eq(marketplaceRequests.cityId,cities.id))
      .leftJoin(services,eq(marketplaceRequests.serviceId,services.id)).where(and(...publicConditions)).orderBy(desc(marketplaceRequests.createdAt));
    const outputs: RequestOutput[] = rows.map(({request:r,categoryName,provinceName,cityName,serviceName})=>({
      id:r.id,userId:null,clientId:null,title:r.title,description:r.description,categoryId:r.categoryId,categoryName,
      serviceId:r.serviceId,serviceName,provinceId:r.provinceId,provinceName,cityId:r.cityId,cityName,address:null,
      budgetMin:toNumber(r.budgetMin),budgetMax:toNumber(r.budgetMax),status:r.status,offerCount:Number(r.offerCount),
      isUrgent:r.isUrgent,attachments:[],createdAt:r.createdAt.toISOString(),updatedAt:r.createdAt.toISOString(),
      preferredDate:r.preferredDate?.toISOString(),
    }));

    // ── Specialist opportunity matching (always on, server-side) ──────────
    // The board shows ONLY fitting opportunities: claimed/configured
    // services, legal qualification, delivery mode + service area. A
    // specialist with no structured settings keeps the legacy
    // skills/province behavior instead of an empty board.
    const profile = await getSpecialistProfileForUser(callerUser.user.id);
    if (!profile) return { requests: outputs, matchMode: "all" as const };
    if (profile.isAvailable === false) return { requests: [], matchMode: "unavailable" as const };
    const [claimRows, configRows, qualRows] = await Promise.all([
      db.select({ serviceId: specialistServices.serviceId, subcategoryIds: specialistServices.subcategoryIds })
        .from(specialistServices)
        .where(and(eq(specialistServices.specialistId, profile.id), eq(specialistServices.isActive, true))),
      db.select({
        serviceId: serviceBookingConfigs.serviceId,
        deliveryModes: serviceBookingConfigs.deliveryModes,
        serviceAreaCityIds: serviceBookingConfigs.serviceAreaCityIds,
        allowsOutsideArea: serviceBookingConfigs.allowsOutsideArea,
      })
        .from(serviceBookingConfigs)
        .where(and(eq(serviceBookingConfigs.specialistId, profile.id), eq(serviceBookingConfigs.isActive, true))),
      db.select({ serviceId: specialistServiceQualifications.serviceId, expiresAt: specialistServiceQualifications.expiresAt })
        .from(specialistServiceQualifications)
        .where(and(eq(specialistServiceQualifications.specialistId, profile.id), eq(specialistServiceQualifications.status, "approved"))),
    ]);
    const now = new Date();
    const approvedQualificationServiceIds = qualRows
      .filter((q) => !q.expiresAt || q.expiresAt > now)
      .map((q) => q.serviceId);
    const claimedServiceIds = claimRows.map((c) => c.serviceId);
    const configuredServiceIds = configRows.map((c) => c.serviceId);
    if (!hasStructuredOpportunitySettings({ claimedServiceIds, configuredServiceIds, approvedQualificationServiceIds })) {
      const terms = (profile.skills ?? []).filter((s) => s.length >= 2).slice(0, 10).map((s) => s.toLowerCase());
      const filtered = outputs.filter((o) =>
        Boolean(o.provinceId && profile.provinceId && o.provinceId === profile.provinceId) ||
        Boolean(o.categoryName && terms.some((t) => o.categoryName!.toLowerCase().includes(t))));
      return { requests: filtered, matchMode: "legacy" as const };
    }
    const universeIds = [...new Set([...claimedServiceIds, ...configuredServiceIds])];
    const rowServiceIds = [...new Set(outputs.map((o) => o.serviceId).filter((id): id is string => Boolean(id)))];
    const metaIds = [...new Set([...universeIds, ...rowServiceIds])];
    const [metaRows, allCategories, overrideRows] = await Promise.all([
      metaIds.length > 0
        ? db.select({ id: services.id, slug: services.slug, categoryId: services.categoryId }).from(services).where(inArray(services.id, metaIds))
        : Promise.resolve([] as Array<{ id: string; slug: string; categoryId: string }>),
      db.select({ id: categories.id, parentId: categories.parentId }).from(categories),
      db.select({ serviceId: serviceRiskOverrides.serviceId, requiresLicense: serviceRiskOverrides.requiresLicense }).from(serviceRiskOverrides),
    ]);
    const metaById = new Map(metaRows.map((m) => [m.id, m]));
    const parentById = new Map(allCategories.map((c) => [c.id, c.parentId]));
    const overrideByService = new Map(overrideRows.map((o) => [o.serviceId, o.requiresLicense]));
    const chainOf = (start: string | null | undefined): string[] => {
      const out: string[] = [];
      let cur: string | null = start ?? null;
      const seen = new Set<string>();
      while (cur && !seen.has(cur)) {
        seen.add(cur);
        out.push(cur);
        cur = parentById.get(cur) ?? null;
      }
      return out;
    };
    const chainByService = new Map<string, string[]>();
    for (const id of metaIds) {
      const m = metaById.get(id);
      chainByService.set(id, m ? chainOf(m.categoryId) : []);
    }
    const claimedCategoryIds = [
      ...new Set([
        ...claimRows.flatMap((c) => c.subcategoryIds ?? []),
        ...universeIds.map((id) => metaById.get(id)?.categoryId).filter((v): v is string => Boolean(v)),
      ]),
    ];
    const areaCityIds = [...new Set(configRows.flatMap((c) => c.serviceAreaCityIds ?? []))];
    const areaCityRows = areaCityIds.length > 0
      ? await db.select({ id: cities.id, provinceId: cities.provinceId }).from(cities).where(inArray(cities.id, areaCityIds))
      : [];
    const ctx: SpecialistOpportunityContext = {
      isAvailable: true, // profile.isAvailable === false already returned above
      claimedServiceIds,
      claimedCategoryIds,
      configuredServiceIds,
      configsByServiceId: new Map(configRows.map((c) => [c.serviceId, {
        deliveryModes: c.deliveryModes ?? [],
        serviceAreaCityIds: c.serviceAreaCityIds ?? [],
        allowsOutsideArea: c.allowsOutsideArea,
      }])),
      approvedQualificationServiceIds,
      serviceRequiresLicense: (serviceId) => {
        if (overrideByService.has(serviceId)) return overrideByService.get(serviceId) === true;
        const slug = metaById.get(serviceId)?.slug;
        return slug ? getServiceRiskProfile(slug)?.requiresLicense === true : false;
      },
      profileProvinceId: profile.provinceId ?? null,
      profileCityId: profile.cityId ?? null,
      cityProvinceById: new Map(areaCityRows.map((c) => [c.id, c.provinceId ?? null])),
    };
    const filtered = outputs.filter((o) => matchSpecialistOpportunity(ctx, {
      serviceId: o.serviceId ?? null,
      categoryId: o.categoryId ?? null,
      serviceCategoryChainIds: o.serviceId ? (chainByService.get(o.serviceId) ?? chainOf(o.categoryId)) : chainOf(o.categoryId),
      provinceId: o.provinceId ?? null,
      cityId: o.cityId ?? null,
    }).match);
    return { requests: filtered, matchMode: "configured" as const };
  }

  const rows = await db
    .select({
      request: requests,
      categoryName: categories.name,
      provinceName: provinces.name,
      cityName: cities.name,
      serviceName: services.name,
    })
    .from(requests)
    .leftJoin(categories, eq(requests.categoryId, categories.id))
    .leftJoin(provinces, eq(requests.provinceId, provinces.id))
    .leftJoin(cities, eq(requests.cityId, cities.id))
    .leftJoin(services, eq(requests.serviceId, services.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(requests.createdAt));

  // offerCount for the whole batch in one grouped query.
  const counts = await db
    .select({ requestId: offers.requestId, value: count() })
    .from(offers)
    .groupBy(offers.requestId);
  const countByRequest = new Map(counts.map((c) => [c.requestId, Number(c.value)]));

  // Privacy pass: the full street address and the client's account ids are
  // only revealed to the request owner and staff. Specialists browsing the
  // marketplace see the city/province (enough to bid) — contact details are
  // gated by the contract's unlock rules anyway.
  const role = callerUser.user.role;
  const isStaff = ["admin", "super_admin", "support_agent", "financial_manager", "moderator"].includes(role);
  // Workflow version per request (owner/staff surfaces only — the same
  // exposure rule as contractId on the detail endpoint). The customer
  // order lists classify finished vs active from it: v2_direct requests
  // END at `service_completed`, legacy v1_escrow at `settled`.
  const contractByRequest = new Map<string, { id: string; workflowVersion: string }>();
  if (rows.length > 0) {
    const contractRows = await db
      .select({ id: serviceContracts.id, requestId: serviceContracts.requestId, workflowVersion: serviceContracts.workflowVersion })
      .from(serviceContracts)
      .where(inArray(serviceContracts.requestId, rows.map((r) => r.request.id)));
    for (const c of contractRows) {
      if (c.requestId) contractByRequest.set(c.requestId, { id: c.id, workflowVersion: c.workflowVersion });
    }
  }
  return { matchMode: "all" as const, requests: rows.map((row) => {
    const r = row.request;
    const revealIdentity = r.userId === callerUser.user.id || isStaff;
    return {
      id: r.id,
      userId: revealIdentity ? r.userId : null,
      clientId: revealIdentity ? r.clientId : null,
      title: r.title,
      description: r.description,
      categoryId: r.categoryId,
      categoryName: row.categoryName,
      serviceId: r.serviceId,
      serviceName: row.serviceName,
      provinceId: r.provinceId,
      provinceName: row.provinceName,
      cityId: r.cityId,
      cityName: row.cityName,
      address: revealIdentity ? r.address : null,
      budgetMin: toNumber(r.budgetMin),
      budgetMax: toNumber(r.budgetMax),
      status: r.status,
      offerCount: countByRequest.get(r.id) ?? 0,
      isUrgent: r.isUrgent,
      attachments: r.attachments,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      preferredDate: r.preferredDate?.toISOString(),
      selectedSpecialistId: r.selectedSpecialistId ?? undefined,
      selectedOfferId: r.selectedOfferId ?? undefined,
      ...(revealIdentity && contractByRequest.has(r.id)
        ? { contractId: contractByRequest.get(r.id)!.id, workflowVersion: contractByRequest.get(r.id)!.workflowVersion }
        : {}),
    };
  }) };
}

// ─── Offer serialization ────────────────────────────────────────────────────

export interface OfferOutput {
  id: string;
  requestId: string;
  contractId?: string;
  contractCurrency?: string;
  /** Frozen contract amount (minor units) from the acceptance snapshot — display-only. */
  contractAmountMinor?: string;
  /** v1_escrow | v2_direct — present once the offer is accepted. */
  workflowVersion?: string;
  specialistId: string;
  specialistName: string;
  specialistRating?: number;
  price: number;
  estimatedDays: number | null;
  description: string | null;
  attachments: string[];
  status: string;
  createdAt: string;
  updatedAt: string;
  /** Joined request info (marketplace context for the offers page). */
  requestTitle: string | null;
  requestStatus: string | null;
  categoryName: string | null;
  /** Customer display name — only revealed once the offer is accepted. */
  clientName: string | null;
  /** M14.1 project timeline anchors. */
  requestCreatedAt: string | null;
  paymentPaidAt: string | null;
}

/** Statuses that mean a request is no longer open for new offers. */
const CLOSED_FOR_OFFERS = [
  "specialist_selected",
  "waiting_payment",
  "payment_confirmed",
  "contact_unlocked",
  "service_started",
  "service_completed",
  "customer_confirmed",
  "waiting_settlement",
  "settled",
  "disputed",
  "cancelled",
];

/**
 * Lazily marks a specialist's stale pending offers as `expired` when their
 * request has left the marketplace. Read-time derivation, persisted so the
 * status column stays truthful for every consumer.
 */
async function expireStaleOffersFor(profileId: string): Promise<void> {
  const stale = await db
    .select({ id: offers.id })
    .from(offers)
    .innerJoin(requests, eq(offers.requestId, requests.id))
    .where(
      and(
        eq(offers.specialistId, profileId),
        eq(offers.status, "pending"),
        inArray(requests.status, CLOSED_FOR_OFFERS as never[])
      )
    );
  for (const row of stale) {
    await db
      .update(offers)
      .set({ status: "expired", updatedAt: new Date() })
      .where(eq(offers.id, row.id));
  }
}

/** Fetches offers with specialist display joins, honoring caller scoping. */
export async function fetchOffersForCaller(
  callerUser: CallerUser,
  filters: { requestId?: string; specialistId?: string; status?: string } = {}
): Promise<{ offers: OfferOutput[] } | { error: string; message: string; status: number }> {
  const conditions = [];

  if (callerUser.user.role === "specialist") {
    const profile = await getSpecialistProfileForUser(callerUser.user.id);
    if (!profile) return { offers: [] };
    // A specialist may only ever view their own offers.
    if (filters.specialistId && filters.specialistId !== profile.id) {
      return { error: "FORBIDDEN", message: "دسترسی به پیشنهادهای سایر متخصصین مجاز نیست", status: 403 };
    }
    conditions.push(eq(offers.specialistId, profile.id));
    // Stale pending offers are expired lazily before the list is built.
    await expireStaleOffersFor(profile.id);
  } else if (callerUser.user.role === "client") {
    // Clients may only view offers on their own requests.
    if (!filters.requestId) return { offers: [] };
    const [request] = await db
      .select({ userId: requests.userId })
      .from(requests)
      .where(eq(requests.id, filters.requestId))
      .limit(1);
    if (!request || request.userId !== callerUser.user.id) {
      return { error: "FORBIDDEN", message: "دسترسی به پیشنهادهای این درخواست مجاز نیست", status: 403 };
    }
    conditions.push(eq(offers.requestId, filters.requestId));
  } else {
    if (filters.requestId) conditions.push(eq(offers.requestId, filters.requestId));
    if (filters.specialistId) conditions.push(eq(offers.specialistId, filters.specialistId));
  }
  if (filters.status) conditions.push(eq(offers.status, filters.status as never));

  const rows = await db
    .select({
      offer: offers,
      specialistFirstName: users.firstName,
      specialistLastName: users.lastName,
      specialistRating: specialistProfiles.rating,
      requestTitle: requests.title,
      requestStatus: requests.status,
      requestUserId: requests.userId,
      requestCreatedAt: requests.createdAt,
      paymentPaidAt: paidPayments.paidAt,
      categoryName: categories.name,
      clientFirstName: clientUsers.firstName,
      clientLastName: clientUsers.lastName,
    })
    .from(offers)
    .leftJoin(specialistProfiles, eq(offers.specialistId, specialistProfiles.id))
    .leftJoin(users, eq(specialistProfiles.userId, users.id))
    .leftJoin(requests, eq(offers.requestId, requests.id))
    .leftJoin(categories, eq(requests.categoryId, categories.id))
    .leftJoin(clientProfiles, eq(requests.clientId, clientProfiles.id))
    .leftJoin(clientUsers, eq(clientProfiles.userId, clientUsers.id))
    // First paid payment of the request (timeline anchor).
    .leftJoin(paidPayments, eq(paidPayments.requestId, requests.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(offers.createdAt));

  const acceptedRequestIds = [...new Set(rows.filter((row) => row.offer.status === "accepted").map((row) => row.offer.requestId))];
  const contractRows = acceptedRequestIds.length > 0
    ? await db.select({ id: serviceContracts.id, requestId: serviceContracts.requestId, currency: serviceContracts.currency, workflowVersion: serviceContracts.workflowVersion, amountMinor: serviceContracts.amountMinor })
        .from(serviceContracts).where(inArray(serviceContracts.requestId, acceptedRequestIds))
    : [];
  const contractByRequest = new Map(contractRows.map((row) => [row.requestId, row]));

  return {
    offers: rows.map((row) => {
      // The customer's identity is revealed only after acceptance (the
      // same moment chat/contact unlocks).
      const clientName =
        row.offer.status === "accepted"
          ? `${row.clientFirstName ?? ""} ${row.clientLastName ?? ""}`.trim() || null
          : null;
      return {
        id: row.offer.id,
        requestId: row.offer.requestId,
        ...(row.offer.status === "accepted" && contractByRequest.has(row.offer.requestId)
          ? { contractId: contractByRequest.get(row.offer.requestId)!.id, contractCurrency: contractByRequest.get(row.offer.requestId)!.currency, contractAmountMinor: String(contractByRequest.get(row.offer.requestId)!.amountMinor), workflowVersion: contractByRequest.get(row.offer.requestId)!.workflowVersion }
          : {}),
        specialistId: row.offer.specialistId,
        specialistName:
          `${row.specialistFirstName ?? ""} ${row.specialistLastName ?? ""}`.trim() || "متخصص",
        specialistRating: row.specialistRating == null ? undefined : Number(row.specialistRating),
        price: Number(row.offer.price),
        estimatedDays: row.offer.estimatedDays,
        description: row.offer.description,
        attachments: row.offer.attachments ?? [],
        status: row.offer.status,
        createdAt: row.offer.createdAt.toISOString(),
        updatedAt: row.offer.updatedAt.toISOString(),
        requestTitle: row.requestTitle,
        requestStatus: row.requestStatus,
        categoryName: row.categoryName,
        clientName,
        requestCreatedAt: row.requestCreatedAt?.toISOString() ?? null,
        paymentPaidAt: row.paymentPaidAt?.toISOString() ?? null,
      };
    }),
  };
}

// ─── Client profile ensure (for request creation by new users) ──────────────

export async function ensureClientProfile(userId: string): Promise<string> {
  const [existing] = await db
    .select({ id: clientProfiles.id })
    .from(clientProfiles)
    .where(eq(clientProfiles.userId, userId))
    .limit(1);
  if (existing) return existing.id;
  const id = `cli_${userId}`;
  // Drizzle 0.45 lists every table column on INSERT; `client_profiles` only
  // grants the runtime role the columns this helper owns. Use an explicit
  // two-column insert so the generated `default` placeholders cannot trip the
  // column-level grant boundary.
  await db.execute(sql`
    insert into client_profiles (id, user_id)
    values (${id}, ${userId})
    on conflict do nothing
  `);
  return id;
}
