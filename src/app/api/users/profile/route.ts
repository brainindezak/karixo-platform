import { storedFileIdFromAccessPath } from "../../_lib/files";
import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users, clientProfiles, provinces, cities, specialistProfiles, specialistOnboardingIdentity } from "@/db/schema";
import { requireCallerUser } from "../../_lib/slice";
import { logActivity } from "../../_lib/activity";
import { withRlsUserTransaction } from "@/db/rls-identity";
import { safeServiceErrorCode } from "@/core/observability/error-code";

// ─── KARIXO USER PROFILE API (M14 hardening) ───────────────────────────────
// PATCH /api/users/profile
//
// The shared profile page (/profile) persists through this endpoint — the
// users table is the single source of truth:
//   - first_name / last_name / email   → users
//   - address                          → client_profiles (auto-created)
//   - avatar_url                       → users (URL from the global upload
//     pipeline — the raw file never reaches this endpoint)
//
// Identity comes from the session; a client-supplied user id is never
// trusted.

const MAX_NAME = 100;
const MAX_EMAIL = 255;
const MAX_ADDRESS = 500;
const MAX_AVATAR = 500;
const profileFields = { address: clientProfiles.address, provinceId: clientProfiles.provinceId, cityId: clientProfiles.cityId };
const editableFields = ["firstName", "lastName", "email", "avatarUrl", "address", "provinceId", "cityId", "showPhoneInChat"] as const;

function isSafeAvatarUrl(url: string): boolean {
  return (
    !!storedFileIdFromAccessPath(url) || url.startsWith("/mock-storage/") ||
    url.startsWith("https://")
  );
}

