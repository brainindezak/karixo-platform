import { NextRequest, NextResponse } from "next/server";
import {
  drainQualificationReEvaluations,
  enqueueQualificationReEvaluation,
} from "@/core/trust/qualification-db";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { enterRlsUserIdentity, withRlsUserTransaction } from "@/db/rls-identity";
import { users, specialistProfiles, specialistPrivateProfiles, cities, provinces } from "@/db/schema";
import { requireCallerUser } from "../../_lib/slice";
import {
  buildVerificationPolicy,
  computeTrustScore,
  fetchSpecialistProfile,
  getSpecialistContext,
} from "../../_lib/specialist";
import { logActivity } from "../../_lib/activity";
import { requireCapability } from "../../_lib/capability";
import { refreshProfileCompletionScore } from "@/core/specialist/profileCompletion-db";
import { recomputeProfessionalTrustForOwner } from "@/core/trust/professionalTrust";
import { safeServiceErrorCode } from "@/core/observability/error-code";
import { storedFileIdFromAccessPath } from "../../_lib/files";

// ─── KARIXO SPECIALIST PROFILE API ─────────────────────────────────────────
// GET  /api/specialists/me  → full professional profile (own data only)
// PATCH /api/specialists/me  → update professional fields + avatar
//
// Identity is always resolved from the session — a client-supplied
// specialistId is never trusted.

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" },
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

  const data = await fetchSpecialistProfile(ctx);
  const verificationPolicy = await buildVerificationPolicy(ctx.profile);
  return NextResponse.json({ success: true, data: { ...data, verificationPolicy } });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  if (auth.callerUser.user.role !== "specialist") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "این مسیر مخصوص متخصصین است" },
      { status: 403 }
    );
  }
  enterRlsUserIdentity({ kind: "user", subject: auth.callerUser.user.id });

  // Capability gate (§I.3.1 / §I.3.4): re-resolved on EVERY call and never
  // cached, so an account suspended mid-flight loses this action at the next
  // request rather than at the next page load. `hidden` is refused exactly
  // like `locked` — hiding a module in the UI never permits it by URL.
  const capGate = await requireCapability(auth.callerUser, "profile", { allowDuringOnboarding: true });
  if (!capGate.ok) return capGate.res;

  const ctx = await getSpecialistContext(auth.callerUser);
  if (!ctx) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "پروفایل متخصص برای این حساب یافت نشد" },
      { status: 404 }
    );
  }

  // Only a malformed body is a client validation error. Everything else
  // thrown inside the update below is a server fault and must not be
  // reported as «اطلاعات پروفایل معتبر نیست».
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "VALIDATION_ERROR", message: "بدنه درخواست معتبر نیست" }, { status: 400 });
  }

  try {
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "بدنه درخواست معتبر نیست" }, { status: 400 });
    }
    const body = rawBody as Record<string, unknown>;
    const allowedFields = new Set(["bio", "skills", "experienceYears", "minProjectPrice", "hourlyRate", "workHours", "workHistory", "isAvailable", "provinceId", "cityId", "address", "maxTravelDistance", "avatarUrl"]);
    if (Object.keys(body).some((key) => !allowedFields.has(key))) {
      return NextResponse.json({ error: "FORBIDDEN_FIELD", message: "تغییر این فیلد از مسیر پروفایل مجاز نیست" }, { status: 400 });
    }

    // ── Whitelist of editable professional fields ─────────────────────────
    const patch: Partial<typeof specialistProfiles.$inferInsert> = {};
    const allowed = [
      "bio",
      "skills",
      "experienceYears",
      "minProjectPrice",
      "hourlyRate",
      "workHours",
      "workHistory",
      "isAvailable",
      "provinceId",
      "cityId",
      "maxTravelDistance",
    ] as const;

    for (const field of allowed) {
      if (body[field] !== undefined) (patch as Record<string, unknown>)[field] = body[field];
    }

    // Field-level validation (server authority, mirrors the UI rules).
    if (patch.bio !== undefined) {
      // `null` clears the bio. Any other non-string is a client validation
      // error — String(null) would otherwise persist the literal text "null".
      if (patch.bio !== null && typeof patch.bio !== "string") {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "درباره من نامعتبر است" },
          { status: 400 }
        );
      }
      const bio = patch.bio === null ? null : patch.bio.trim();
      if (bio !== null && bio.length > 2000) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "درباره من حداکثر ۲۰۰۰ کاراکتر" },
          { status: 400 }
        );
      }
      patch.bio = bio;
    }
    // «skills» آزاد از این پس پذیرفته نمی‌شود — انتخاب تخصص فقط از مسیر
    // ساخت‌یافتهٔ /api/specialists/me/specialties (دسته → زیردسته → تگ‌های
    // تخصص) انجام می‌شود و آن مسیر، کش نمایشی profile.skills را خودش
    // بازاستنتاج می‌کند. فیلد ارسالی نادیده گرفته می‌شود (نه خطا) تا کلاینت‌های
    // قدیمی نشکنند؛ هیچ مقدار آزاد متنی از این مسیر دیگر ذخیره نمی‌شود.
    delete patch.skills;
    if (patch.experienceYears !== undefined) {
      const years = Number(patch.experienceYears);
      if (!Number.isFinite(years) || years < 0 || years > 60) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "سال سابقه نامعتبر است" },
          { status: 400 }
        );
      }
      patch.experienceYears = Math.round(years);
    }
    for (const field of ["minProjectPrice", "hourlyRate"] as const) {
      if (patch[field] !== undefined) {
        // Explicit null clears the price (columns are nullable); Number(null)
        // would silently persist 0.00 and show «۰ تومان» publicly.
        if (patch[field] === null) { patch[field] = null; continue; }
        const value = Number(patch[field]);
        if (!Number.isFinite(value) || value < 0 || value > 1000000000) {
          return NextResponse.json(
            { error: "VALIDATION_ERROR", message: "مبلغ قیمت‌گذاری نامعتبر است" },
            { status: 400 }
          );
        }
        patch[field] = value.toFixed(2);
      }
    }
    if (patch.workHours !== undefined && patch.workHours !== null) {
      const wh = patch.workHours as { days?: unknown; start?: unknown; end?: unknown };
      const days = Array.isArray(wh.days) ? wh.days.map(String) : [];
      const start = String(wh.start ?? "");
      const end = String(wh.end ?? "");
      if (days.length > 0 && (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end))) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "ساعات کاری نامعتبر است" },
          { status: 400 }
        );
      }
      patch.workHours = { days, start, end };
    }
    if (patch.workHistory !== undefined) {
      const history = Array.isArray(patch.workHistory)
        ? patch.workHistory
            .map((h) => ({
              title: String((h as { title?: unknown }).title ?? "").trim().slice(0, 200),
              period: String((h as { period?: unknown }).period ?? "").trim().slice(0, 100),
              description: String((h as { description?: unknown }).description ?? "").trim().slice(0, 1000),
            }))
            .filter((h) => h.title.length > 0)
            .slice(0, 20)
        : [];
      patch.workHistory = history;
    }
    if (patch.isAvailable !== undefined) {
      patch.isAvailable = Boolean(patch.isAvailable);
    }
    if (patch.maxTravelDistance !== undefined) {
      const km = Number(patch.maxTravelDistance);
      if (!Number.isFinite(km) || km < 0 || km > 2000) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "محدوده فعالیت نامعتبر است" },
          { status: 400 }
        );
      }
      patch.maxTravelDistance = Math.round(km);
    }
    if (patch.provinceId !== undefined || patch.cityId !== undefined) {
      // Empty strings must never reach the FK columns. The profile form's
      // empty state is "" (a specialist who never picked a location has
      // NULL geo in the DB), and "" is not a provinces/cities id — writing
      // it rolled back the ENTIRE patch (bio included) with a foreign-key
      // violation surfaced as a generic 500. Normalize ""/whitespace to
      // null (explicit clear), then validate the effective pair: a missing
      // side falls back to the stored value, a present side must exist and
      // the city must belong to the province.
      const normalizeGeoId = (value: unknown): string | null | undefined => {
        if (value === undefined) return undefined;
        if (value === null) return null;
        if (typeof value !== "string") return undefined;
        const trimmed = value.trim();
        return trimmed === "" ? null : trimmed;
      };
      const provinceInvalid = (): NextResponse => NextResponse.json(
        { error: "VALIDATION_ERROR", message: "استان انتخابی معتبر نیست" },
        { status: 400 }
      );
      const cityInvalid = (): NextResponse => NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شهر انتخابی معتبر نیست" },
        { status: 400 }
      );
      let provinceId: string | null | undefined;
      let cityId: string | null | undefined;
      if (patch.provinceId !== undefined) {
        provinceId = normalizeGeoId(patch.provinceId);
        if (provinceId === undefined) return provinceInvalid();
        patch.provinceId = provinceId;
      }
      if (patch.cityId !== undefined) {
        cityId = normalizeGeoId(patch.cityId);
        if (cityId === undefined) return cityInvalid();
        patch.cityId = cityId;
      }
      const effectiveProvinceId = provinceId !== undefined ? provinceId : ctx.profile.provinceId ?? null;
      const effectiveCityId = cityId !== undefined ? cityId : ctx.profile.cityId ?? null;
      if (effectiveProvinceId !== null) {
        const [province] = await db
          .select({ id: provinces.id })
          .from(provinces)
          .where(eq(provinces.id, effectiveProvinceId))
          .limit(1);
        if (!province) return provinceInvalid();
      }
      if (effectiveCityId !== null) {
        const [city] = await db
          .select({ id: cities.id, provinceId: cities.provinceId })
          .from(cities)
          .where(eq(cities.id, effectiveCityId))
          .limit(1);
        if (!city) return cityInvalid();
        if (effectiveProvinceId !== null && city.provinceId !== effectiveProvinceId) {
          return cityInvalid();
        }
        // A city without its province is an inconsistent pair; mirror the
        // users/profile rule and derive the province from the city.
        if (effectiveProvinceId === null && city.provinceId) {
          patch.provinceId = city.provinceId;
        }
      }
    }

    let privateAddress: string | null | undefined;
    if (body.address !== undefined) {
      if (body.address !== null && typeof body.address !== "string") {
        return NextResponse.json({ error: "VALIDATION_ERROR", message: "نشانی نامعتبر است" }, { status: 400 });
      }
      privateAddress = String(body.address ?? "").trim().slice(0, 500) || null;
    }

    // ── Avatar handling (users table) ─────────────────────────────────────
    // The profile photo publishes immediately (client-avatar parity); the
    // value must pass the same safety rule as /api/users/profile.
    let avatarChanged = false;
    let avatarValue: string | null | undefined;
    if (body.avatarUrl !== undefined) {
      if (body.avatarUrl === null) {
        avatarValue = null;
        avatarChanged = true;
      } else if (
        typeof body.avatarUrl === "string" && body.avatarUrl.length <= 500 &&
        (storedFileIdFromAccessPath(body.avatarUrl) || body.avatarUrl.startsWith("/mock-storage/") || body.avatarUrl.startsWith("https://"))
      ) {
        avatarValue = body.avatarUrl;
        avatarChanged = true;
      } else {
        return NextResponse.json({ error: "VALIDATION_ERROR", message: "آدرس تصویر پروفایل نامعتبر است" }, { status: 400 });
      }
    }

    patch.updatedAt = new Date();
    // Re-evaluation follows only real experience changes — the client
    // resends the current value on every save, and enqueueing on each one
    // needlessly runs the qualification evaluator after every bio edit.
    const experienceChanged = patch.experienceYears !== undefined
      && patch.experienceYears !== (ctx.profile.experienceYears ?? 0);

    const profileSaved = await withRlsUserTransaction(db, { kind: "user", subject: auth.callerUser.user.id }, async (tx) => {
      const [locked] = await tx.select({ id: specialistProfiles.id }).from(specialistProfiles)
        .where(and(eq(specialistProfiles.id, ctx.profile.id), eq(specialistProfiles.userId, auth.callerUser.user.id)))
        .for("update").limit(1);
      if (!locked) return false;
      await tx.update(specialistProfiles).set(patch)
        .where(and(eq(specialistProfiles.id, locked.id), eq(specialistProfiles.userId, auth.callerUser.user.id)));
      // Experience is qualification evidence: enqueue in the SAME tx so the
      // re-evaluation event is never lost.
      if (experienceChanged) {
        await enqueueQualificationReEvaluation(
          tx as unknown as Parameters<typeof enqueueQualificationReEvaluation>[0],
          { specialistId: locked.id, reason: "profile_evidence_changed" }
        );
      }
      if (privateAddress !== undefined) {
        await tx.insert(specialistPrivateProfiles).values({ specialistId: locked.id, address: privateAddress })
          .onConflictDoUpdate({ target: specialistPrivateProfiles.specialistId, set: { address: privateAddress, updatedAt: new Date() } });
      }
      if (avatarChanged) await tx.update(users).set({ avatarUrl: avatarValue!, updatedAt: new Date() })
        .where(eq(users.id, auth.callerUser.user.id));
      return true;
    });
    if (!profileSaved) return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل متخصص یافت نشد" }, { status: 404 });

    // ── Persist the real completion score (H-4) ───────────────────────────
    // This PATCH is the main way bio / skills / pricing / work-hours / avatar
    // change, and those are five of the eight completion items. The column
