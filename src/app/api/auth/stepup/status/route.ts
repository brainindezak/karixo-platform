import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "@/app/api/_lib/slice";
import { getFreshStepUp, stepUpWindowMs } from "@/services/auth/step-up-service";

// ─── STEP-UP STATUS (Phase 7) ──────────────────────────────────────────────
// Tells the UI whether the authenticated caller has a fresh server-side
// assurance record. This is a UX hint only; the write guard re-checks the DB.

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const fresh = await getFreshStepUp(auth.callerUser.user.id);
  return NextResponse.json({
    success: true,
    data: {
      fresh: !!fresh,
      method: fresh?.method ?? null,
      expiresAt: fresh?.expiresAt.toISOString() ?? null,
      windowSeconds: stepUpWindowMs() / 1000,
    },
  });
}
