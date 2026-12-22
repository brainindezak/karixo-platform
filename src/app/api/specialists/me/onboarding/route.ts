import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { enterRlsUserIdentity } from "@/db/rls-identity";
import { specialistPrivateProfiles } from "@/db/schema";
import { readSpecialistOnboardingFacts } from "@/core/specialist/onboarding-facts";
import { requireCallerUser } from "../../../_lib/slice";
import { getSpecialistContext } from "../../../_lib/specialist";
import {
  applyOnboardingPatch,
  isOnboardingStep,
  resolveOnboardingState,
} from "@/core/specialist/onboardingState";

// ─── /api/specialists/me/onboarding (H-3) ────────────────────────────────────
// GET   → the caller's onboarding progress (stored, or inferred when never
//         written, so a specialist who onboarded before migration 0032 is not
//         sent back to step one)
// PATCH → advance the step / record a dismissal
//
// UX ONLY. Nothing here authorizes anything: `resolveCapability` never reads
// this column, so writing `step: "complete"` directly grants no capability. The
// patch surface is deliberately narrow — `completedSteps` is NOT writable, it is
// derived — and steps only move forward, so a replayed or out-of-order request
// cannot make the progress bar regress.

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json({ error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" }, { status: 403 });
  }
  enterRlsUserIdentity({ kind: "user", subject: auth.callerUser.user.id });

  const ctx = await getSpecialistContext(auth.callerUser);
  if (!ctx) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "پروفایل متخصص برای این حساب یافت نشد" },
      { status: 404 }
    );
  }

  const [stored, facts] = await Promise.all([
    db
      .select({ onboardingState: specialistPrivateProfiles.onboardingState })
      .from(specialistPrivateProfiles)
      .where(eq(specialistPrivateProfiles.specialistId, ctx.profile.id))
      .limit(1)
      .then((r) => r[0]),
    readSpecialistOnboardingFacts(db, ctx.profile.id),
  ]);

  const { state, inferred } = resolveOnboardingState(stored?.onboardingState, facts);

  return NextResponse.json({
    success: true,
    data: {
      ...state,
      // Compatibility flag: true means no explicit UX progress was ever stored.
      // Progress itself is always rebuilt from DB facts, regardless of this flag.
      inferred,
      // Server facts, exposed read-only so the services/verification pages can
      // render the next-stage CTA and lock the inquiry-derived fields without
      // trusting the client. Photo approval remains purely informational.
      facts: {
        hasClaimedService: facts.hasClaimedService,
        hasServiceConfiguration: facts.hasServiceConfiguration,
        identityVerified: facts.identityVerified,
        identityEverVerified: facts.identityEverVerified ?? false,
        hasSubmittedPersonnelPhoto: facts.hasSubmittedPersonnelPhoto,
        personnelPhotoApproved: facts.personnelPhotoApproved,
        complete: facts.hasClaimedService && facts.hasServiceConfiguration && facts.identityVerified,
      },
    },
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "ROLE_MISMATCH", message: "این مسیر مخصوص متخصصین است" },
      { status: 403 }
    );
  }
  enterRlsUserIdentity({ kind: "user", subject: auth.callerUser.user.id });

  const ctx = await getSpecialistContext(auth.callerUser);
  if (!ctx) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "پروفایل متخصص برای این حساب یافت نشد" },
      { status: 404 }
    );
  }

  const body = await req.json().catch(() => ({}));
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "بدنه درخواست نامعتبر است" },
      { status: 400 }
    );
  }

  // Reject an unknown step explicitly rather than silently ignoring it: a client
  // sending `step: "verified"` is a bug worth surfacing, and silently dropping it
  // would look like a successful save that changed nothing.
  if (body.step !== undefined && body.step !== null && !isOnboardingStep(body.step)) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "مرحله نامعتبر است" },
      { status: 400 }
    );
  }

  const [current] = await db
    .select({ onboardingState: specialistPrivateProfiles.onboardingState })
    .from(specialistPrivateProfiles)
    .where(eq(specialistPrivateProfiles.specialistId, ctx.profile.id))
    .limit(1);

  const facts = await readSpecialistOnboardingFacts(db, ctx.profile.id);
  const { state: existing } = resolveOnboardingState(
    current?.onboardingState,
    facts
  );

  const next = applyOnboardingPatch(existing, {
    step: body.step === undefined ? undefined : (body.step ?? null),
    serviceSelectedAt:
      body.serviceSelectedAt === undefined ? undefined : (body.serviceSelectedAt ?? null),
    dismissedAt: body.dismissedAt === undefined ? undefined : (body.dismissedAt ?? null),
  });

  const authoritative = resolveOnboardingState(next, facts).state;
  await db
    .insert(specialistPrivateProfiles)
    .values({ specialistId: ctx.profile.id, onboardingState: authoritative })
    .onConflictDoUpdate({ target: specialistPrivateProfiles.specialistId, set: { onboardingState: authoritative, updatedAt: new Date() } });

  return NextResponse.json({
    success: true,
    message: "وضعیت پیشرفت به‌روزرسانی شد",
    data: { ...authoritative, inferred: false },
  });
}
