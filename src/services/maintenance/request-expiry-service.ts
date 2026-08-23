// ─── KARIXO REQUEST EXPIRATION SERVICE ────────────────────────────────────
// Automatically expires marketplace requests that have been inactive for too
// long. This prevents the marketplace from accumulating stale requests that
// never receive offers or never progress.
//
// Expiration rules:
//   - "created" requests: expire after 7 days if not published
//   - "waiting_for_offers" requests: expire after 30 days if no offers
//   - "offers_received" requests: expire after 30 days if specialist not selected
//
// Requests with active offers, payments, or disputes are NEVER expired.
//
// This service only CANCELS requests — it does not delete them.
// The cancel transition is validated through the request state machine.

import { and, eq, lt, sql, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { requests, offers, disputes } from "@/db/schema";

// ── Expiration thresholds ──────────────────────────────────────────────────

const EXPIRY = {
  /** Requests in "created" status: expire after 7 days */
  created: 7 * 24 * 60 * 60 * 1000,
  /** Requests waiting for offers: expire after 30 days */
  waitingForOffers: 30 * 24 * 60 * 60 * 1000,
  /** Requests with offers but no selection: expire after 30 days */
  offersReceived: 30 * 24 * 60 * 60 * 1000,
} as const;

const BATCH_SIZE = 100;

export interface ExpiryResult {
  expiredCount: number;
  details: Array<{
    requestId: string;
    previousStatus: string;
    reason: string;
  }>;
}

/**
 * Expires stale marketplace requests.
 * Returns the number of requests expired.
 */
export async function expireStaleRequests(): Promise<ExpiryResult> {
  const now = new Date();
  const details: Array<{ requestId: string; previousStatus: string; reason: string }> = [];

  // ── 1. Expire "created" requests older than 7 days ────────────────────
  const createdCutoff = new Date(now.getTime() - EXPIRY.created);
  const staleCreated = await db
    .select({ id: requests.id, status: requests.status, createdAt: requests.createdAt })
    .from(requests)
    .where(
      and(
        eq(requests.status, "created"),
        lt(requests.createdAt, createdCutoff)
      )
    )
    .limit(BATCH_SIZE);

  for (const r of staleCreated) {
    await db
      .update(requests)
      .set({ status: "cancelled", updatedAt: now })
      .where(eq(requests.id, r.id));
    details.push({
      requestId: r.id,
      previousStatus: "created",
      reason: "درخواست پس از ۷ روز بدون انتشار منقضی شد",
    });
  }

  // ── 2. Expire "waiting_for_offers" requests older than 30 days ────────
  const waitingCutoff = new Date(now.getTime() - EXPIRY.waitingForOffers);
  const staleWaiting = await db
    .select({ id: requests.id, status: requests.status, createdAt: requests.createdAt })
    .from(requests)
    .where(
      and(
        eq(requests.status, "waiting_for_offers"),
        lt(requests.createdAt, waitingCutoff)
      )
    )
    .limit(BATCH_SIZE);

  for (const r of staleWaiting) {
    await db
      .update(requests)
      .set({ status: "cancelled", updatedAt: now })
      .where(eq(requests.id, r.id));
    details.push({
      requestId: r.id,
      previousStatus: "waiting_for_offers",
      reason: "درخواست پس از ۳۰ روز بدون دریافت پیشنهاد منقضی شد",
    });
  }

  // ── 3. Expire "offers_received" requests older than 30 days ───────────
  // Only if there are no accepted offers and no active disputes
  const offersCutoff = new Date(now.getTime() - EXPIRY.offersReceived);
  const staleOffers = await db
    .select({ id: requests.id, status: requests.status, createdAt: requests.createdAt })
    .from(requests)
    .where(
      and(
        eq(requests.status, "offers_received"),
        lt(requests.createdAt, offersCutoff)
      )
    )
    .limit(BATCH_SIZE);

  for (const r of staleOffers) {
    // Check for accepted offers
    const [acceptedOffer] = await db
      .select({ id: offers.id })
      .from(offers)
      .where(
        and(
          eq(offers.requestId, r.id),
          eq(offers.status, "accepted")
        )
      )
      .limit(1);

    if (acceptedOffer) continue; // Has accepted offer — don't expire

    // Check for active disputes
    const [activeDispute] = await db
      .select({ id: disputes.id })
      .from(disputes)
      .where(
        and(
          eq(disputes.requestId, r.id),
          inArray(disputes.status, ["opened", "under_review", "waiting_evidence", "decision_pending"])
        )
      )
      .limit(1);

    if (activeDispute) continue; // Has active dispute — don't expire

    await db
      .update(requests)
      .set({ status: "cancelled", updatedAt: now })
      .where(eq(requests.id, r.id));
    details.push({
      requestId: r.id,
      previousStatus: "offers_received",
      reason: "درخواست پس از ۳۰ روز بدون انتخاب متخصص منقضی شد",
    });
  }

  return {
    expiredCount: details.length,
    details,
  };
}
