import { NextResponse, type NextRequest } from "next/server";
import {
  resolveSpecialistOnboardingComplete,
  resolveSpecialistOnboardingPath,
} from "@/app/api/_lib/auth-redirect";

/**
 * Routes required to complete activation, plus the deliberately available
 * support/notification read surfaces. Every other API using requireCallerUser
 * is closed until the DB-derived onboarding predicate is true. Route matching
 * is exact/method-aware: a nearby `me/cards`, wildcard upload or future route
 * cannot accidentally inherit the onboarding exemption.
 */
export function isSpecialistOnboardingApiRoute(req: NextRequest): boolean {
  const path = typeof req.nextUrl?.pathname === "string" ? req.nextUrl.pathname : "";
  const method = typeof req.method === "string" ? req.method.toUpperCase() : "UNKNOWN";
  const exact: Record<string, readonly string[]> = {
    "/api/specialists/me": ["GET"],
    "/api/specialists/me/onboarding": ["GET", "PATCH"],
    "/api/specialists/me/specialties": ["GET", "PUT"],
    "/api/specialists/me/service-booking-configs": ["GET", "POST", "PUT"],
    "/api/specialists/me/personnel-photo": ["GET", "POST"],
    // Integrated onboarding identity inquiries (Shahkar + PersonInfo via api.ir).
    "/api/specialists/me/onboarding-identity": ["GET", "POST"],
    // Existing escrow claims remain actionable during a new onboarding rollout;
    // the route still enforces the jobs capability, selected-specialist scope,
    // escrow state machine, and open-dispute hold.
    "/api/specialists/me/escrow-release": ["POST"],
    // Account closure stays available even before specialist activation; the
    // deletion handler still blocks unresolved requests and bookings.
    "/api/users/profile/delete": ["POST"],
    // Legacy service evidence may still be submitted, but these records are
    // intentionally absent from the canonical activation facts.
    "/api/specialists/me/documents": ["POST"],
    "/api/specialists/me/documents/batch": ["POST"],
    "/api/specialists/me/capabilities": ["GET"],
    // The merged «احراز هویت و صلاحیت خدمت» page (/specialist/trust) is an
    // onboarding-stage surface: the page guard deliberately keeps it
    // reachable before activation, and identity steps run there. Its two
    // owner-scoped READ surfaces must therefore stay readable pre-activation
    // (own profile only; bank cards and every write remain locked).
    "/api/specialists/me/trust": ["GET"],
    "/api/specialists/me/qualifications": ["GET"],
    "/api/files/upload": ["POST"],
    "/api/identity/me": ["GET"],
    "/api/identity/billing": ["GET", "POST"],
    "/api/identity/billing/callback": ["GET"],
    "/api/appeals": ["GET", "POST"],
    "/api/tickets": ["GET", "POST"],
  };
  if (exact[path]?.includes(method)) return true;
  // Support is a safety valve for locked accounts. The concrete ticket API
  // validates ownership and role, and its PostgreSQL policies remain decisive.
  if (/^\/api\/tickets\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(path) && ["GET", "POST"].includes(method)) return true;
  if ((path === "/api/notifications" || path.startsWith("/api/notifications/")) && ["GET", "HEAD"].includes(method)) return true;
  if ((path === "/api/support" || path.startsWith("/api/support/")) && ["GET", "HEAD", "POST", "PATCH"].includes(method)) return true;
  // Owners need to preview private identity/qualification files while on the
  // verification page. Other file operations remain subject to the normal
  // capability and owner checks.
  return method === "GET" && /^\/api\/files\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(path);
}

export async function requireSpecialistOnboardingApiAccess(req: NextRequest, userId: string): Promise<NextResponse | null> {
  if (isSpecialistOnboardingApiRoute(req)) return null;
  try {
    if (await resolveSpecialistOnboardingComplete(userId)) return null;
    const nextAction = await resolveSpecialistOnboardingPath(userId);
    return NextResponse.json({
      error: "ONBOARDING_REQUIRED",
      message: "برای دسترسی به این عملیات، ابتدا خدمت اصلی و نحوهٔ ارائه را ثبت کنید",
      nextAction,
    }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({
      error: "ONBOARDING_STATUS_UNAVAILABLE",
      message: "وضعیت فعال‌سازی حساب دریافت نشد؛ عملیات به‌صورت امن متوقف شد",
    }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}
