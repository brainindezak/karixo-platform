// ─── KARIXO STAFF ROUTE GUARDS (lightweight wrappers) ─────────────────────
// Convenience helpers so admin/staff/system routes can enforce authorization
// with a single line each. Delegates to the centralized authorization module.

import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess, type AuthorizationContext } from "./authorization";

export type GuardResult =
  | { ok: true; ctx: AuthorizationContext }
  | { ok: false; res: NextResponse };

/** Guard for the admin dashboard (any admin-level permission). */
export async function guardAdminDashboard(req: NextRequest): Promise<GuardResult> {
  return requireStaffAccess(req, "admin.users.view");
}

/** Guard for staff dashboards / staff notification endpoints. */
export async function guardStaffDashboard(req: NextRequest): Promise<GuardResult> {
  return requireStaffAccess(req, "system.status.view");
}

/** Guard for system status (any staff role). */
export async function guardSystemStatus(req: NextRequest): Promise<GuardResult> {
  return requireStaffAccess(req, "system.status.view");
}
