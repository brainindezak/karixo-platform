import { NextRequest, NextResponse } from "next/server";
import { and, count, desc, eq, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages, requests, specialistProfiles, users, userBlocks, serviceContracts } from "@/db/schema";
import { isContactUnlocked } from "@/core/finance/contactUnlock";
import { requireCallerUser } from "../../_lib/slice";

export interface ConversationOutput {
  id: string;
  participantIds: string[];
  participantName: string;
  participantRole: string;
  participantAvatar: string | null;
  /** The counterpart's platform user id (for profile links / blocking). */
  counterpartUserId: string | null;
  /** The counterpart's specialist profile id (when they are a specialist). */
  counterpartProfileId: string | null;
  /** Contact is revealed once the request payment is confirmed. */
  contactUnlocked: boolean;
  /** Counterpart phone — only when contactUnlocked. */
  counterpartPhone: string | null;
  isBlocked: boolean;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  relatedRequestId: string | null;
  relatedRequestTitle: string | null;
  relatedRequestStatus: string | null;
}

/** @deprecated Use isContactUnlocked with the contract payment policy. */
export const CONTACT_UNLOCKED_STATUSES = [
  "payment_confirmed",
  "contact_unlocked",
  "service_started",
  "service_completed",
  "customer_confirmed",
  "waiting_settlement",
  "settled",
];

