import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { tickets, ticketMessages, users } from "@/db/schema";
import { requireCallerUser } from "../_lib/slice";
import { logActivity } from "../_lib/activity";

// ─── KARIXO TICKETS API (PostgreSQL-backed) ─────────────────────────────────
// Tickets live in the `tickets` table; replies in `ticket_messages`.
//   - customers/specialists → their own tickets
//   - staff → ALL tickets (support desk / admin monitoring)

export interface TicketOutput {
  id: string;
  subject: string;
  description: string | null;
  status: string;
  priority: string;
  category: string | null;
  relatedRequestId: string | null;
  createdAt: string;
  updatedAt: string;
  lastReplyAt: string | null;
  unreadReplies: number;
  userName?: string | null;
}

const STAFF_ROLES = ["moderator", "support_agent", "financial_manager", "admin", "super_admin"];

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const isStaff = STAFF_ROLES.includes(auth.callerUser.user.role);

  const rows = isStaff
    ? await db
        .select({
          ticket: tickets,
          firstName: users.firstName,
          lastName: users.lastName,
        })
        .from(tickets)
        .leftJoin(users, eq(tickets.userId, users.id))
        .orderBy(desc(tickets.updatedAt))
        .limit(200)
    : await db
        .select({
          ticket: tickets,
          firstName: users.firstName,
          lastName: users.lastName,
        })
        .from(tickets)
        .leftJoin(users, eq(tickets.userId, users.id))
        .where(eq(tickets.userId, auth.callerUser.user.id))
        .orderBy(desc(tickets.updatedAt))
        .limit(200);

  // Last reply time + unread count (messages not written by the caller).
  const outputs: TicketOutput[] = [];
  for (const row of rows) {
    const t = row.ticket;
    const [last] = await db
      .select({ createdAt: ticketMessages.createdAt })
      .from(ticketMessages)
      .where(eq(ticketMessages.ticketId, t.id))
      .orderBy(desc(ticketMessages.createdAt))
      .limit(1);
    outputs.push({
      userName:
        `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || null,
      id: t.id,
      subject: t.subject,
      description: t.description,
      status: t.status,
      priority: t.priority,
      category: t.category,
      relatedRequestId: t.relatedRequestId,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      lastReplyAt: last?.createdAt.toISOString() ?? null,
      unreadReplies: 0,
    });
  }

  return NextResponse.json({ success: true, data: outputs });
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  try {
    const body = await req.json();
    const subject = String(body.subject ?? "").trim();
    const description = String(body.description ?? "").trim();

    if (!subject || subject.length < 4 || subject.length > 500) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "عنوان تیکت باید بین ۴ تا ۵۰۰ کاراکتر باشد" },
        { status: 400 }
      );
    }
    if (!description || description.length < 10) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شرح مشکل باید حداقل ۱۰ کاراکتر باشد" },
        { status: 400 }
      );
    }

    const category = String(body.category ?? "other").trim().slice(0, 50);
    const priority = String(body.priority ?? "normal").trim().slice(0, 20);
    const relatedRequestId = body.relatedRequestId ? String(body.relatedRequestId) : null;

    const [ticket] = await db
      .insert(tickets)
      .values({
        userId: auth.callerUser.user.id,
        subject,
        description,
        status: "open",
        priority,
        category: category || "other",
        relatedRequestId,
      })
      .returning();

    await logActivity({
      userId: auth.callerUser.user.id,
      action: "ticket_created",
      entityType: "ticket",
      entityId: ticket.id,
      metadata: { subject, category },
    });

    return NextResponse.json({
      success: true,
      message: "تیکت شما ثبت شد. تیم پشتیبانی بررسی می‌کند.",
      data: {
        id: ticket.id,
        subject: ticket.subject,
        description: ticket.description,
        status: ticket.status,
        priority: ticket.priority,
        category: ticket.category,
        relatedRequestId: ticket.relatedRequestId,
        createdAt: ticket.createdAt.toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات تیکت معتبر نیست" },
      { status: 400 }
    );
  }
}
