import { NextRequest, NextResponse } from "next/server";
import { paymentGatewayService } from "@/services/payment/payment-service";
import { confirmCommissionPaymentByTrackId } from "@/services/finance/commission-payment-service";

// Commission payments settle with Zibal only (mock allowed outside
// production). This endpoint is strictly separate from the legacy customer
// escrow callback (/api/payments/callback): different attempts table,
// different invoice lifecycle, no shared state.
// All query parameters are untrusted — the callback only identifies the
// attempt by trackId; confirmation always performs the provider Verify call.
const SUPPORTED_PROVIDERS = new Set(["zibal", "mock"]);

function specialistReturnUrl(req: NextRequest, result: "success" | "failed" | "pending") {
  const configuredSite = process.env.NEXT_PUBLIC_SITE_URL;
  const base = configuredSite ? new URL(configuredSite) : new URL(req.nextUrl.origin);
  return new URL(`/specialist/commission?payment=${result}`, base.origin);
}

export async function GET(req: NextRequest) {
  const provider = (req.nextUrl.searchParams.get("provider") || "zibal").toLowerCase();
  if (!SUPPORTED_PROVIDERS.has(provider)) {
    return NextResponse.json({ error: "UNSUPPORTED_PROVIDER" }, { status: 400 });
  }

  const payload = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = await paymentGatewayService.handleCallback(payload, provider);
  if (!parsed.gatewayRef) {
    return NextResponse.redirect(specialistReturnUrl(req, "failed"));
  }

  const result = await confirmCommissionPaymentByTrackId(parsed.gatewayRef, provider, !parsed.success);
  if (result.kind === "confirmed") {
    return NextResponse.redirect(specialistReturnUrl(req, "success"));
  }
  if (result.kind === "unknown" || result.kind === "needs_reconciliation") {
    return NextResponse.redirect(specialistReturnUrl(req, "pending"));
  }
  return NextResponse.redirect(specialistReturnUrl(req, "failed"));
}
