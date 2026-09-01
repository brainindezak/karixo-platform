import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  disputes,
  requests,
  specialistProfiles,
  tickets,
  ticketMessages,
  transactions,
  users,
} from "@/db/schema";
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

/**
 * A dispute ticket promotes into the arbitration `disputes` table so the
 * escrow safety valve actually engages (release/settlement are blocked while
 * an open dispute exists) and the admin decision workflow has a case to act on.
 */
const OPEN_DISPUTE_STATUSES = [
  "opened",
  "under_review",
  "waiting_evidence",
  "evidence_requested",
  "decision_pending",
] as const;

/** Resolve the paid payment transaction for a request (nullable). */
async function findPaidTransaction(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  requestId: string
): Promise<string | null> {
  const [txn] = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.requestId, requestId),
        eq(transactions.type, "payment"),
        eq(transactions.status, "paid")
      )
    )
    .limit(1);
  return txn?.id ?? null;
}

/** Whether the caller may file a dispute on this request (owner / selected specialist / staff). */
async function canFileDispute(
  requestId: string,
  caller: { user: { id: string; role: string } }
): Promise<{ ok: true } | { ok: false; status: number; message: string }> {
  const [request] = await db
    .select()
    .from(requests)
    .where(eq(requests.id, requestId))
    .limit(1);
  if (!request) {
    return { ok: false, status: 404, message: "درخواست یافت نشد" };
  }
  const role = caller.user.role;
  if (STAFF_ROLES.includes(role)) return { ok: true };
  if (role === "client") {
    if (request.userId !== caller.user.id) {
      return { ok: false, status: 403, message: "این درخواست متعلق به شما نیست" };
    }
    return { ok: true };
  }
  if (role === "specialist") {
    const [profile] = await db
      .select({ id: specialistProfiles.id })
      .from(specialistProfiles)
      .where(eq(specialistProfiles.userId, caller.user.id))
      .limit(1);
    if (!profile || request.selectedSpecialistId !== profile.id) {
      return { ok: false, status: 403, message: "شما متخصص منتخب این سفارش نیستید" };
    }
    return { ok: true };
  }
  return { ok: false, status: 403, message: "شما مجاز به ثبت اختلاف نیستید" };
}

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

    // ── Dispute promotion: ticket (support desk) + arbitration case (escrow hold) ──
    if (category === "dispute") {
      if (!relatedRequestId) {
        return NextResponse.json(
          { error: "VALIDATION_ERROR", message: "برای ثبت اختلاف، شناسه سفارش الزامی است" },
          { status: 400 }
        );
      }
      const permission = await canFileDispute(relatedRequestId, auth.callerUser);
      if (!permission.ok) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: permission.message },
          { status: permission.status }
        );
      }
    }

    const created = await db.transaction(async (tx) => {
      const [ticket] = await tx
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

      let disputeId: string | null = null;
      if (category === "dispute" && relatedRequestId) {
        // One open case per request — a second filing becomes a ticket only.
        const [existing] = await tx
          .select({ id: disputes.id })
          .from(disputes)
          .where(
            and(
              eq(disputes.requestId, relatedRequestId),
              inArray(disputes.status, OPEN_DISPUTE_STATUSES)
            )
          )
          .limit(1);
        if (!existing) {
          const transactionId = await findPaidTransaction(tx, relatedRequestId);
          const [dispute] = await tx
            .insert(disputes)
            .values({
              requestId: relatedRequestId,
              transactionId,
              filedById: auth.callerUser.user.id,
              filedByRole: String(auth.callerUser.user.role).slice(0, 20),
              reason: subject.slice(0, 200),
              description,
              evidence: [],
              status: "opened",
            })
            .returning({ id: disputes.id });
          disputeId = dispute.id;
        }
      }
      return { ticket, disputeId };
    });

    await logActivity({
      userId: auth.callerUser.user.id,
      action: "ticket_created",
      entityType: "ticket",
      entityId: created.ticket.id,
      metadata: { subject, category },
    });
    if (created.disputeId) {
      await logActivity({
        userId: auth.callerUser.user.id,
        action: "dispute_opened",
        entityType: "dispute",
        entityId: created.disputeId,
        metadata: { subject, requestId: relatedRequestId },
      });
    }

    return NextResponse.json({
      success: true,
      message:
        category === "dispute"
          ? "شکایت شما ثبت و پرونده به شورای داوری کاریکسو ارجاع شد"
          : "تیکت شما ثبت شد. تیم پشتیبانی بررسی می‌کند.",
      data: {
        id: created.ticket.id,
        subject: created.ticket.subject,
        description: created.ticket.description,
        status: created.ticket.status,
        priority: created.ticket.priority,
        category: created.ticket.category,
        relatedRequestId: created.ticket.relatedRequestId,
        disputeId: created.disputeId,
        createdAt: created.ticket.createdAt.toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات تیکت معتبر نیست" },
      { status: 400 }
    );
  }
}