//     `specialist_private_profiles.profile_completion_score` gates the booking ladder,
    // but nothing in application code ever wrote it — it only ever held the
    // seeded value, while both booking gates passed a hard-coded 70.
    try {
      await refreshProfileCompletionScore(db, ctx.profile.id, { kind: "user", subject: auth.callerUser.user.id });
    } catch (error) {
      // Derived score only — the profile update already committed. A failed
      // refresh must never turn a successful save into an error toast; the
      // score is recomputed on the next profile/document write.
      console.warn("[profile-patch] completion refresh failed (non-fatal)", { code: safeServiceErrorCode(error) });
    }

    if (experienceChanged) {
      try {
        await drainQualificationReEvaluations(db, { specialistId: ctx.profile.id, limit: 10 });
      } catch { /* pending rows remain for the next drain */ }
    }

    await logActivity({
      userId: auth.callerUser.user.id,
      action: "specialist_profile_updated",
      entityType: "specialist_profile",
      entityId: ctx.profile.id,
      metadata: { fields: Object.keys(patch), avatarChanged },
    });

    // Fresh context + serialized profile for the response. The save has
    // already committed, so a failure while assembling the response body
    // must not flip it to an error — the client refetches the profile.
    let data: Awaited<ReturnType<typeof fetchSpecialistProfile>> | null = null;
    try {
      const fresh = await getSpecialistContext({
        caller: auth.callerUser.caller,
        user: avatarChanged ? { ...auth.callerUser.user, avatarUrl: avatarValue ?? null } : auth.callerUser.user,
      });
      data = fresh ? await fetchSpecialistProfile(fresh) : null;
    } catch (error) {
      console.warn("[profile-patch] response fetch failed (save committed)", { code: safeServiceErrorCode(error) });
    }

    return NextResponse.json({
      success: true,
      message: "پروفایل با موفقیت به‌روزرسانی شد",
      data,
    });
  } catch (error) {
    // Unexpected DB/RLS/storage faults are server errors, not bad input:
    // log the safe code for diagnosis and answer honestly.
    console.warn("[profile-patch] update failed", { code: safeServiceErrorCode(error) });
    return NextResponse.json(
      { error: "PROFILE_UPDATE_FAILED", message: "ذخیره پروفایل ناموفق بود؛ لحظاتی دیگر دوباره تلاش کنید و اگر مشکل ادامه داشت با پشتیبانی در تماس باشید" },
      { status: 500 }
    );
  }
}
