import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages, specialistProfiles } from "@/db/schema";
import { requireCallerUser } from "../../../../_lib/slice";
import { logActivity } from "../../../../_lib/activity";

// ─── CLEAR CONVERSATION ────────────────────────────────────────────────────
// POST /api/chat/conversations/[id]/clear
//
// Deletes every message in the conversation (both sides) and resets the
// preview. Membership-checked; idempotent.

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id))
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

  await db
    .delete(messages)
    .where(eq(messages.conversationId, conv.id));

  const now = new Date();
  await db
    .update(conversations)
    .set({
      lastMessagePreview: null,
      lastMessageAt: null,
      updatedAt: now,
    })
    .where(eq(conversations.id, conv.id));

  await logActivity({
    userId: auth.callerUser.user.id,
    action: "conversation_cleared",
    entityType: "conversation",
    entityId: conv.id,
  });

  return NextResponse.json({
    success: true,
    message: "گفتگو پاک شد",
    data: { id: conv.id, clearedAt: now.toISOString() },
  });
}
