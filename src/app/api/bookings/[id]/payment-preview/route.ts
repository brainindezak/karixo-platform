import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { bookings, services } from "@/db/schema";
import { quoteForOffer } from "@/services/finance/contract-service";
import { buildPaymentIntentPreview, readBookingPrincipal } from "@/core/finance/payment-intent-preview";
import { requireCallerUser } from "../../../_lib/slice";

const headers = { "Cache-Control": "private, no-store" };

/** No contract, money, or booking state is created or changed by this read. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) {
    auth.res.headers.set("Cache-Control", headers["Cache-Control"]);
    return auth.res;
  }
  const { id } = await params;
  const conflict = (error: string) => NextResponse.json({ error, chargeAuthorized: false }, { status: 409, headers });
  // Even staff cannot use this customer quote endpoint to discover bookings.
  if (auth.callerUser.user.role !== "client") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers });
  const [row] = await db.select({ booking: bookings, categoryId: services.categoryId, serviceActive: services.isActive })
    .from(bookings).innerJoin(services, eq(services.id, bookings.serviceId))
    .where(and(eq(bookings.id, id), eq(bookings.userId, auth.callerUser.user.id))).limit(1);
  if (!row) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers });
  const b = row.booking;
  if (b.requestId || b.offerId) return conflict("MARKETPLACE_PAYMENT_REQUIRED");
  if (!row.serviceActive || b.status !== "confirmed" || b.isPaid || b.depositPaid || b.paymentId || b.transactionId || b.escrowId) {
    return conflict("BOOKING_PAYMENT_STATE_UNSUPPORTED");
  }
  try {
    const principal = readBookingPrincipal(b);
    if (principal.kind !== "full") return conflict("BOOKING_DEPOSIT_NOT_SUPPORTED");
    if (!row.categoryId) return conflict("BOOKING_PRICE_UNAVAILABLE");
    const { quote, policy } = await quoteForOffer({ price: principal.principal.toString(), categoryId: row.categoryId, serviceId: b.serviceId });
    if (policy.paymentMode !== "full") return conflict("BOOKING_PAYMENT_POLICY_UNAVAILABLE");
    const data = buildPaymentIntentPreview({ subject: { kind: "direct_booking", id }, source: "booking_price_preview", quote });
    return NextResponse.json({ success: true, data }, { headers });
  } catch {
    return conflict("BOOKING_PAYMENT_POLICY_UNAVAILABLE");
  }
}
