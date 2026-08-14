import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { specialistBookingStats, bookings } from "@/db/schema";
import { eq, count, and } from "drizzle-orm";
import { requireCallerUser, getSpecialistProfileForUser } from "../../../_lib/slice";
import { calculateReliability, getTrustLevel } from "@/core/booking/bookingReliability";

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "مخصوص متخصصین" }, { status: 403 });
  }
  const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
  if (!profile) return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل یافت نشد" }, { status: 404 });

  let [stats] = await db.select().from(specialistBookingStats).where(eq(specialistBookingStats.specialistId, profile.id)).limit(1);

  if (!stats) {
    // Create default
    const [inserted] = await db.insert(specialistBookingStats).values({
      id: profile.id,
      specialistId: profile.id,
      totalBookings: 0,
    } as any).returning();
    stats = inserted as any;
  }

  // Calculate additional metrics from bookings table
  const allBookings = await db.select().from(bookings).where(eq(bookings.specialistId, profile.id));

  const total = allBookings.length;
  const completed = allBookings.filter(b => ["completed","customer_confirmed","waiting_settlement","settled"].includes(b.status)).length;
  const cancelledBySpec = allBookings.filter(b => b.status === "cancelled" && (b as any).cancellationReason?.includes("متخصص")).length; // approximation
  const noShow = allBookings.filter(b => b.status === "no_show").length;

  const reliability = calculateReliability({
    totalBookings: stats.totalBookings || total,
    completedBookings: stats.completedBookings || completed,
    cancelledBySpecialist: stats.cancelledBySpecialist,
    cancelledByClient: stats.cancelledByClient,
    noShowCount: stats.noShowCount || noShow,
    delayedStartCount: (stats as any).delayedStartCount || 0,
    avgResponseMinutes: stats.avgResponseMinutes || 30,
    rating: Number(profile.rating || 0),
    avgRating: Number((stats as any).avgRating || profile.rating || 0),
  });

  const trust = getTrustLevel(reliability.reliabilityScore);

  // Booking income
  const totalIncome = allBookings
    .filter(b => ["paid","in_progress","waiting_confirmation","customer_confirmed","settled"].includes(b.status))
    .reduce((sum, b) => sum + Number(b.price || 0), 0);

  return NextResponse.json({
    success: true,
    data: {
      stats,
      calculated: {
        totalBookings: total,
        completedBookings: completed,
        totalIncome,
        activeBookings: allBookings.filter(b => ["pending","confirmed","payment_pending","paid","in_progress","waiting_confirmation"].includes(b.status)).length,
      },
      reliability,
      trustLevel: trust,
    }
  });
}
