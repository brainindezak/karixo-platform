// ─── AUTO-RELEASE AFTER SAFETY WINDOW ───────────────────────────────────
// Checks bookings in waiting_confirmation past autoReleaseAt and auto-confirms.
// Should be run via cron (e.g. every hour) or via system API.
//
// Financial safety (P2 hardening):
//   - The UPDATE is guarded by the SAME status predicate as the SELECT
//     (`status = 'waiting_confirmation' AND auto_release_at <= now`), so two
//     overlapping runs cannot double-release: the second run's UPDATE matches
//     0 rows because the row is no longer `waiting_confirmation`.
//   - The bookingEvents audit row is inserted ONLY when the UPDATE actually
//     flipped a row (checked via RETURNING), so a lost race never produces a
//     duplicate auto_release event.
//   - `disputed` rows are never touched (they are not `waiting_confirmation`).
//   - This service only flips booking status; it never touches ledger, wallet,
//     escrow, or settlement (settlement stays staff-approved elsewhere).

import { db } from "@/db";
import { bookings, bookingEvents, systemSettings } from "@/db/schema";
import { eq, and, lte, isNotNull } from "drizzle-orm";

export async function autoReleaseExpiredConfirmations(): Promise<{ processed: number; bookings: string[] }> {
  // Get safety window hours from system settings
  let safetyHours = 24;
  try {
    const [setting] = await db.select().from(systemSettings).where(eq(systemSettings.key, "booking.auto_release_hours")).limit(1);
    if (setting) {
      const val = setting.value as any;
      safetyHours = typeof val === "number" ? val : parseInt(val) || 24;
    }
  } catch {}

  const now = new Date();
  // Find bookings in waiting_confirmation where autoReleaseAt <= now.
  // The same predicate is re-applied in the UPDATE below (idempotency guard).
  const expired = await db.select().from(bookings)
    .where(and(
      eq(bookings.status, "waiting_confirmation" as any),
      lte(bookings.autoReleaseAt, now as any)
    ));

  const processedIds: string[] = [];

  for (const booking of expired) {
    // Guarded update: only flips rows that are STILL waiting_confirmation with
    // an outstanding autoReleaseAt. A concurrent/overlapping run that already
    // released this booking leaves status = customer_confirmed, so this
    // UPDATE matches 0 rows and no duplicate event is written.
    const flipped = await db.update(bookings).set({
      status: "customer_confirmed" as any,
      customerConfirmedAt: now,
      autoReleaseAt: null,
      updatedAt: now,
    }).where(and(
      eq(bookings.id, booking.id),
      eq(bookings.status, "waiting_confirmation" as any),
      isNotNull(bookings.autoReleaseAt),
      lte(bookings.autoReleaseAt, now as any)
    )).returning({ id: bookings.id });

    if (flipped.length === 0) continue; // lost the race — another run already released it

    await db.insert(bookingEvents).values({
      bookingId: booking.id,
      actorId: null,
      actorRole: "system",
      fromStatus: "waiting_confirmation" as any,
      toStatus: "customer_confirmed" as any,
      action: "auto_release",
      description: `تایید خودکار پس از Safety Window ${safetyHours} ساعت — مشتری در مهلت اعتراض نکرد`,
      metadata: { safetyHours, autoReleaseAt: booking.autoReleaseAt },
    } as any);

    processedIds.push(booking.id);
  }

  return { processed: processedIds.length, bookings: processedIds };
}
