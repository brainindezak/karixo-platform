import { storedFileIdFromAccessPath } from "../../_lib/files";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, clientProfiles } from "@/db/schema";
import { ensureClientProfile, requireCallerUser } from "../../_lib/slice";
import { logActivity } from "../../_lib/activity";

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

function isSafeAvatarUrl(url: string): boolean {
  return (
    !!storedFileIdFromAccessPath(url) || url.startsWith("/mock-storage/") ||
    url.startsWith("https://") ||
    url.startsWith("http://")
  );
}

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, auth.callerUser.user.id))
    .limit(1);
  const [profile] = await db
    .select()
    .from(clientProfiles)
    .where(eq(clientProfiles.userId, auth.callerUser.user.id))
    .limit(1);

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
      address: profile?.address ?? null,
      nationalCode: profile?.nationalCode ?? null,
      provinceId: profile?.provinceId ?? null,
      cityId: profile?.cityId ?? null,
    },
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();

    const patch: Partial<typeof users.$inferInsert> = {};

    if (body.firstName !== undefined) {
      const firstName = String(body.firstName).trim().slice(0, MAX_NAME);
      if (!firstName) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "نام نمی‌تواند خالی باشد" },
          { status: 400 }
        );
      }
      patch.firstName = firstName;
    }
    if (body.lastName !== undefined) {
      const lastName = String(body.lastName).trim().slice(0, MAX_NAME);
      if (!lastName) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "نام خانوادگی نمی‌تواند خالی باشد" },
          { status: 400 }
        );
      }
      patch.lastName = lastName;
    }
    if (body.email !== undefined) {
      const email = String(body.email ?? "").trim().slice(0, MAX_EMAIL);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "ایمیل معتبر نیست" },
          { status: 400 }
        );
      }
      patch.email = email || null;
    }
    if (body.avatarUrl !== undefined) {
      if (body.avatarUrl === null) {
        patch.avatarUrl = null;
      } else if (
        typeof body.avatarUrl === "string" &&
        body.avatarUrl.length <= MAX_AVATAR &&
        isSafeAvatarUrl(body.avatarUrl)
      ) {
        patch.avatarUrl = body.avatarUrl;
      } else {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "آدرس تصویر پروفایل نامعتبر است" },
          { status: 400 }
        );
      }
    }

    if (Object.keys(patch).length > 0) {
      await db
        .update(users)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(users.id, auth.callerUser.user.id));
    }

    // Address + national code + geography live on the (auto-created) client
    // profile.
    if (
      body.address !== undefined ||
      body.nationalCode !== undefined ||
      body.provinceId !== undefined ||
      body.cityId !== undefined
    ) {
      const clientId = await ensureClientProfile(auth.callerUser.user.id);

      const profilePatch: Partial<typeof clientProfiles.$inferInsert> = {};
      if (body.address !== undefined) {
        profilePatch.address =
          String(body.address ?? "").trim().slice(0, MAX_ADDRESS) || null;
      }
      if (body.nationalCode !== undefined) {
        const nationalCode = String(body.nationalCode ?? "").replace(/\D/g, "").slice(0, 10);
        if (nationalCode && !/^\d{10}$/.test(nationalCode)) {
          return NextResponse.json(
            { error: "VALIDATION_ERROR", message: "کد ملی باید ۱۰ رقم باشد" },
            { status: 400 }
          );
        }
        profilePatch.nationalCode = nationalCode || null;
      }
      if (body.provinceId !== undefined) {
        profilePatch.provinceId = body.provinceId ? String(body.provinceId).slice(0, 100) : null;
      }
      if (body.cityId !== undefined) {
        profilePatch.cityId = body.cityId ? String(body.cityId).slice(0, 100) : null;
      }
      if (Object.keys(profilePatch).length > 0) {
        profilePatch.updatedAt = new Date();
        await db
          .update(clientProfiles)
          .set(profilePatch)
          .where(eq(clientProfiles.id, clientId));
      }
    }

    await logActivity({
      userId: auth.callerUser.user.id,
      action: "profile_updated",
      entityType: "user",
      entityId: auth.callerUser.user.id,
      metadata: { fields: Object.keys(body) },
    });

    const [freshUser] = await db
      .select()
      .from(users)
      .where(eq(users.id, auth.callerUser.user.id))
      .limit(1);
    const [freshProfile] = await db
      .select()
      .from(clientProfiles)
      .where(eq(clientProfiles.userId, auth.callerUser.user.id))
      .limit(1);

    return NextResponse.json({
      success: true,
      message: "پروفایل با موفقیت به‌روزرسانی شد",
      data: {
        id: freshUser?.id,
        firstName: freshUser?.firstName ?? null,
        lastName: freshUser?.lastName ?? null,
        email: freshUser?.email ?? null,
        avatarUrl: freshUser?.avatarUrl ?? null,
        address: freshProfile?.address ?? null,
        nationalCode: freshProfile?.nationalCode ?? null,
        provinceId: freshProfile?.provinceId ?? null,
        cityId: freshProfile?.cityId ?? null,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات پروفایل معتبر نیست" },
      { status: 400 }
    );
  }
}
