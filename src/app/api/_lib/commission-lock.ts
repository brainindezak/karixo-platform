// ─── SPECIALIST COMMISSION LOCK (V2) ───────────────────────────────────────
// A specialist with any unpaid issued commission invoice is globally locked
// out of normal site features until the invoice is definitively paid. The
// lock is derived from PostgreSQL state on every request — it survives
// logout/login, old sessions, other devices and direct URL/API access, and
// it lifts atomically when the verified payment marks the invoice paid.
//
// Allowed while locked (deliberately narrow):
//   - the commission PAYMENT PAGE itself — the only page reachable at all
//     (enforced site-wide from the root layout, incl. public pages and
//     after logout/login),
//   - the commission invoice/payment APIs themselves,
//   - the Zibal commission callback,
//   - support tickets API (commission disputes),
//   - auth endpoints (login/logout/session),
//   - essential prior-obligation actions on already-accepted projects
//     (request transitions, booking actions) — their own
//     ownership/state-machine/capability gates still apply.
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { commissionInvoices } from "@/db/schema";
import { runWithRlsUserIdentity } from "@/db/rls-identity";

export const COMMISSION_PAYMENT_PATH = "/specialist/commission";

export const COMMISSION_LOCK_EXEMPT_PREFIXES = [
  "/api/specialists/me/commission-invoices",
  "/api/payments/commission",
  "/api/tickets",
  "/api/auth",
  "/api/workflows/request-transition",
  "/api/bookings",
  "/api/contracts",
] as const;

export function isCommissionLockExemptPath(pathname: string): boolean {
  return COMMISSION_LOCK_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Page-level exemption while locked: ONLY the commission payment page.
 * A specialist who owes commission cannot reach any other page of the site
 * (enforced site-wide from the root layout) — there is no page-level way
 * around paying. Support/notifications pages are therefore NOT exempt.
 */
export function isCommissionLockExemptPage(pathname: string): boolean {
  return (
    pathname === COMMISSION_PAYMENT_PATH ||
    pathname.startsWith(`${COMMISSION_PAYMENT_PATH}/`)
  );
}

/** True when the specialist owes any issued/overdue commission invoice. */
export async function specialistHasCommissionDue(userId: string): Promise<boolean> {
  return runWithRlsUserIdentity({ kind: "user", subject: userId }, async () => {
    const rows = await db
      .select({ id: commissionInvoices.id })
      .from(commissionInvoices)
      .where(and(
        eq(commissionInvoices.specialistUserId, userId),
        inArray(commissionInvoices.status, ["issued", "overdue"]),
      ))
      .limit(1);
    return rows.length > 0;
  });
}
