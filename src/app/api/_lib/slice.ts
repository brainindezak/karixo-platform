// ─── KARIXO REQUEST/OFFER DB SLICE HELPERS ────────────────────────────────
// Shared query + serialization layer for the PostgreSQL-backed Request/Offer
// vertical slice. Every helper here is identity-safe:
//   - the caller is resolved against the `users` table (never client input)
//   - specialist identity comes from `specialist_profiles` (never client input)
//   - API output is serialized to the exact contract the UI consumes
//     (decimal → number, timestamps → ISO strings, joined names, offerCount)

import { NextRequest, NextResponse } from "next/server";
import { and, count, desc, eq, ilike, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  clientProfiles,
  specialistProfiles,
  requests,
  offers,
  categories,
  provinces,
  cities,
  services,
} from "@/db/schema";
import { getCaller, type Caller } from "./session";

// ─── Caller resolution (DB-authoritative) ───────────────────────────────────

export interface CallerUser {
  caller: Caller;
  user: typeof users.$inferSelect;
}

/** Resolves the session caller against the users table. 401 when absent. */
export async function requireCallerUser(
  req: NextRequest
): Promise<{ ok: true; callerUser: CallerUser } | { ok: false; res: NextResponse }> {
  const caller = await getCaller(req);
  if (!caller) {
    return {
      ok: false,
      res: NextResponse.json(
        { error: "UNAUTHORIZED", message: "لطفا وارد شوید" },
        { status: 401 }
      ),
    };
  }

  const [user] = await db.select().from(users).where(eq(users.id, caller.id)).limit(1);
  if (!user) {
    return {
      ok: false,
      res: NextResponse.json(
        { error: "UNAUTHORIZED", message: "کاربر در پایگاه داده یافت نشد" },
        { status: 401 }
      ),
    };
  }

  return { ok: true, callerUser: { caller: { id: user.id, role: user.role }, user } };
}

/** Specialist profile bound to a user account (or null). */
export async function getSpecialistProfileForUser(
  userId: string
): Promise<(typeof specialistProfiles.$inferSelect) | null> {
  const [profile] = await db
    .select()
    .from(specialistProfiles)
    .where(eq(specialistProfiles.userId, userId))
    .limit(1);
  return profile ?? null;
}

// ─── Request serialization ──────────────────────────────────────────────────

export interface RequestOutput {
  id: string;
  userId: string;
  clientId: string;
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

/**
 * Fetches a single request with all display joins and returns it in the
 * exact API shape the UI consumes.
 */
export async function fetchRequestDetail(id: string): Promise<RequestOutput | null> {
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
  if (!row) return null;

  const r = row.request;
  const [offerCountRow] = await db
    .select({ value: count() })
    .from(offers)
    .where(eq(offers.requestId, r.id));

  let selectedOffer: RequestOutput["selectedOffer"];
  if (r.selectedOfferId) {
    const [offer] = await db
      .select({
        offer: offers,
        specialistFirstName: users.firstName,
        specialistLastName: users.lastName,
        specialistPhone: users.phone,
        specialistRating: specialistProfiles.rating,
      })
      .from(offers)
      .leftJoin(specialistProfiles, eq(offers.specialistId, specialistProfiles.id))
      .leftJoin(users, eq(specialistProfiles.userId, users.id))
      .where(eq(offers.id, r.selectedOfferId))
      .limit(1);
    if (offer) {
      selectedOffer = {
        id: offer.offer.id,
        price: Number(offer.offer.price),
        estimatedDays: offer.offer.estimatedDays,
        specialistName: `${offer.specialistFirstName ?? ""} ${offer.specialistLastName ?? ""}`.trim() || "متخصص",
        specialistPhone: offer.specialistPhone,
        specialistRating: offer.specialistRating == null ? undefined : Number(offer.specialistRating),
      };
    }
  }

  const output: RequestOutput = {
    id: r.id,
    userId: r.userId,
    clientId: r.clientId,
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
    address: r.address,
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
    selectedOffer,
  };
  return output;
}

/** Requests the current user is allowed to see (client: own; else marketplace). */
export async function fetchRequestsForCaller(
  callerUser: CallerUser,
  filters: { status?: string; categoryId?: string; search?: string } = {}
): Promise<RequestOutput[]> {
  const conditions = [];
  if (callerUser.user.role === "client") {
    conditions.push(eq(requests.userId, callerUser.user.id));
  }
  if (filters.status) conditions.push(eq(requests.status, filters.status as never));
  if (filters.categoryId) conditions.push(eq(requests.categoryId, filters.categoryId));
  if (filters.search) {
    conditions.push(
      sql`(${requests.title} ilike ${`%${filters.search}%`} or ${requests.description} ilike ${`%${filters.search}%`})`
    );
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

  return rows.map((row) => {
    const r = row.request;
    return {
      id: r.id,
      userId: r.userId,
      clientId: r.clientId,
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
      address: r.address,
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
    };
  });
}

// ─── Offer serialization ────────────────────────────────────────────────────

export interface OfferOutput {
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

/** Fetches offers with specialist display joins, honoring caller scoping. */
export async function fetchOffersForCaller(
  callerUser: CallerUser,
  filters: { requestId?: string; specialistId?: string } = {}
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

  const rows = await db
    .select({
      offer: offers,
      specialistFirstName: users.firstName,
      specialistLastName: users.lastName,
      specialistRating: specialistProfiles.rating,
    })
    .from(offers)
    .leftJoin(specialistProfiles, eq(offers.specialistId, specialistProfiles.id))
    .leftJoin(users, eq(specialistProfiles.userId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(offers.createdAt));

  return {
    offers: rows.map((row) => ({
      id: row.offer.id,
      requestId: row.offer.requestId,
      specialistId: row.offer.specialistId,
      specialistName:
        `${row.specialistFirstName ?? ""} ${row.specialistLastName ?? ""}`.trim() || "متخصص",
      specialistRating: row.specialistRating == null ? undefined : Number(row.specialistRating),
      price: Number(row.offer.price),
      estimatedDays: row.offer.estimatedDays,
      description: row.offer.description,
      status: row.offer.status,
      createdAt: row.offer.createdAt.toISOString(),
    })),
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
  await db.insert(clientProfiles).values({ id, userId }).onConflictDoNothing();
  return id;
}
