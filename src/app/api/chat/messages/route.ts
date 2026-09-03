import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages, specialistProfiles, userBlocks, requests, bookings, chatSecurityLogs } from "@/db/schema";
import { requireCallerUser } from "../../_lib/slice";
import { createNotification } from "../../_lib/notify";
import { logActivity } from "../../_lib/activity";
import { detectCircumvention, isConversationBeforeContract } from "@/core/booking/antiCircumvention";

export interface MessageOutput {
  id: string;
  senderId: string;
  content: string;
  attachmentUrl: string | null;
  attachmentType: string | null;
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
      attachmentUrl: m.attachmentUrl,
      attachmentType: m.attachmentType,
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
    if (content.length > 2000) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "متن پیام حداکثر ۲۰۰۰ کاراکتر می‌تواند باشد" },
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

    // Block enforcement: a block in EITHER direction freezes the channel.
    const counterpartUserId = await getCounterpartUserId(conv.id, auth.callerUser.user.id);
    if (counterpartUserId) {
      const [blocked] = await db
        .select({ id: userBlocks.id })
        .from(userBlocks)
        .where(
          or(
            and(
              eq(userBlocks.blockerId, auth.callerUser.user.id),
              eq(userBlocks.blockedId, counterpartUserId)
            ),
            and(
              eq(userBlocks.blockerId, counterpartUserId),
              eq(userBlocks.blockedId, auth.callerUser.user.id)
            )
          )
        )
        .limit(1);
      if (blocked) {
        return NextResponse.json(
          { error: "CONVERSATION_BLOCKED", message: "این گفتگو مسدود شده است و امکان ارسال پیام وجود ندارد" },
          { status: 403 }
        );
      }
    }

    // ── Phase 3: Anti Circumvention Protection ─────────────────────────────
    // Check if conversation is before contract/payment
    let isBeforeContract = true;
    try {
      if (conv.requestId) {
        const [reqData] = await db.select({ status: requests.status }).from(requests).where(eq(requests.id, conv.requestId)).limit(1);
        if (reqData) {
          isBeforeContract = isConversationBeforeContract(reqData.status, undefined);
        }
      }
      if (conv.bookingId) {
        const [bookData] = await db.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, conv.bookingId)).limit(1);
        if (bookData) {
          isBeforeContract = isBeforeContract && isConversationBeforeContract(undefined, bookData.status);
        }
      }
    } catch {}

    const circumvention = detectCircumvention(content, isBeforeContract);
    if (circumvention.detected) {
      // Log to security logs
      try {
        await db.insert(chatSecurityLogs).values({
          conversationId: conv.id,
          bookingId: conv.bookingId || null,
          requestId: conv.requestId || null,
          senderId: auth.callerUser.user.id,
          messageContent: content.slice(0, 500),
          detectedType: circumvention.type,
          detectedValue: circumvention.value?.slice(0, 200) || null,
          riskLevel: circumvention.riskLevel,
          actionTaken: circumvention.shouldBlock ? "block" : "flag",
          isBeforeContract,
        } as any);
      } catch (e) {
        console.warn("Failed to log chat security", e);
      }

      // If shouldWarn, include warning in response but still allow message (not too strict)
      // We will add warning to message metadata via activity log
      await logActivity({
        userId: auth.callerUser.user.id,
        action: "chat_circumvention_flagged",
        entityType: "conversation",
        entityId: conv.id,
        metadata: {
          detectedType: circumvention.type,
          detectedValue: circumvention.value,
          riskLevel: circumvention.riskLevel,
          isBeforeContract,
        },
      });
    }

    // Optional attachment metadata (URLs from the global upload endpoint).
    const attachmentUrl = body.attachmentUrl
      ? String(body.attachmentUrl).trim().slice(0, 500)
      : null;
    const attachmentType = body.attachmentType
      ? String(body.attachmentType).trim().slice(0, 50)
      : null;

    const now = new Date();
    const [msg] = await db
      .insert(messages)
      .values({
        conversationId: conv.id,
        // Sender identity ALWAYS comes from the session — a body senderId is
        // never trusted.
        senderId: auth.callerUser.user.id,
        content,
        messageType: attachmentUrl ? "attachment" : "text",
        attachmentUrl,
        attachmentType,
        createdAt: now,
      })
      .returning();

    // Update the conversation preview.
    const preview = attachmentUrl
      ? attachmentType?.startsWith("image/")
        ? "[تصویر]"
        : "[فایل]"
      : content.slice(0, 120);
    await db
      .update(conversations)
      .set({ lastMessagePreview: preview, lastMessageAt: now, updatedAt: now })
      .where(eq(conversations.id, conv.id));

    // Notify the counterpart + activity log (non-fatal).
    const counterpart = counterpartUserId;
    if (counterpart && counterpart !== auth.callerUser.user.id) {
      await createNotification({
        userId: counterpart,
        type: "chat",
        title: "پیام جدید دارید",
        body: preview.slice(0, 100),
        link: "/chat",
      });
    }
    await logActivity({
      userId: auth.callerUser.user.id,
      action: "message_sent",
      entityType: "conversation",
      entityId: conv.id,
      metadata: { conversationId: conv.id, attachment: Boolean(attachmentUrl) },
    });

    const responseData: any = {
      id: msg.id,
      senderId: msg.senderId,
      content: msg.content ?? "",
      attachmentUrl: msg.attachmentUrl,
      attachmentType: msg.attachmentType,
      createdAt: msg.createdAt.toISOString(),
      isRead: msg.isRead,
    };

    // If circumvention detected, add warning (but still deliver message)
    if (typeof circumvention !== "undefined" && circumvention.detected && circumvention.shouldWarn) {
      responseData.warning = circumvention.messageFa;
      responseData.circumventionDetected = {
        type: circumvention.type,
        riskLevel: circumvention.riskLevel,
      };
    }

    return NextResponse.json({
      success: true,
      data: responseData,
    });
  } catch {
    return NextResponse.json(
      { error: "MESSAGE_ERROR", message: "خطا در ارسال پیام" },
      { status: 400 }
    );
  }
}
