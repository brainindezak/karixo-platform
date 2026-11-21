import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { bookings, bookingEvents, specialistBookingStats, systemSettings } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { requireCallerUser, getSpecialistProfileForUser } from "../../_lib/slice";
import { requireCapability } from "../../_lib/capability";
import { transitionBooking, BookingAction } from "@/core/booking/bookingStateMachine";
import { bookingPaymentBoundary } from "@/core/booking/booking-payment-boundary";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const [booking] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
  if (!booking) return NextResponse.json({ error: "NOT_FOUND", message: "رزرو یافت نشد" }, { status: 404 });

  if (auth.callerUser.user.role === "client" && booking.userId !== auth.callerUser.user.id) {
    return NextResponse.json({ error: "FORBIDDEN", message: "دسترسی غیرمجاز" }, { status: 403 });
  }
  if (auth.callerUser.user.role === "specialist") {
    const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
    if (!profile || profile.id !== booking.specialistId) {
      return NextResponse.json({ error: "FORBIDDEN", message: "دسترسی غیرمجاز" }, { status: 403 });
    }
  }
  if (
    auth.callerUser.user.role !== "client" &&
    auth.callerUser.user.role !== "specialist" &&
    !["admin", "super_admin", "moderator", "support_agent", "financial_manager"].includes(
      auth.callerUser.user.role
    )
  ) {
    return NextResponse.json({ error: "FORBIDDEN", message: "دسترسی غیرمجاز" }, { status: 403 });
  }

  const events = await db.select().from(bookingEvents).where(eq(bookingEvents.bookingId, id)).orderBy(bookingEvents.createdAt as any);
  return NextResponse.json({ success: true, data: { booking, events } });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const [booking] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
  if (!booking) return NextResponse.json({ error: "NOT_FOUND", message: "رزرو یافت نشد" }, { status: 404 });

  const callerRole = auth.callerUser.user.role;
  if (callerRole === "client" && booking.userId !== auth.callerUser.user.id) {
    return NextResponse.json({ error: "FORBIDDEN", message: "دسترسی غیرمجاز" }, { status: 403 });
  }
  if (callerRole === "specialist") {
    const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
    if (!profile || profile.id !== booking.specialistId) {
      return NextResponse.json({ error: "FORBIDDEN", message: "دسترسی غیرمجاز" }, { status: 403 });
    }
    // §I.3.4 (fixes F-13): the capability is re-resolved at ACTION time, never
    // cached from the page load that rendered the button. Ownership alone used
    // to be the whole check here, so a specialist suspended mid-project could
    // still `start_service` / `complete_service` — and completing a job is what
    // releases escrow. `jobs` re-runs identity + per-service eligibility on
    // every transition.
    const capGate = await requireCapability(auth.callerUser, "jobs");
    if (!capGate.ok) return capGate.res;
  }
  if (
    callerRole !== "client" &&
    callerRole !== "specialist" &&
    !["admin", "super_admin", "moderator", "support_agent", "financial_manager"].includes(callerRole)
  ) {
    return NextResponse.json({ error: "FORBIDDEN", message: "دسترسی غیرمجاز" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const { action, reason, location, qrCode } = (body ?? {}) as { action: BookingAction; reason?: string; location?: { lat: number; lng: number }; qrCode?: string };

  if (typeof action !== "string" || !action) {
    return NextResponse.json({ error: "VALIDATION", message: "action الزامی است" }, { status: 400 });
  }

  if ((reason != null && typeof reason !== "string") || (qrCode != null && typeof qrCode !== "string") ||
      (location != null && (!Number.isFinite(location.lat) || !Number.isFinite(location.lng) ||
        Math.abs(location.lat) > 90 || Math.abs(location.lng) > 180))) {
    return NextResponse.json({ error: "VALIDATION", message: "اطلاعات عملیات نامعتبر است" }, { status: 400 });
  }

  const moneyBoundary = bookingPaymentBoundary(action, booking);
  if (moneyBoundary) return NextResponse.json({
    error: moneyBoundary, message: "این عملیات به مسیر مالی جداگانه و بررسی پرداخت نیاز دارد",
  }, { status: 409 });

  const role = auth.callerUser.user.role as any;

  // Security: Prevent fake completion without service start
  if (action === "complete_service" && booking.status !== "in_progress") {
    return NextResponse.json({ error: "INVALID_STATE", message: "برای تکمیل، ابتدا باید خدمت آغاز شده باشد (Proof of Service)" }, { status: 400 });
  }

  const result = transitionBooking(booking.status as any, action, role);
  if (!result.allowed) {
    return NextResponse.json({ error: "TRANSITION_NOT_ALLOWED", message: result.message }, { status: 400 });
  }

  // Build updates with secure escrow logic
  const updates: any = {
    status: result.nextStatus,
    updatedAt: new Date(),
  };

  if (action === "approve") updates.confirmedAt = new Date();
  if (result.nextStatus === "completed") updates.completedAt = new Date();

  // Phase 2: Secure Escrow — when specialist marks completed, go to waiting_confirmation with deadline
  if (action === "complete_service" && result.nextStatus === "waiting_confirmation") {
    // Get safety window from system settings (default 24h)
    let safetyHours = 24;
    try {
      const [setting] = await db.select().from(systemSettings).where(eq(systemSettings.key, "booking.auto_release_hours")).limit(1);
      if (setting) {
        const val = setting.value as any;
        safetyHours = typeof val === "number" ? val : parseInt(val) || 24;
      }
    } catch {}
    const now = new Date();
    const deadline = new Date(now.getTime() + safetyHours * 60 * 60 * 1000);
    updates.confirmationDeadline = deadline;
    updates.autoReleaseAt = deadline;
    updates.completedAt = now;
  }

  if (result.nextStatus === "customer_confirmed") {
    updates.customerConfirmedAt = new Date();
  }

  if (result.nextStatus === "cancelled") {
    updates.cancelledAt = new Date();
    updates.cancellationReason = reason || null;
  }

  // Phase 3: Proof of Service — check_in
  if (action === "check_in") {
    updates.checkInAt = new Date();
    if (location) updates.checkInLocation = location;
    if (qrCode) updates.qrCode = qrCode;
    // check_in does not change status, but we log the event
    updates.status = booking.status; // keep same
  }

  // The status change, its audit event and the reliability stats are one unit
  // of work, and the whole thing is guarded against concurrent transitions.
  //
  // The booking was read at the top of this handler without a lock, so two
  // simultaneous PATCHes could both see "confirmed" and both be allowed
  // through the state machine -- cancelling and completing the same booking,
  // each writing one stats increment. The UPDATE below is therefore a
  // compare-and-swap: it only matches while the row still holds the status we
  // validated against. If another request won the race it matches nothing and
  // we report 409 instead of silently applying a transition from stale state.
  const txResult = await db.transaction(async (tx) => {
  const [updated] = await tx
    .update(bookings)
    .set(updates)
    .where(and(eq(bookings.id, id), eq(bookings.status, booking.status as any),
      eq(bookings.isPaid, booking.isPaid), eq(bookings.depositPaid, booking.depositPaid),
      eq(bookings.isDepositRequired, booking.isDepositRequired),
      sql`${bookings.paymentId} IS NOT DISTINCT FROM ${booking.paymentId}`,
      sql`${bookings.transactionId} IS NOT DISTINCT FROM ${booking.transactionId}::uuid`,
      sql`${bookings.escrowId} IS NOT DISTINCT FROM ${booking.escrowId}::uuid`,
      sql`${bookings.requestId} IS NOT DISTINCT FROM ${booking.requestId}`,
      sql`${bookings.offerId} IS NOT DISTINCT FROM ${booking.offerId}`,
      eq(bookings.depositAmount, booking.depositAmount),
    ))
    .returning();
  if (!updated) return { conflict: true as const };

  // Event log — mandatory
  await tx.insert(bookingEvents).values({
    bookingId: id,
    actorId: auth.callerUser.user.id,
    actorRole: role,
    fromStatus: booking.status as any,
    toStatus: updated.status,
    action,
    description: result.message,
    metadata: {
      reason,
      location,
      qrCode,
      confirmationDeadline: updates.confirmationDeadline,
      autoReleaseAt: updates.autoReleaseAt,
      ip: req.headers.get("x-forwarded-for") || null,
    },
  } as any);

  // Update reliability stats. Locked with FOR UPDATE because the score below
  // is derived from the counters -- a plain read-modify-write would let a
  // concurrent transition overwrite both the counters and the score.
  const [stats] = await tx
    .select()
    .from(specialistBookingStats)
    .where(eq(specialistBookingStats.specialistId, booking.specialistId))
    .for("update")
    .limit(1);

  if (stats) {
    let statsUpdate: any = { updatedAt: new Date() };
    if (result.nextStatus === "completed" || result.nextStatus === "waiting_confirmation") {
      // completed by specialist counts as completed for now, but final settlement needs customer confirmation
      // We increment completed only after customer confirmed
    }
    if (result.nextStatus === "customer_confirmed") {
      statsUpdate.completedBookings = stats.completedBookings + 1;
      statsUpdate.activeBookingsCount = Math.max(0, stats.activeBookingsCount - 1);
    }
    if (result.nextStatus === "cancelled") {
      const isSpecialistCancel = action === "cancel_by_specialist";
      statsUpdate.cancelledBySpecialist = isSpecialistCancel ? stats.cancelledBySpecialist + 1 : stats.cancelledBySpecialist;
      statsUpdate.cancelledByClient = !isSpecialistCancel ? stats.cancelledByClient + 1 : stats.cancelledByClient;
      statsUpdate.activeBookingsCount = Math.max(0, stats.activeBookingsCount - 1);
    }
    if (result.nextStatus === "no_show") {
      statsUpdate.noShowCount = stats.noShowCount + 1;
      statsUpdate.lastNoShowAt = new Date();
      statsUpdate.activeBookingsCount = Math.max(0, stats.activeBookingsCount - 1);
      // Phase 8 No Show System: 1 warning, 3 limited, 5 disable
      const newNoShowCount = stats.noShowCount + 1;
      if (newNoShowCount >= 5) {
        statsUpdate.isBookingDisabled = true;
        statsUpdate.isBookingLimited = true;
        statsUpdate.limitedReason = "5 No Show — رزرو غیرفعال شد";
      } else if (newNoShowCount >= 3) {
        statsUpdate.isBookingLimited = true;
        statsUpdate.limitedReason = "3 No Show — ظرفیت محدود شد";
      }
    }
    if (result.nextStatus === "disputed") {
      statsUpdate.disputeCount = (stats.disputeCount || 0) + 1;
    }
    if (action === "start_service") {
      // Check delay: if start is after scheduled time
      try {
        const scheduled = new Date(`${booking.bookingDate}T${booking.startTime}:00`);
        const now = new Date();
        if (now.getTime() - scheduled.getTime() > 15 * 60 * 1000) {
          statsUpdate.delayedStartCount = (stats.delayedStartCount || 0) + 1;
        }
      } catch {}
    }
    // Recalculate reliability score
    const total = stats.totalBookings || 1;
    const completed = statsUpdate.completedBookings ?? stats.completedBookings;
    const cancelledBySpec = statsUpdate.cancelledBySpecialist ?? stats.cancelledBySpecialist;
    const noShow = statsUpdate.noShowCount ?? stats.noShowCount;
    const avgResponse = stats.avgResponseMinutes || 30;
    const completionRate = Math.round((completed / total) * 100);
    const onTimeRate = Math.max(0, 100 - ((cancelledBySpec + noShow) / total) * 100);
    let responseRate = 100;
    if (avgResponse > 15) responseRate = 90;
    if (avgResponse > 30) responseRate = 75;
    if (avgResponse > 60) responseRate = 50;
    if (avgResponse > 120) responseRate = 25;
    const reliability = Math.round(0.4 * completionRate + 0.3 * onTimeRate + 0.2 * responseRate + 0.1 * (100 - noShow * 2));
    statsUpdate.bookingReliabilityScore = Math.min(100, Math.max(0, reliability));
    // Trust level
    if (reliability >= 90) statsUpdate.trustLevel = "trusted";
    else if (reliability >= 75) statsUpdate.trustLevel = "reliable";
    else if (reliability >= 50) statsUpdate.trustLevel = "normal";
    else statsUpdate.trustLevel = "limited";

    if (Object.keys(statsUpdate).length > 1) {
      await tx.update(specialistBookingStats).set(statsUpdate).where(eq(specialistBookingStats.specialistId, booking.specialistId));
    }
  }

  return { conflict: false as const, updated };
  });

  if (txResult.conflict) {
    return NextResponse.json(
      { error: "CONFLICT", message: "وضعیت این رزرو همزمان توسط کاربر دیگری تغییر کرد — دوباره تلاش کنید" },
      { status: 409 }
    );
  }

  return NextResponse.json({ success: true, data: txResult.updated, message: result.message });
}
