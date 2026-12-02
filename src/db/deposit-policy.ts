// ─── DEPOSIT POLICY — single definition ──────────────────────────────────────
// ONE list of the top-level categories whose services reserve a date/venue
// (a late cancellation is a direct financial loss for the specialist) plus
// ONE risk floor. Both the seed-time derivation (`service-deposit.ts`) and
// the runtime booking resolver (`service-booking-db.ts`) read from here, so
// the two can never drift.
//
// Every entry MUST be a real canonical taxonomy category slug — validated at
// module load, so a typo can never silently create a phantom category again.
import { CATEGORY_BY_SLUG } from "./taxonomy";

export const DEPOSIT_REQUIRED_CATEGORY_SLUGS = [
  "events",        // مراسم، جشن، تالار — date + venue reserved
  "photography",   // عکاسی مراسم — date reserved, non-repeatable
  "tourism",       // تور و اقامت — capacity booked ahead
  "entertainment", // اجرای زنده — date + equipment committed
] as const;

/** Risk tiers whose commitment/liability justifies a default deposit. */
export const DEPOSIT_REQUIRED_MIN_RISK = "HIGH" as const;

for (const slug of DEPOSIT_REQUIRED_CATEGORY_SLUGS) {
  if (!CATEGORY_BY_SLUG.has(slug)) {
    throw new Error(
      `[deposit-policy] "${slug}" is not a canonical taxonomy category slug — ` +
        `deposit policy must derive from src/db/taxonomy.ts, never invent categories.`
    );
  }
}
