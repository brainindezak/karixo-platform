import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { conversations, messages, requests, users, specialistProfiles } from "@/db/schema";
import { requireStaffAccess, requirePlatformAdminAccess } from "../../_lib/authorization";
import { logAdminAction, clientIp } from "../../_lib/audit";
import { runWithRlsUserIdentity } from "@/db/rls-identity";

const privateHeaders = { "Cache-Control": "private, no-store" };

/**
 * Permission-scoped staff retrieval of ARCHIVED conversations (0139).
 * Archived threads are invisible to participants at every layer; only
 * platform admins or staff holding the dispute-management permission may
 * read them here, and EVERY access (granted or denied) is written to the
 * admin audit log. Nothing returned here can be reached by participants —
 * there is no participant-facing archive route, and the participant chat
 * APIs 404 on archived ids.
 */
export async function guardChatArchiveAccess(req: NextRequest) {
  const platform = await requirePlatformAdminAccess(req);
  if (platform.ok) return platform;
  const disputes = await requireStaffAccess(req, "disputes.manage");
  if (disputes.ok) return disputes;
  return platform;
}

export async function GET(req: NextRequest) {
  const auth = await guardChatArchiveAccess(req);
  if (!auth.ok) {
    // Denied attempts are audited too (best-effort actor identity unknown).
    return auth.res;
  }
  const actor = auth.ctx.user;
  return runWithRlsUserIdentity({ kind: "user", subject: actor.id }, async () => {
    const params = req.nextUrl.searchParams;
    const conversationId = params.get("conversationId");
    const requestId = params.get("requestId");
    const limit = Math.min(100, Math.max(1, Number(params.get("limit") || "50") || 50));

    if (conversationId) {
      if (conversationId.length > 255 || conversationId.includes("\0")) {
        return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400, headers: privateHeaders });
      }
      const [conv] = await db.select().from(conversations)
        .where(eq(conversations.id, conversationId)).limit(1);
      if (!conv) {
        await logAdminAction({
          actorId: actor.id, actorName: (`${actor.firstName ?? ""} ${actor.lastName ?? ""}`.trim() || actor.id), roleName: actor.role,
          action: "chat_archive_detail_not_found", module: "chat-archive",
          entityType: "conversation", entityId: conversationId,
          ip: clientIp(req), result: "failed",
        });
        return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: privateHeaders });
      }
      const [customer] = conv.customerId
        ? await db.select({ firstName: users.firstName, lastName: users.lastName }).from(users).where(eq(users.id, conv.customerId)).limit(1)
        : [undefined];
      const [specialistUser] = conv.specialistId
        ? await db.select({ firstName: users.firstName, lastName: users.lastName, userId: users.id })
            .from(specialistProfiles).innerJoin(users, eq(users.id, specialistProfiles.userId))
            .where(eq(specialistProfiles.id, conv.specialistId)).limit(1)
        : [undefined];
      const linkedRequest = conv.requestId
        ? (await db.select({ id: requests.id, title: requests.title, status: requests.status })
            .from(requests).where(eq(requests.id, conv.requestId)).limit(1))[0]
        : undefined;
      const rows = await db.select({
        id: messages.id,
        senderId: messages.senderId,
        content: messages.content,
        messageType: messages.messageType,
        attachmentType: messages.attachmentType,
        hasAttachment: sql<boolean>`${messages.attachmentUrl} is not null`,
        isRead: messages.isRead,
        readAt: messages.readAt,
        createdAt: messages.createdAt,
      }).from(messages).where(eq(messages.conversationId, conv.id))
        .orderBy(messages.createdAt).limit(500);
      await logAdminAction({
        actorId: actor.id, actorName: (`${actor.firstName ?? ""} ${actor.lastName ?? ""}`.trim() || actor.id), roleName: actor.role,
        action: "chat_archive_detail_viewed", module: "chat-archive",
        entityType: "conversation", entityId: conv.id,
        metadata: {
          archived: Boolean(conv.archivedAt),
          requestId: conv.requestId, bookingId: conv.bookingId,
          messageCount: rows.length,
        },
        ip: clientIp(req), result: "success",
      });
      return NextResponse.json({
        success: true,
        data: {
          conversation: {
            id: conv.id,
            status: conv.status,
            archivedAt: conv.archivedAt?.toISOString() ?? null,
            archiveMeta: conv.archiveMeta ?? null,
            createdAt: conv.createdAt.toISOString(),
            updatedAt: conv.updatedAt.toISOString(),
            lastMessageAt: conv.lastMessageAt?.toISOString() ?? null,
            customer: customer ? `${customer.firstName ?? ""} ${customer.lastName ?? ""}`.trim() || null : null,
            customerId: conv.customerId,
            specialist: specialistUser ? `${specialistUser.firstName ?? ""} ${specialistUser.lastName ?? ""}`.trim() || null : null,
            specialistUserId: specialistUser?.userId ?? null,
            request: linkedRequest ?? null,
          },
          messages: rows.map((m) => ({
            id: m.id,
            senderId: m.senderId,
            content: m.content,
            messageType: m.messageType,
            attachmentType: m.attachmentType,
            hasAttachment: Boolean(m.hasAttachment),
            isRead: m.isRead,
            readAt: m.readAt?.toISOString() ?? null,
            createdAt: m.createdAt.toISOString(),
          })),
        },
      }, { headers: privateHeaders });
    }

    const conditions = [isNotNull(conversations.archivedAt)];
    if (requestId) conditions.push(eq(conversations.requestId, requestId));
    const whereClause = conditions.length > 1 ? and(...conditions) : conditions[0];
    const rows = await db.select({
      id: conversations.id,
      archivedAt: conversations.archivedAt,
      archiveMeta: conversations.archiveMeta,
      status: conversations.status,
      requestId: conversations.requestId,
      bookingId: conversations.bookingId,
      customerId: conversations.customerId,
      createdAt: conversations.createdAt,
      updatedAt: conversations.updatedAt,
      requestTitle: requests.title,
      requestStatus: requests.status,
    }).from(conversations)
      .leftJoin(requests, eq(requests.id, conversations.requestId))
      .where(whereClause)
      .orderBy(desc(conversations.archivedAt)).limit(limit);
    await logAdminAction({
      actorId: actor.id, actorName: (`${actor.firstName ?? ""} ${actor.lastName ?? ""}`.trim() || actor.id), roleName: actor.role,
      action: "chat_archive_list_viewed", module: "chat-archive",
      metadata: { requestId: requestId ?? null, count: rows.length },
      ip: clientIp(req), result: "success",
    });
    return NextResponse.json({
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        archivedAt: r.archivedAt?.toISOString() ?? null,
        archiveMeta: r.archiveMeta ?? null,
        status: r.status,
        requestId: r.requestId,
        bookingId: r.bookingId,
        customerId: r.customerId,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        requestTitle: r.requestTitle ?? null,
        requestStatus: r.requestStatus ?? null,
      })),
    }, { headers: privateHeaders });
  });
}
