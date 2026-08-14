// ─── AUTO-RELEASE AFTER SAFETY WINDOW ───────────────────────────────────
// Checks bookings in waiting_confirmation past autoReleaseAt and auto-confirms.
// Should be run via cron (e.g. every hour) or via system API.

import { db } from "@/db";
import { bookings, bookingEvents, systemSettings } from "@/db/schema";
import { eq, and, lt } from "drizzle-orm";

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
  // Find bookings in waiting_confirmation where autoReleaseAt <= now
  const expired = await db.select().from(bookings)
    .where(and(
      eq(bookings.status, "waiting_confirmation" as any),
      lt(bookings.autoReleaseAt, now as any)
    ));

  const processedIds: string[] = [];

  for (const booking of expired) {
    // Check if disputed — if disputed, skip auto-release
    if (booking.status === "disputed") continue;

    // Auto-release to customer_confirmed
    await db.update(bookings).set({
      status: "customer_confirmed" as any,
      customerConfirmedAt: now,
      autoReleaseAt: null,
      updatedAt: now,
    }).where(eq(bookings.id, booking.id));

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
