import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { serviceBookingConfigs } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { requireCallerUser, getSpecialistProfileForUser } from "../../../_lib/slice";

// ─── SERVICE BOOKING CONFIGS — LEVEL 2 ────────────────────────────────────
// Per-service booking type: direct, approval_required, no_booking

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "مخصوص متخصصین" }, { status: 403 });
  }
  const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
  if (!profile) return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل یافت نشد" }, { status: 404 });

  const configs = await db.select().from(serviceBookingConfigs).where(eq(serviceBookingConfigs.specialistId, profile.id));
  return NextResponse.json({ success: true, data: configs });
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "مخصوص متخصصین" }, { status: 403 });
  }
  const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
  if (!profile) return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل یافت نشد" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const { serviceId, bookingType, durationMinutes, priceOverride, isActive } = body;

  if (!serviceId || typeof serviceId !== "string") {
    return NextResponse.json({ error: "VALIDATION", message: "serviceId الزامی است" }, { status: 400 });
  }
  const validTypes = ["direct", "approval_required", "no_booking"];
  if (!validTypes.includes(bookingType)) {
    return NextResponse.json({ error: "VALIDATION", message: "bookingType نامعتبر است" }, { status: 400 });
  }

  // Upsert
  const existing = await db.select().from(serviceBookingConfigs).where(and(eq(serviceBookingConfigs.specialistId, profile.id), eq(serviceBookingConfigs.serviceId, serviceId))).limit(1);
  if (existing.length > 0) {
    const [updated] = await db.update(serviceBookingConfigs).set({
      bookingType,
      durationMinutes: durationMinutes ? Number(durationMinutes) : null,
      priceOverride: priceOverride ? String(priceOverride) : null,
      isActive: typeof isActive === "boolean" ? isActive : true,
      updatedAt: new Date(),
    } as any).where(eq(serviceBookingConfigs.id, existing[0].id)).returning();
    return NextResponse.json({ success: true, data: updated, message: "تنظیمات خدمت به‌روزرسانی شد" });
  } else {
    const [inserted] = await db.insert(serviceBookingConfigs).values({
      specialistId: profile.id,
      serviceId,
      bookingType,
      durationMinutes: durationMinutes ? Number(durationMinutes) : null,
      priceOverride: priceOverride ? String(priceOverride) : null,
      isActive: typeof isActive === "boolean" ? isActive : true,
    } as any).returning();
    return NextResponse.json({ success: true, data: inserted, message: "تنظیمات خدمت ایجاد شد" });
  }
}

export async function PUT(req: NextRequest) {
  return POST(req);
}
