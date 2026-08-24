import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  sessions,
  clientProfiles,
  specialistProfiles,
  notifications,
  favorites,
  accountDeletions,
  requests,
  payments,
} from "@/db/schema";
import { requireCallerUser } from "@/app/api/_lib/slice";
import { logActivity } from "@/app/api/_lib/activity";

// ─── KARIXO ACCOUNT DELETION ───────────────────────────────────────────────
// Allows a user to request deletion of their account.
//
// What gets deleted/anonymized:
//   - Personal info (name, email, avatar) → anonymized
//   - Sessions → revoked
//   - Notifications → deleted
//   - Favorites → deleted
//   - OTP data → cleared
//
// What is preserved (legal/operational requirement):
//   - Financial records (payments, transactions, ledger) → immutable
//   - Messages → preserved for dispute resolution
//   - Reviews → preserved (anonymized reviewer name)
//   - Requests/Offers → preserved for audit
//   - Verification documents → preserved for compliance
//
// Security:
//   - Only the account owner can delete their account
//   - Requires valid session
//   - Idempotent (repeated requests are harmless)
//   - All sessions are revoked after deletion
//   - Audit trail is preserved

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json().catch(() => ({}));
    const reason = body.reason ? String(body.reason).trim().slice(0, 500) : null;

    const userId = auth.callerUser.user.id;

    // Check if deletion already requested
    const [existingDeletion] = await db
      .select({ id: accountDeletions.id, status: accountDeletions.status })
      .from(accountDeletions)
      .where(eq(accountDeletions.userId, userId))
      .limit(1);

    if (existingDeletion && existingDeletion.status === "processing") {
      return NextResponse.json({
        success: true,
        message: "درخواست حذف حساب شما در حال پردازش است.",
        data: { status: "processing" },
      });
    }

    if (existingDeletion && existingDeletion.status === "completed") {
      return NextResponse.json({
        success: true,
        message: "حساب شما قبلاً حذف شده است.",
        data: { status: "completed" },
      });
    }

    // Check for active financial obligations before deletion
    const activeStatuses = [
      "waiting_payment",
      "payment_confirmed",
      "contact_unlocked",
      "service_started",
      "service_completed",
      "customer_confirmed",
      "waiting_settlement",
    ];
    const [activeRequest] = await db
      .select({ id: requests.id })
      .from(requests)
      .where(
        and(
          eq(requests.userId, userId),
          inArray(requests.status, activeStatuses as never[])
        )
      )
      .limit(1);

    if (activeRequest) {
      return NextResponse.json(
        {
          error: "ACTIVE_PROJECT",
          message:
            "شما پروژه فعال با پرداخت در جریان دارید. لطفاً ابتدا پروژه‌های فعال را تکمیل یا لغو کنید.",
        },
        { status: 409 }
      );
    }

    // ── Transactionally consistent deletion ─────────────────────────────
    // Every related database mutation happens inside ONE transaction: either
    // the account is fully anonymized, its sessions revoked, and the deletion
    // record completed — or nothing changed and the request can be retried.
    // A partial deletion (anonymized user but live sessions, or a "completed"
    // record with personal data still present) is impossible.
    await db.transaction(async (tx) => {
      // Deletion request record (idempotent).
      if (!existingDeletion) {
        await tx.insert(accountDeletions).values({
          userId,
          reason,
          status: "requested",
        });
      }

      // Anonymize personal data.
      await tx
        .update(users)
        .set({
          firstName: "کاربر حذف‌شده",
          lastName: "",
          email: null,
          avatarUrl: null,
          otpCode: null,
          otpExpiresAt: null,
          refreshToken: null,
          isActive: false,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      // Revoke all sessions (inside the SAME transaction so a deleted user
      // can never keep an authenticated session).
      await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.userId, userId));

      // Delete non-essential personal data.
      await tx.delete(notifications).where(eq(notifications.userId, userId));
      await tx.delete(favorites).where(eq(favorites.userId, userId));

      // Client profile personal data (preserve the row for FK integrity).
      await tx
        .update(clientProfiles)
        .set({
          nationalCode: null,
          birthDate: null,
          address: null,
          postalCode: null,
          updatedAt: new Date(),
        })
        .where(eq(clientProfiles.userId, userId));

      // Specialist profile personal data (preserve the row for FK integrity).
      await tx
        .update(specialistProfiles)
        .set({
          nationalCode: null,
          address: null,
          bio: null,
          updatedAt: new Date(),
        })
        .where(eq(specialistProfiles.userId, userId));

      // Mark completed only after every step above has succeeded.
      await tx
        .update(accountDeletions)
        .set({ status: "completed", processedAt: new Date() })
        .where(eq(accountDeletions.userId, userId));
    });

    // ── Audit trail ─────────────────────────────────────────────────────
    await logActivity({
      userId,
      action: "account_deleted",
      entityType: "user",
      entityId: userId,
      metadata: { reason },
    });

    return NextResponse.json({
      success: true,
      message:
        "حساب شما با موفقیت حذف شد. اطلاعات مالی طبق مقررات نگهداری می‌شود. امیدواریم دوباره شما را ببینیم.",
      data: { status: "completed" },
    });
  } catch (err) {
    console.error("[account-deletion] Error:", err);
    return NextResponse.json(
      { error: "DELETION_ERROR", message: "خطا در حذف حساب" },
      { status: 500 }
    );
  }
}
