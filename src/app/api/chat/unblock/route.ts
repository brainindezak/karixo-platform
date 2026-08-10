import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, specialistProfiles, userBlocks } from "@/db/schema";
import { requireCallerUser } from "../../_lib/slice";
import { logActivity } from "../../_lib/activity";

// ─── UNBLOCK USER FROM CHAT ─────────────────────────────────────────────────
// POST /api/chat/unblock  { conversationId }
//
// Removes the block the caller placed on the conversation counterpart.

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();
    const conversationId = String(body.conversationId ?? "");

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

    // Membership check.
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

    // Resolve the counterpart to target the exact block row.
    let counterpart: string | null = null;
    if (conv.customerId === auth.callerUser.user.id) {
      const [profile] = await db
        .select({ userId: specialistProfiles.userId })
        .from(specialistProfiles)
        .where(eq(specialistProfiles.id, conv.specialistId ?? ""))
        .limit(1);
      counterpart = profile?.userId ?? null;
    } else {
      counterpart = conv.customerId;
    }

    if (counterpart) {
      await db
        .delete(userBlocks)
        .where(
          and(
            eq(userBlocks.blockerId, auth.callerUser.user.id),
            eq(userBlocks.blockedId, counterpart)
          )
        );
    }

    await logActivity({
      userId: auth.callerUser.user.id,
      action: "user_unblocked",
      entityType: "conversation",
      entityId: conv.id,
      metadata: { blockedUserId: counterpart },
    });

    return NextResponse.json({
      success: true,
      message: "مسدودیت برداشته شد",
      data: { conversationId: conv.id },
    });
  } catch {
    return NextResponse.json(
      { error: "UNBLOCK_ERROR", message: "خطا در برداشتن مسدودیت" },
      { status: 400 }
    );
  }
}
