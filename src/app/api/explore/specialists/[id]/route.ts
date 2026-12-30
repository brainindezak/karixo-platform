import { NextRequest, NextResponse } from "next/server";
import { loadPublicSpecialistProfile } from "@/services/search/specialistProfile";
import { requireMarketplaceClient } from "../../../_lib/slice";

// ─── KARIXO PUBLIC SPECIALIST PROFILE (authenticated API) ──────────────────
// Professional marketplace profile for a specialist. Public data only:
// identity, headline, bio, skills, performance, derived trust score, pricing
// (min project price + hourly rate), portfolio and recent reviews.
// Never exposes contact details.
//
// The payload itself is loaded by the shared server loader
// (`loadPublicSpecialistProfile`) so the authenticated API and the
// server-rendered public profile page serialize exactly the same fields.
// This endpoint keeps its authenticated-marketplace-client boundary for
// interactive product use; guests receive the same public fields via SSR.

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireMarketplaceClient(req);
  if (!auth.ok) return auth.res;
  const { id } = await params;

  const loaded = await loadPublicSpecialistProfile(id);
  if (!loaded) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "متخصص یافت نشد" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, data: loaded.profile });
}
