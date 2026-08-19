import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { requests, categories } from "@/db/schema";
import { analyticsService } from "@/core/services/analyticsService";
import {
  ensureClientProfile,
  fetchRequestsForCaller,
  requireCallerUser,
} from "../_lib/slice";

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const url = new URL(req.url);
  const result = await fetchRequestsForCaller(auth.callerUser, {
    status: url.searchParams.get("status") ?? undefined,
    categoryId: url.searchParams.get("categoryId") ?? undefined,
    search: url.searchParams.get("search") ?? undefined,
    provinceId: url.searchParams.get("provinceId") ?? undefined,
    cityId: url.searchParams.get("cityId") ?? undefined,
    budgetMin: url.searchParams.get("budgetMin") ?? undefined,
    budgetMax: url.searchParams.get("budgetMax") ?? undefined,
    isUrgent: url.searchParams.get("isUrgent") ?? undefined,
    noOffersOnly: url.searchParams.get("noOffersOnly") ?? undefined,
    requiredTime: url.searchParams.get("requiredTime") ?? undefined,
    recommended: url.searchParams.get("recommended") ?? undefined,
    newOnly: url.searchParams.get("newOnly") ?? undefined,
  });

  return NextResponse.json({
    success: true,
    data: { requests: result, total: result.length },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  // Role guard (M14 hardening): only customers (and platform admins) may
  // create service requests. Specialists and internal staff are blocked at
  // the API boundary — frontend hiding is never sufficient.
  if (!["client", "admin", "super_admin"].includes(auth.callerUser.user.role)) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "فقط مشتریان می‌توانند درخواست خدمات ثبت کنند" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();

    if (!body.title || !String(body.title).trim()) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "عنوان درخواست الزامی است" },
        { status: 400 }
      );
    }
    if (!body.description || !String(body.description).trim()) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "توضیحات درخواست الزامی است" },
        { status: 400 }
      );
    }
    if (!body.categoryId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "دسته‌بندی درخواست الزامی است" },
        { status: 400 }
      );
    }

    // Category must exist (slug id) — FK violation otherwise.
    const [category] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, String(body.categoryId)))
      .limit(1);
    if (!category) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "دسته‌بندی انتخاب‌شده معتبر نیست" },
        { status: 400 }
      );
    }

    // Ownership comes from the session — a client-supplied userId/clientId
    // is never trusted. Only a whitelist of request fields is persisted.
    const clientId = await ensureClientProfile(auth.callerUser.user.id);

    // Optional attachments (M14.1): URLs produced by the global upload
    // pipeline — the raw files never reach this endpoint. Only safe
    // locations are accepted, max 10 items.
    const attachments = Array.isArray(body.attachments)
      ? body.attachments
          .map((a: unknown) => String(a).trim())
          .filter(
            (a: string) =>
              a.startsWith("/mock-storage/") ||
              a.startsWith("https://") ||
              a.startsWith("http://")
          )
          .slice(0, 10)
      : [];

    const newRequest = {
      id: `req_${Date.now()}`,
      clientId,
      userId: auth.callerUser.user.id,
      title: String(body.title).trim(),
      description: String(body.description).trim(),
      categoryId: String(body.categoryId),
      ...(body.serviceId ? { serviceId: String(body.serviceId) } : {}),
      ...(body.provinceId ? { provinceId: String(body.provinceId) } : {}),
      ...(body.cityId ? { cityId: String(body.cityId) } : {}),
      ...(body.address ? { address: String(body.address) } : {}),
      ...(body.budgetMin ? { budgetMin: String(body.budgetMin) } : {}),
      ...(body.budgetMax ? { budgetMax: String(body.budgetMax) } : {}),
      ...(body.isUrgent ? { isUrgent: Boolean(body.isUrgent) } : {}),
      attachments,
      // Published straight away so the request is actually visible in the
      // marketplace. It used to be stored as "created" and published by a
      // second, best-effort client call — when that call failed the client was
      // told "منتشر شد" while the request stayed invisible to specialists
      // forever. Publishing is part of creation now (one atomic write).
      status: "waiting_for_offers" as const,
      offerCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const [inserted] = await db.insert(requests).values(newRequest).returning();

    analyticsService.trackRequestCreated(inserted.id, inserted.categoryId);

    return NextResponse.json({
      success: true,
      message: "درخواست با موفقیت ثبت شد",
      data: inserted,
    });
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات درخواست معتبر نیست" },
      { status: 400 }
    );
  }
}
