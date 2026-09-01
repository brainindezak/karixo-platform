import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { bookingSettings, specialistBookingStats } from "@/db/schema";
import { eq } from "drizzle-orm";
import { requireCallerUser, getSpecialistProfileForUser } from "../../../_lib/slice";

// ─── SPECIALIST BOOKING SETTINGS — LEVEL 1 ────────────────────────────────
// Manages if specialist accepts online booking and global working hours.

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "مخصوص متخصصین" }, { status: 403 });
  }
  const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
  if (!profile) {
    return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل متخصص یافت نشد" }, { status: 404 });
  }

  const [settings] = await db.select().from(bookingSettings).where(eq(bookingSettings.specialistId, profile.id)).limit(1);
  return NextResponse.json({
    success: true,
    data: settings || {
      specialistId: profile.id,
      isBookingEnabled: false,
      workingDays: ["saturday","sunday","monday","tuesday","wednesday"],
      startTime: "09:00",
      endTime: "18:00",
      slotDurationMinutes: 60,
      breakDurationMinutes: 0,
      bufferMinutes: 15,
      dailyCapacity: 8,
      minAdvanceHours: 12,
      maxAdvanceDays: 30,
      timezone: "Asia/Tehran",
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "مخصوص متخصصین" }, { status: 403 });
  }
  const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
  if (!profile) {
    return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل متخصص یافت نشد" }, { status: 404 });
  }

  // Check if booking disabled due to No Show policy
  const [stats] = await db.select().from(specialistBookingStats).where(eq(specialistBookingStats.specialistId, profile.id)).limit(1);
  if (stats?.isBookingDisabled) {
    return NextResponse.json({ error: "BOOKING_DISABLED_BY_SYSTEM", message: `رزرو شما به دلیل ${stats.limitedReason || "No Show مکرر"} غیرفعال شده است — با پشتیبانی تماس بگیرید` }, { status: 403 });
  }

  // Phase 1: Specialist Booking Permission System
  const { getSpecialistPermissionLevel } = await import("@/core/booking/permissionSystem");
  const permission = getSpecialistPermissionLevel({
    verificationStatus: profile.verificationStatus,
    trustScore: Number(profile.trustScore || 0),
    completedJobs: profile.completedJobs || 0,
    totalReviews: profile.totalReviews || 0,
    rating: Number(profile.rating || 0),
    responseTimeMinutes: profile.responseTimeMinutes,
    noShowCount: stats?.noShowCount || 0,
    cancelledBySpecialist: stats?.cancelledBySpecialist || 0,
    isAvailable: profile.isAvailable,
    profileCompletionScore: 70, // TODO: calculate from bio, avatar, etc
  });

  const body = await req.json().catch(() => ({}));
  const {
    isBookingEnabled,
    workingDays,
    startTime,
    endTime,
    slotDurationMinutes,
    breakDurationMinutes,
    bufferMinutes,
    dailyCapacity,
    minAdvanceHours,
    maxAdvanceDays,
    timezone,
  } = body;

  // Basic validation
  if (typeof isBookingEnabled !== "boolean") {
    return NextResponse.json({ error: "VALIDATION", message: "isBookingEnabled باید boolean باشد" }, { status: 400 });
  }

  // P8: timezone must be a valid IANA name (Intl throws on unknown zones).
  let timezoneValue = "Asia/Tehran";
  if (timezone !== undefined) {
    if (typeof timezone !== "string") {
      return NextResponse.json({ error: "VALIDATION", message: "timezone باید نام منطقه زمانی IANA باشد" }, { status: 400 });
    }
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: timezone });
      timezoneValue = timezone;
    } catch {
      return NextResponse.json({ error: "VALIDATION", message: "منطقه زمانی نامعتبر است — نام IANA وارد کنید (مثلاً Asia/Tehran)" }, { status: 400 });
    }
  }

  // Permission check: New specialist cannot enable booking
  if (isBookingEnabled && permission.level === "new") {
    return NextResponse.json({
      error: "PERMISSION_DENIED",
      message: permission.reason || "متخصص جدید نمی‌تواند رزرو مستقیم فعال کند — ابتدا احراز هویت و Trust Score",
      permission,
    }, { status: 403 });
  }

  const data = {
    specialistId: profile.id,
    isBookingEnabled,
    workingDays: Array.isArray(workingDays) ? workingDays : ["saturday","sunday","monday","tuesday","wednesday"],
    startTime: typeof startTime === "string" ? startTime : "09:00",
    endTime: typeof endTime === "string" ? endTime : "18:00",
    slotDurationMinutes: Number.isFinite(slotDurationMinutes) ? Number(slotDurationMinutes) : 60,
    breakDurationMinutes: Number.isFinite(breakDurationMinutes) ? Number(breakDurationMinutes) : 0,
    bufferMinutes: Number.isFinite(bufferMinutes) ? Number(bufferMinutes) : 15,
    dailyCapacity: Number.isFinite(dailyCapacity) ? Number(dailyCapacity) : 8,
    minAdvanceHours: Number.isFinite(minAdvanceHours) ? Number(minAdvanceHours) : 12,
    maxAdvanceDays: Number.isFinite(maxAdvanceDays) ? Number(maxAdvanceDays) : 30,
    timezone: timezoneValue,
    updatedAt: new Date(),
  };

  const existing = await db.select().from(bookingSettings).where(eq(bookingSettings.specialistId, profile.id)).limit(1);
  let result;
  if (existing.length > 0) {
    const [updated] = await db.update(bookingSettings).set(data).where(eq(bookingSettings.specialistId, profile.id)).returning();
    result = updated;
  } else {
    const [inserted] = await db.insert(bookingSettings).values({ ...data, id: undefined } as any).returning();
    // If returning fails due to id generation, fetch again
    if (!inserted) {
      const [fetched] = await db.select().from(bookingSettings).where(eq(bookingSettings.specialistId, profile.id)).limit(1);
      result = fetched;
    } else {
      result = inserted;
    }
  }

  return NextResponse.json({ success: true, data: result, message: "تنظیمات رزرو ذخیره شد" });
}

export async function PUT(req: NextRequest) {
  return POST(req);
}