/** Conversations the caller belongs to, serialized to the UI contract. */
export async function getConversationsForCaller(userId: string, role: string) {
  // Specialist callers are identified by their user id; resolve their
  // profile id to match conversations.specialistId.
  let specialistProfileId: string | null = null;
  if (role === "specialist") {
    const [profile] = await db
      .select({ id: specialistProfiles.id })
      .from(specialistProfiles)
      .where(eq(specialistProfiles.userId, userId))
      .limit(1);
    specialistProfileId = profile?.id ?? null;
  }

  const convRows = await db
    .select({
      conversation: conversations,
      requestTitle: requests.title,
      requestStatus: requests.status,
      contactUnlockRule: serviceContracts.contactUnlockRule,
    })
    .from(conversations)
    .leftJoin(requests, eq(conversations.requestId, requests.id))
    .leftJoin(serviceContracts, eq(serviceContracts.requestId, requests.id))
    .where(
      or(
        eq(conversations.customerId, userId),
        ...(specialistProfileId ? [eq(conversations.specialistId, specialistProfileId)] : [])
      )
    )
    .orderBy(desc(conversations.updatedAt));

  // Unread counts for the batch (messages to the caller that are unread).
  // Unread count = messages FROM THE OTHER PARTICIPANT that the caller has
  // not read yet.
  const unreadRows = await db
    .select({ conversationId: messages.conversationId, value: count() })
    .from(messages)
    .where(and(eq(messages.isRead, false), ne(messages.senderId, userId)))
    .groupBy(messages.conversationId);
  const unreadByConv = new Map(unreadRows.map((r) => [r.conversationId, Number(r.value)]));

  // Resolve display names + phones: customer (users by id) + specialist
  // (profile → user).
  const customerIds = [...new Set(convRows.map((r) => r.conversation.customerId).filter(Boolean))];
  const customerUsers = new Map<string, { firstName: string | null; lastName: string | null; phone: string | null }>();
  if (customerIds.length > 0) {
    const rows = await db
      .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, phone: users.phone })
      .from(users)
      .where(
        or(...customerIds.map((id) => eq(users.id, id as string)))
      );
    rows.forEach((u) => customerUsers.set(u.id, u));
  }

  const profileIds = [...new Set(convRows.map((r) => r.conversation.specialistId).filter(Boolean))];
  const specialistUsers = new Map<string, { firstName: string | null; lastName: string | null; phone: string | null; userId: string | null }>();
  if (profileIds.length > 0) {
    const rows = await db
      .select({
        profileId: specialistProfiles.id,
        firstName: users.firstName,
        lastName: users.lastName,
        phone: users.phone,
        userId: users.id,
      })
      .from(specialistProfiles)
      .innerJoin(users, eq(specialistProfiles.userId, users.id))
      .where(
        or(...profileIds.map((id) => eq(specialistProfiles.id, id as string)))
      );
    rows.forEach((s) => specialistUsers.set(s.profileId, s));
  }

  // Block map: (blockerId, blockedId) pairs touching this caller.
  const blockedPairs = new Set<string>();
  const blockRows = await db
    .select({ blockerId: userBlocks.blockerId, blockedId: userBlocks.blockedId })
    .from(userBlocks)
    .where(or(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, userId)));
  blockRows.forEach((b) => blockedPairs.add(`${b.blockerId}:${b.blockedId}`));

  return convRows.map((row): ConversationOutput => {
    const conv = row.conversation;
    const isCustomer = conv.customerId === userId;
    const specialistUser = conv.specialistId
      ? specialistUsers.get(conv.specialistId) ?? { firstName: null, lastName: null, phone: null, userId: null }
      : { firstName: null, lastName: null, phone: null, userId: null };
    const customerUser = conv.customerId
      ? customerUsers.get(conv.customerId) ?? { firstName: null, lastName: null, phone: null }
      : { firstName: null, lastName: null, phone: null };

    const counterpartUserId = isCustomer ? specialistUser.userId : conv.customerId;
    const counterpartProfileId = isCustomer ? conv.specialistId : null;

    const contactUnlocked = isContactUnlocked({
      requestStatus: row.requestStatus,
      contactUnlockRule: row.contactUnlockRule ?? undefined,
    });
    const counterpartPhone = contactUnlocked
      ? isCustomer
        ? specialistUser.phone
        : customerUser.phone
      : null;

    const isBlocked = Boolean(
      counterpartUserId &&
        (blockedPairs.has(`${userId}:${counterpartUserId}`) ||
          blockedPairs.has(`${counterpartUserId}:${userId}`))
    );

    const participantName = isCustomer
      ? `${specialistUser.firstName ?? ""} ${specialistUser.lastName ?? ""}`.trim() || "متخصص"
      : `${customerUser.firstName ?? ""} ${customerUser.lastName ?? ""}`.trim() || "مشتری";
    const participantRole = isCustomer ? "specialist" : "client";

    return {
      id: conv.id,
      participantIds: [conv.customerId ?? "", conv.specialistId ?? ""].filter(Boolean),
      participantName,
      participantRole,
      participantAvatar: null,
      counterpartUserId,
      counterpartProfileId,
      contactUnlocked,
      counterpartPhone,
      isBlocked,
      lastMessagePreview: conv.lastMessagePreview,
      lastMessageAt: conv.lastMessageAt?.toISOString() ?? null,
      unreadCount: unreadByConv.get(conv.id) ?? 0,
      relatedRequestId: conv.requestId,
      relatedRequestTitle: row.requestTitle ?? null,
      relatedRequestStatus: row.requestStatus ?? null,
    };
  });
}

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const data = await getConversationsForCaller(auth.callerUser.user.id, auth.callerUser.user.role);
  return NextResponse.json({ success: true, data });
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();
    const requestId = String(body.requestId ?? "");

    if (!requestId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
        { status: 400 }
      );
    }

    // Conversations are only created through a valid request lifecycle:
    // the request must exist and have a selected specialist.
    const [request] = await db
      .select()
      .from(requests)
      .where(eq(requests.id, requestId))
      .limit(1);
    if (!request) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "درخواست یافت نشد" },
        { status: 404 }
      );
    }
    if (!request.selectedSpecialistId) {
      return NextResponse.json(
        { error: "REQUEST_STATE_CONFLICT", message: "هنوز متخصصی برای این درخواست انتخاب نشده است" },
        { status: 409 }
      );
    }

    // Only the request owner or the selected specialist may open the channel.
    const [specialistProfile] = await db
      .select({ id: specialistProfiles.id, userId: specialistProfiles.userId })
      .from(specialistProfiles)
      .where(eq(specialistProfiles.id, request.selectedSpecialistId))
      .limit(1);

    const isOwner = request.userId === auth.callerUser.user.id;
    const isSelectedSpecialist = specialistProfile?.userId === auth.callerUser.user.id;
    if (!isOwner && !isSelectedSpecialist) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "شما به این درخواست دسترسی ندارید" },
        { status: 403 }
      );
    }

    const id = `conv_${requestId}`;
    try {
      const [conv] = await db
        .insert(conversations)
        .values({
          id,
          requestId: request.id,
          customerId: request.userId,
          specialistId: request.selectedSpecialistId,
          status: "active",
          participantIds: [request.userId, specialistProfile?.userId ?? ""].filter(Boolean),
        })
        .onConflictDoNothing()
        .returning();

      if (!conv) {
        return NextResponse.json(
          { error: "CONVERSATION_EXISTS", message: "گفتگوی این درخواست قبلاً ایجاد شده است" },
          { status: 409 }
        );
      }
      return NextResponse.json({
        success: true,
        message: "گفتگو ایجاد شد",
        data: { id: conv.id },
      });
    } catch {
      return NextResponse.json(
        { error: "CONVERSATION_EXISTS", message: "گفتگوی این درخواست قبلاً ایجاد شده است" },
        { status: 409 }
      );
    }
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات گفتگو معتبر نیست" },
      { status: 400 }
    );
  }
}
