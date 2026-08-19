import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets, ticketMessages, users } from "@/db/schema";
import { requireCallerUser } from "../../_lib/slice";
import { logActivity } from "../../_lib/activity";
import { isUuid } from "@/core/validation/identifiers";

// ─── TICKET DETAIL + REPLIES (PostgreSQL-backed) ────────────────────────────
// GET  /api/tickets/[id]  → ticket + messages (owner or staff)
// POST /api/tickets/[id]  → add a reply (owner or staff)

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "تیکت یافت نشد" }, { status: 404 });
  }

  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, id))
    .limit(1);
  if (!ticket) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "تیکت یافت نشد" },
      { status: 404 }
    );
  }

  const isStaff = ["moderator", "support_agent", "financial_manager", "admin", "super_admin"].includes(
    auth.callerUser.user.role
  );
  if (!isStaff && ticket.userId !== auth.callerUser.user.id) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "دسترسی به این تیکت مجاز نیست" },
      { status: 403 }
    );
  }

  // Owner display name (staff view consistency with the list API).
  const [ownerRow] = await db
    .select({ firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(eq(users.id, ticket.userId))
    .limit(1);

  const msgRows = await db
    .select({
      message: ticketMessages,
      senderFirstName: users.firstName,
      senderLastName: users.lastName,
    })
    .from(ticketMessages)
    .leftJoin(users, eq(ticketMessages.senderId, users.id))
    .where(eq(ticketMessages.ticketId, ticket.id))
    .orderBy(asc(ticketMessages.createdAt));

  return NextResponse.json({
    success: true,
    data: {
      id: ticket.id,
      subject: ticket.subject,
      description: ticket.description,
      status: ticket.status,
      priority: ticket.priority,
      category: ticket.category,
      relatedRequestId: ticket.relatedRequestId,
      userName:
        `${ownerRow?.firstName ?? ""} ${ownerRow?.lastName ?? ""}`.trim() || null,
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
      messages: msgRows.map((m) => ({
        id: m.message.id,
        senderId: m.message.senderId,
        senderName:
          `${m.senderFirstName ?? ""} ${m.senderLastName ?? ""}`.trim() || "کاربر",
        content: m.message.content,
        createdAt: m.message.createdAt.toISOString(),
      })),
    },
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "تیکت یافت نشد" }, { status: 404 });
  }

  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, id))
    .limit(1);
  if (!ticket) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "تیکت یافت نشد" },
      { status: 404 }
    );
  }

  const isStaff = ["moderator", "support_agent", "financial_manager", "admin", "super_admin"].includes(
    auth.callerUser.user.role
  );
  if (!isStaff && ticket.userId !== auth.callerUser.user.id) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "دسترسی به این تیکت مجاز نیست" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const content = String(body.content ?? "").trim();
    if (!content || content.length < 2) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "متن پیام کوتاه است" },
        { status: 400 }
      );
    }
    const attachments = Array.isArray(body.attachments)
      ? body.attachments.map((a: unknown) => String(a)).slice(0, 10)
      : [];

    const now = new Date();
    const [msg] = await db
      .insert(ticketMessages)
      .values({
        ticketId: ticket.id,
        senderId: auth.callerUser.user.id,
        content,
        attachments,
      })
      .returning();

    await db
      .update(tickets)
      .set({
        status: isStaff ? "waiting_user" : "open",
        updatedAt: now,
      })
      .where(eq(tickets.id, ticket.id));

    await logActivity({
      userId: auth.callerUser.user.id,
      action: "ticket_replied",
      entityType: "ticket",
      entityId: ticket.id,
    });

    return NextResponse.json({
      success: true,
      message: "پاسخ شما ثبت شد",
      data: {
        id: msg.id,
        senderId: msg.senderId,
        content: msg.content,
        createdAt: msg.createdAt.toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "پیام معتبر نیست" },
      { status: 400 }
    );
  }
}
