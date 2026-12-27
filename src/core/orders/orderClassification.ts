// Order-list classification shared by customer and specialist surfaces.
//
// The two contract generations END differently, so a bare status string is
// ambiguous without the workflow version:
//  - v2_direct requests terminate at the specialist's `service_completed`
//    declaration (final: no customer confirmation, no settlement leg).
//  - v1_escrow requests terminate at `settled`; `service_completed` still
//    awaits the customer's confirmation, and `customer_confirmed` /
//    `waiting_settlement` mean only platform settlement bookkeeping remains.
//
// Bookings carry their own status vocabulary (`completed` is terminal for
// v2 bookings; legacy bookings pass through customer_confirmed /
// waiting_settlement / settled), but the bucket boundaries mirror the
// request rules so both lists behave the same way.

export type OrderBucket = "active" | "completed" | "cancelled" | "disputed";

/** Customer view of a request-backed order. */
export function classifyCustomerOrder(
  status: string,
  workflowVersion?: string | null
): OrderBucket {
  if (status === "cancelled") return "cancelled";
  if (status === "settled") return "completed";
  if (workflowVersion === "v2_direct") {
    if (
      status === "service_completed" ||
      status === "customer_confirmed" ||
      status === "waiting_settlement"
    ) {
      return "completed";
    }
    return "active";
  }
  // Legacy v1_escrow (and unknown-version history): the customer's part is
  // done once they confirmed; `service_completed` still awaits them.
  if (status === "customer_confirmed" || status === "waiting_settlement") return "completed";
  if (status === "disputed") return "disputed";
  return "active";
}

/** Specialist view of a request-backed project (accepted offer). */
export function classifySpecialistRequestOrder(
  status: string | null | undefined,
  workflowVersion?: string | null
): OrderBucket {
  if (!status) return "active";
  if (status === "cancelled") return "cancelled";
  if (status === "settled") return "completed";
  if (status === "disputed") return "disputed";
  if (
    workflowVersion === "v2_direct" &&
    (status === "service_completed" || status === "customer_confirmed" || status === "waiting_settlement")
  ) {
    return "completed";
  }
  // v1_escrow customer_confirmed/waiting_settlement stay ACTIVE for the
  // specialist: the settlement payout has not happened yet.
  return "active";
}

export function isSpecialistRequestFinished(
  status: string | null | undefined,
  workflowVersion?: string | null
): boolean {
  return classifySpecialistRequestOrder(status, workflowVersion) !== "active";
}

/** Booking-backed order (identical boundaries on both sides). */
export function classifyBookingOrder(
  status: string,
  _workflowVersion?: string | null
): OrderBucket {
  if (status === "cancelled" || status === "rejected" || status === "expired") return "cancelled";
  if (status === "disputed") return "disputed";
  if (
    status === "completed" ||
    status === "customer_confirmed" ||
    status === "waiting_settlement" ||
    status === "settled"
  ) {
    return "completed";
  }
  return "active";
}

export function isBookingFinished(status: string, workflowVersion?: string | null): boolean {
  return classifyBookingOrder(status, workflowVersion) !== "active";
}