function validationError(message: string) {
  return NextResponse.json(
    { error: "VALIDATION_ERROR", message },
    { status: 400 }
  );
}

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const snapshot = await withRlsUserTransaction(db, { kind: "user", subject: auth.callerUser.user.id }, async (tx) => {
    const [user] = await tx.select({
      id: users.id, phone: users.phone, firstName: users.firstName, lastName: users.lastName,
      email: users.email, avatarUrl: users.avatarUrl, showPhoneInChat: users.showPhoneInChat,
    }).from(users).where(eq(users.id, auth.callerUser.user.id)).limit(1);
    const [profile] = await tx.select(profileFields).from(clientProfiles)
      .where(eq(clientProfiles.userId, auth.callerUser.user.id)).limit(1);
    // A specialist's legal name is locked once the live Shahkar + PersonInfo
    // inquiries have verified (names come from PersonInfo, never from the
    // client). The DB trigger enforces the same rule; this flag drives the UI.
    let namesLocked = false;
    if (auth.callerUser.user.role === "specialist") {
      const [sp] = await tx.select({ id: specialistProfiles.id }).from(specialistProfiles)
        .where(eq(specialistProfiles.userId, auth.callerUser.user.id)).limit(1);
      if (sp) {
        const [ev] = await tx.select({
          status: specialistOnboardingIdentity.status,
          shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
          personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
          providerSource: specialistOnboardingIdentity.providerSource,
          providerCaseId: specialistOnboardingIdentity.providerCaseId,
          verifiedAt: specialistOnboardingIdentity.verifiedAt,
        }).from(specialistOnboardingIdentity)
          .where(eq(specialistOnboardingIdentity.specialistId, sp.id)).limit(1);
        namesLocked = !!ev && ev.status === "verified" && ev.shahkarStatus === "verified" &&
          ev.personInfoStatus === "verified" && ev.providerSource === "apiir-live" &&
          Boolean(ev.providerCaseId) && ev.verifiedAt instanceof Date;
      }
    }
    return { user, profile, namesLocked };
  });
  const { user, profile, namesLocked } = snapshot;

  if (!user) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "کاربر یافت نشد" },
      { status: 404 }
    );
  }

  return NextResponse.json({
    success: true,
    data: {
      id: user.id,
      firstName: user.firstName ?? null,
      lastName: user.lastName ?? null,
      phone: user.phone,
      email: user.email ?? null,
      avatarUrl: user.avatarUrl ?? null,
      showPhoneInChat: user.showPhoneInChat === true,
      address: profile?.address ?? null,
      provinceId: profile?.provinceId ?? null,
      cityId: profile?.cityId ?? null,
      namesLocked,
    },
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return validationError("بدنه درخواست معتبر نیست");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return validationError("بدنه درخواست معتبر نیست");
  }
  const input = body as Record<string, unknown>;
  const unknownFields = Object.keys(input).filter((key) => !(editableFields as readonly string[]).includes(key));
  if (unknownFields.length > 0) {
    return NextResponse.json({ error: "FORBIDDEN_FIELD", message: "تغییر این فیلد از مسیر پروفایل مجاز نیست" }, { status: 400 });
  }
  if (Object.keys(input).length === 0) {
    return validationError("هیچ تغییری ارسال نشده است");
  }

  const patch: Partial<typeof users.$inferInsert> = {};
  if (input.firstName !== undefined) {
    const firstName = String(input.firstName).trim().slice(0, MAX_NAME);
    if (!firstName) return validationError("نام نمی‌تواند خالی باشد");
    patch.firstName = firstName;
  }
  if (input.lastName !== undefined) {
    const lastName = String(input.lastName).trim().slice(0, MAX_NAME);
    if (!lastName) return validationError("نام خانوادگی نمی‌تواند خالی باشد");
    patch.lastName = lastName;
  }
  if (input.showPhoneInChat !== undefined) {
    // Chat phone visibility default (0138): strict boolean only, OFF unless
    // the owner explicitly turns it on. Per-conversation overrides in chat
    // still win over this global default.
    if (typeof input.showPhoneInChat !== "boolean") {
      return validationError("وضعیت نمایش شماره در چت باید روشن یا خاموش باشد");
    }
    patch.showPhoneInChat = input.showPhoneInChat;
  }
  if (input.email !== undefined) {
    const email = String(input.email ?? "").trim().slice(0, MAX_EMAIL);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return validationError("ایمیل معتبر نیست");
    }
    patch.email = email || null;
  }
  if (input.avatarUrl !== undefined) {
    if (input.avatarUrl === null) patch.avatarUrl = null;
    else if (auth.callerUser.user.role === "specialist") {
      return NextResponse.json({
        error: "PHOTO_REVIEW_REQUIRED",
        message: "تصویر پروفایل متخصص فقط پس از تایید از مرکز اعتماد منتشر می‌شود",
      }, { status: 403 });
    } else if (typeof input.avatarUrl === "string" && input.avatarUrl.length <= MAX_AVATAR && isSafeAvatarUrl(input.avatarUrl)) patch.avatarUrl = input.avatarUrl;
    else return validationError("آدرس تصویر پروفایل نامعتبر است");
  }

  const hasClientProfileChanges = ["address", "provinceId", "cityId"].some((key) => Object.hasOwn(input, key));
  const now = new Date();

  try {
    const updated = await withRlsUserTransaction(db, { kind: "user", subject: auth.callerUser.user.id }, async (tx) => {
      const userId = auth.callerUser.user.id;
      const [locked] = await tx.select({ id: users.id, firstName: users.firstName, lastName: users.lastName })
        .from(users).where(eq(users.id, userId)).for("update").limit(1);
      if (!locked) return { kind: "not-found" as const };

      // Inquiry-derived legal names are immutable for specialists (mirrors the
      // DB trigger from migration 0122, with a clean 403 instead of a 500).
      const nameChangeRequested =
        (patch.firstName !== undefined && patch.firstName !== (locked.firstName ?? "")) ||
        (patch.lastName !== undefined && patch.lastName !== (locked.lastName ?? ""));
      if (nameChangeRequested && auth.callerUser.user.role === "specialist") {
        const [sp] = await tx.select({ id: specialistProfiles.id }).from(specialistProfiles)
          .where(eq(specialistProfiles.userId, userId)).limit(1);
        if (sp) {
          const [ev] = await tx.select({
            status: specialistOnboardingIdentity.status,
            shahkarStatus: specialistOnboardingIdentity.shahkarStatus,
            personInfoStatus: specialistOnboardingIdentity.personInfoStatus,
            providerSource: specialistOnboardingIdentity.providerSource,
            providerCaseId: specialistOnboardingIdentity.providerCaseId,
            verifiedAt: specialistOnboardingIdentity.verifiedAt,
          }).from(specialistOnboardingIdentity)
            .where(eq(specialistOnboardingIdentity.specialistId, sp.id)).limit(1);
          const namesLocked = !!ev && ev.status === "verified" && ev.shahkarStatus === "verified" &&
            ev.personInfoStatus === "verified" && ev.providerSource === "apiir-live" &&
            Boolean(ev.providerCaseId) && ev.verifiedAt instanceof Date;
          if (namesLocked) return { kind: "name-locked" as const };
        }
      }

      if (Object.keys(patch).length > 0) {
        await tx.update(users).set({ ...patch, updatedAt: now }).where(eq(users.id, userId));
      }

      if (hasClientProfileChanges) {
        const [existing] = await tx.select({ id: clientProfiles.id })
          .from(clientProfiles).where(eq(clientProfiles.userId, userId)).for("update").limit(1);

        let provinceId: string | null | undefined;
        let cityId: string | null | undefined;
        if (input.provinceId !== undefined) {
          provinceId = input.provinceId ? String(input.provinceId).slice(0, 100) : null;
        }
        if (input.cityId !== undefined) {
          cityId = input.cityId ? String(input.cityId).slice(0, 100) : null;
        }

        // Validate geography before writing. The client picker submits the
        // stable province/city ids; an unknown id or a city from another
        // province is a validation error, not a 500 and not a silent FK 400.
        if (provinceId) {
          const [province] = await tx.select({ id: provinces.id }).from(provinces)
            .where(eq(provinces.id, provinceId)).limit(1);
          if (!province) return { kind: "invalid-location" as const };
        }
        if (cityId) {
          const [city] = await tx.select({ id: cities.id, provinceId: cities.provinceId }).from(cities)
            .where(eq(cities.id, cityId)).limit(1);
          if (!city) return { kind: "invalid-location" as const };
          if (input.provinceId === null) return { kind: "invalid-location" as const };
          if (provinceId && city.provinceId !== provinceId) return { kind: "invalid-location" as const };
          // A city implies its province when the caller sends only the city.
          if (!provinceId) provinceId = city.provinceId;
        }

        const clientId = existing?.id ?? `cli_${userId}`;
        // Drizzle 0.45 emits every column (using `default` for omitted ones) on
        // INSERT. The runtime role holds column-level INSERT grants only, so the
        // generated statement would needlessly require grants on counters and
        // identity fields the profile API never sets. Insert the two columns
        // this route actually owns and keep the boundary tight.
        if (!existing) {
          await tx.execute(sql`
            insert into client_profiles (id, user_id)
            values (${clientId}, ${userId})
            on conflict do nothing
          `);
        }
        const profilePatch: Partial<typeof clientProfiles.$inferInsert> = {};
        if (input.address !== undefined) profilePatch.address = String(input.address ?? "").trim().slice(0, MAX_ADDRESS) || null;
        if (provinceId !== undefined) profilePatch.provinceId = provinceId;
        if (cityId !== undefined) profilePatch.cityId = cityId;
        if (Object.keys(profilePatch).length > 0) {
          await tx.update(clientProfiles).set({ ...profilePatch, updatedAt: now }).where(eq(clientProfiles.userId, userId));
        }
      }

      const [freshUser] = await tx.select({
        id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email, avatarUrl: users.avatarUrl, showPhoneInChat: users.showPhoneInChat,
      }).from(users).where(eq(users.id, userId)).limit(1);
      const [freshProfile] = await tx.select(profileFields).from(clientProfiles).where(eq(clientProfiles.userId, userId)).limit(1);
      return { kind: "ok" as const, freshUser, freshProfile };
    });

    if (updated.kind === "name-locked") {
      return NextResponse.json({
        error: "LEGAL_NAME_LOCKED",
        message: "نام و نام خانوادگی متخصص از استعلام هویتی ثبت احوال تعیین شده و قابل تغییر نیست",
      }, { status: 403 });
    }
    if (updated.kind === "invalid-location") {
      return validationError("استان یا شهر انتخاب‌شده معتبر نیست");
    }
    if (updated.kind === "not-found") {
      return NextResponse.json({ error: "NOT_FOUND", message: "کاربر یافت نشد" }, { status: 404 });
    }

    await logActivity({
      userId: auth.callerUser.user.id,
      action: "profile_updated",
      entityType: "user",
      entityId: auth.callerUser.user.id,
      metadata: { fields: editableFields.filter((key) => Object.hasOwn(input, key)) },
    });

    return NextResponse.json({
      success: true,
      message: "پروفایل با موفقیت به‌روزرسانی شد",
      data: {
        id: updated.freshUser?.id,
        firstName: updated.freshUser?.firstName ?? null,
        lastName: updated.freshUser?.lastName ?? null,
        email: updated.freshUser?.email ?? null,
        avatarUrl: updated.freshUser?.avatarUrl ?? null,
        showPhoneInChat: updated.freshUser?.showPhoneInChat === true,
        address: updated.freshProfile?.address ?? null,
        provinceId: updated.freshProfile?.provinceId ?? null,
        cityId: updated.freshProfile?.cityId ?? null,
      },
    });
  } catch (error) {
    // Backstop: the 0122 name-lock trigger rejecting a raced change surfaces
    // as a clean 403, not a 500.
    const code = (error as { code?: unknown })?.code;
    const message = error instanceof Error ? error.message : "";
    if (code === "42501" || message.includes("legal name is locked")) {
      return NextResponse.json({
        error: "LEGAL_NAME_LOCKED",
        message: "نام و نام خانوادگی متخصص از استعلام هویتی ثبت احوال تعیین شده و قابل تغییر نیست",
      }, { status: 403 });
    }
    // Never turn a database/internal failure into a 400. Log only a bounded
    console.error("Profile update failed", { code: safeServiceErrorCode(error) });
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: "به‌روزرسانی پروفایل انجام نشد؛ دوباره تلاش کنید" },
      { status: 500 }
    );
  }
}
