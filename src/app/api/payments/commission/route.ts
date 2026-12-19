import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { offers, requests, specialistProfiles } from "@/db/schema";
import { withCallerUser } from "../../_lib/slice";
import { quoteForOffer } from "@/services/finance/contract-service";

/**
 * Non-authoritative display preview only. Amount, scope and specialist are
 * derived from an existing offer and request; caller-supplied money/rates are
 * never inputs. Contract snapshots remain the authority after acceptance.
 */
export async function POST(req: NextRequest) {
  return withCallerUser(req, async (auth) => {
  let body: { offerId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  }
  const offerId = typeof body.offerId === "string" ? body.offerId.trim() : "";
  if (!offerId || offerId.length > 180) {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "شناسه پیشنهاد معتبر نیست" }, { status: 400 });
  }

  const [row] = await db.select({
    offer: { id: offers.id, price: offers.price, specialistId: offers.specialistId, status: offers.status },
    request: { id: requests.id, userId: requests.userId, categoryId: requests.categoryId, serviceId: requests.serviceId },
    specialistUserId: specialistProfiles.userId,
  })
    .from(offers)
    .innerJoin(requests, eq(requests.id, offers.requestId))
    .innerJoin(specialistProfiles, eq(specialistProfiles.id, offers.specialistId))
    .where(eq(offers.id, offerId))
    .limit(1);
  if (!row) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const isRequestOwner = auth.callerUser.user.id === row.request.userId && auth.callerUser.user.role === "client";
  const isOfferingSpecialist = auth.callerUser.user.id === row.specialistUserId && auth.callerUser.user.role === "specialist";
  if (!isRequestOwner && !isOfferingSpecialist) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  if (!["pending", "accepted"].includes(row.offer.status)) {
    return NextResponse.json({ error: "OFFER_NOT_QUOTABLE" }, { status: 409 });
  }

  try {
    const { quote } = await quoteForOffer({
      price: row.offer.price,
      categoryId: row.request.categoryId,
      serviceId: row.request.serviceId,
      specialistId: row.offer.specialistId,
    });
    return NextResponse.json({
      success: true,
      data: {
        kind: "commission_preview",
        chargeAuthorized: false,
        currency: quote.currency,
        contractAmountMinor: quote.contractAmountMinor.toString(),
        customerFeeMinor: "0",
        specialistCommissionMinor: quote.specialistFeeMinor.toString(),
        feePolicyId: quote.feePolicyId,
        feePolicyVersion: quote.feePolicyVersion,
        basis: "accepted_offer_price_preview",
        rateLabel: quote.rateLabel,
      },
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "COMMISSION_POLICY_UNAVAILABLE" }, { status: 503 });
  }
  });
}
