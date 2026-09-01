import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { bookingSettings, availabilityRules, availabilityExceptions, bookings, serviceBookingConfigs } from "@/db/schema";
import { eq, and, gte, lte } from "drizzle-orm";
import { generateAvailableSlots, getNextAvailableSlot } from "@/core/booking/availabilityEngine";

// ─── PUBLIC AVAILABILITY — CUSTOMER VIEW ──────────────────────────────────
// GET /api/specialists/[id]/availability?from=YYYY-MM-DD&to=YYYY-MM-DD&serviceId=...

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const specialistId = id;
  const url = new URL(req.url);
  const from = url.searchParams.get("from") || new Date().toISOString().slice(0,10);
  const to = url.searchParams.get("to") || (() => { const d = new Date(); d.setDate(d.getDate()+7); return d.toISOString().slice(0,10); })();
  const serviceId = url.searchParams.get("serviceId");

  // Check booking enabled
  const [settings] = await db.select().from(bookingSettings).where(eq(bookingSettings.specialistId, specialistId)).limit(1);
  if (!settings || !settings.isBookingEnabled) {
    return NextResponse.json({ success: true, data: { isBookingEnabled: false, slots: [], nextAvailable: null }, message: "رزرو آنلاین برای این متخصص فعال نیست" });
  }

  // Check service booking config if serviceId provided
  if (serviceId) {
    const [config] = await db.select().from(serviceBookingConfigs)
      .where(and(eq(serviceBookingConfigs.specialistId, specialistId), eq(serviceBookingConfigs.serviceId, serviceId)))
      .limit(1);
    if (config && config.bookingType === "no_booking") {
      return NextResponse.json({ success: true, data: { isBookingEnabled: true, bookingType: "no_booking", slots: [], nextAvailable: null }, message: "این خدمت قابل رزرو مستقیم نیست" });
    }
  }

  const rules = await db.select().from(availabilityRules).where(eq(availabilityRules.specialistId, specialistId));
  const exceptions = await db.select().from(availabilityExceptions).where(eq(availabilityExceptions.specialistId, specialistId));
  const existing = await db.select({
    bookingDate: bookings.bookingDate,
    startTime: bookings.startTime,
    endTime: bookings.endTime,
    status: bookings.status,
  }).from(bookings)
    .where(and(
      eq(bookings.specialistId, specialistId),
      gte(bookings.bookingDate, from as any),
      lte(bookings.bookingDate, to as any)
    ));

  // P8: active leases make the slot unavailable to everyone on the public
  // calendar (the reserving client's own UI keeps its selection locally).
  const { getActiveReservationsForSpecialist } = await import("@/core/booking/slotReservation");
  const activeLeases = await getActiveReservationsForSpecialist(specialistId);

  const slots = generateAvailableSlots({
    settings: {
      isBookingEnabled: settings.isBookingEnabled,
      workingDays: settings.workingDays as string[],
      startTime: settings.startTime,
      endTime: settings.endTime,
      slotDurationMinutes: settings.slotDurationMinutes,
      breakDurationMinutes: settings.breakDurationMinutes,
      bufferMinutes: settings.bufferMinutes,
      dailyCapacity: settings.dailyCapacity,
      minAdvanceHours: settings.minAdvanceHours,
      maxAdvanceDays: settings.maxAdvanceDays,
      timezone: (settings.timezone as string) || "Asia/Tehran",
    },
    rules: rules.map(r => ({ dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isActive: r.isActive })),
    exceptions: exceptions.map(e => ({ exceptionDate: e.exceptionDate as any, isClosed: e.isClosed, customStart: e.customStart, customEnd: e.customEnd, reason: e.reason })),
    existingBookings: existing.map(b => ({ bookingDate: b.bookingDate as any, startTime: b.startTime, endTime: b.endTime, status: b.status })),
    activeReservations: activeLeases.map((r) => ({ bookingDate: r.bookingDate, startTime: r.startTime })),
    fromDate: from,
    toDate: to,
  });

  const nextAvailable = getNextAvailableSlot(slots.filter(s => s.isAvailable));

  return NextResponse.json({
    success: true,
    data: {
      isBookingEnabled: true,
      bookingType: serviceId ? undefined : undefined,
      slots: slots.filter(s => s.isAvailable).slice(0, 50), // limit to 50 for performance
      allSlots: slots, // includes unavailable with reason (for debug)
      nextAvailable,
      settings: {
        slotDurationMinutes: settings.slotDurationMinutes,
        dailyCapacity: settings.dailyCapacity,
      }
    }
  });
}
