import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, specialistProfiles, userBlocks } from "@/db/schema";
import { requireCallerUser } from "../../_lib/slice";
import { logActivity } from "../../_lib/activity";

// ─── BLOCK USER FROM CHAT ───────────────────────────────────────────────────
// POST /api/chat/block  { conversationId, reason? }
//
// Blocks the conversation counterpart (membership-checked). While a block
// exists in either direction, message sending is rejected (messages POST).

async function resolveCounterpart(
  conv: typeof conversations.$inferSelect,
  callerUserId: string,
  callerRole: string
): Promise<string | null> {
  if (conv.customerId === callerUserId) {
    if (!conv.specialistId) return null;
    const [profile] = await db
      .select({ userId: specialistProfiles.userId })
      .from(specialistProfiles)
      .where(eq(specialistProfiles.id, conv.specialistId))
      .limit(1);
    return profile?.userId ?? null;
  }
  return conv.customerId;
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();
    const conversationId = String(body.conversationId ?? "");
    const reason = String(body.reason ?? "").trim().slice(0, 200) || null;

    if (!conversationId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه گفتگو الزامی است" },
        { status: 400 }
      );
    }

    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, conversationId))
      .limit(1);
    if (!conv) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "گفتگو یافت نشد" },
        { status: 404 }
      );
    }

    let callerProfileId: string | null = null;
    if (auth.callerUser.user.role === "specialist") {
      const [profile] = await db
        .select({ id: specialistProfiles.id })
        .from(specialistProfiles)
        .where(eq(specialistProfiles.userId, auth.callerUser.user.id))
        .limit(1);
      callerProfileId = profile?.id ?? null;
    }
    const isCustomer = conv.customerId === auth.callerUser.user.id;
    const isSpecialist = callerProfileId !== null && conv.specialistId === callerProfileId;
    if (!isCustomer && !isSpecialist) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "شما عضو این گفتگو نیستید" },
        { status: 403 }
      );
    }

    const counterpart = await resolveCounterpart(conv, auth.callerUser.user.id, auth.callerUser.user.role);
    if (!counterpart) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "طرف مقابل گفتگو یافت نشد" },
        { status: 400 }
      );
    }
    if (counterpart === auth.callerUser.user.id) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "نمی‌توانید خودتان را مسدود کنید" },
        { status: 400 }
      );
    }

    await db
      .insert(userBlocks)
      .values({
        blockerId: auth.callerUser.user.id,
        blockedId: counterpart,
        conversationId: conv.id,
        reason,
      })
      .onConflictDoNothing();

    await logActivity({
      userId: auth.callerUser.user.id,
      action: "user_blocked",
      entityType: "conversation",
      entityId: conv.id,
      metadata: { blockedUserId: counterpart, reason },
    });

    return NextResponse.json({
      success: true,
      message: "کاربر مسدود شد. دیگر پیامی از او دریافت نمی‌کنید.",
      data: { conversationId: conv.id, blockedUserId: counterpart },
    });
  } catch {
    return NextResponse.json(
      { error: "BLOCK_ERROR", message: "خطا در مسدودسازی کاربر" },
      { status: 400 }
    );
  }
}
