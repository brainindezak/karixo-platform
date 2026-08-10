import { NextRequest, NextResponse } from "next/server";
import { asc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages, specialistProfiles } from "@/db/schema";
import { requireCallerUser } from "../../_lib/slice";
import { createNotification } from "../../_lib/notify";
import { logActivity } from "../../_lib/activity";

export interface MessageOutput {
  id: string;
  senderId: string;
  content: string;
  createdAt: string;
  isRead: boolean;
}

/** Resolves the conversation's counterpart user id for notifications. */
async function getCounterpartUserId(conversationId: string, callerUserId: string): Promise<string | null> {
  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, conversationId))
    .limit(1);
  if (!conv) return null;
  if (conv.customerId === callerUserId) {
    const [spec] = await db
      .select({ userId: specialistProfiles.userId })
      .from(specialistProfiles)
      .where(eq(specialistProfiles.id, conv.specialistId ?? ""))
      .limit(1);
    return spec?.userId ?? null;
  }
  return conv.customerId;
}

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const url = new URL(req.url);
  const conversationId = url.searchParams.get("conversationId");
  if (!conversationId) {
    return NextResponse.json({ success: true, data: [] });
  }

  // Membership check: caller must belong to the conversation.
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

  // Resolve the caller's specialist profile id if they are a specialist.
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

  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(asc(messages.createdAt));

  return NextResponse.json({
    success: true,
    data: rows.map((m): MessageOutput => ({
      id: m.id,
      senderId: m.senderId,
      content: m.content ?? "",
      createdAt: m.createdAt.toISOString(),
      isRead: m.isRead,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();
    const conversationId = String(body.conversationId ?? "");
    const content = String(body.content ?? "").trim();

    if (!conversationId || !content) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه گفتگو و متن پیام الزامی هستند" },
        { status: 400 }
      );
    }

    // Membership check.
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

    const now = new Date();
    const [msg] = await db
      .insert(messages)
      .values({
        conversationId: conv.id,
        // Sender identity ALWAYS comes from the session — a body senderId is
        // never trusted.
        senderId: auth.callerUser.user.id,
        content,
        messageType: "text",
        createdAt: now,
      })
      .returning();

    // Update the conversation preview.
    await db
      .update(conversations)
      .set({ lastMessagePreview: content.slice(0, 120), lastMessageAt: now, updatedAt: now })
      .where(eq(conversations.id, conv.id));

    // Notify the counterpart + activity log (non-fatal).
    const counterpart = await getCounterpartUserId(conv.id, auth.callerUser.user.id);
    if (counterpart && counterpart !== auth.callerUser.user.id) {
      await createNotification({
        userId: counterpart,
        type: "chat",
        title: "پیام جدید دارید",
        body: content.slice(0, 100),
        link: "/chat",
      });
    }
    await logActivity({
      userId: auth.callerUser.user.id,
      action: "message_sent",
      entityType: "conversation",
      entityId: conv.id,
      metadata: { conversationId: conv.id },
    });

    return NextResponse.json({
      success: true,
      data: {
        id: msg.id,
        senderId: msg.senderId,
        content: msg.content ?? "",
        createdAt: msg.createdAt.toISOString(),
        isRead: msg.isRead,
      } satisfies MessageOutput,
    });
  } catch {
    return NextResponse.json(
      { error: "MESSAGE_ERROR", message: "خطا در ارسال پیام" },
      { status: 400 }
    );
  }
}
