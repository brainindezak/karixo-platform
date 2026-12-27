import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  bookings,
  contractCancellations,
  requests,
  serviceContracts,
  tickets,
} from "@/db/schema";
import { withCallerUser } from "../../../_lib/slice";
import { createNotification } from "../../../_lib/notify";
import { recordTicketEvent } from "@/services/tickets/ticket-events";
import { logActivity } from "../../../_lib/activity";
import {
  CANCELLATION_STAGE_MESSAGES,
  contractHasCommissionObligation,
  isCancellationParticipant,
  loadCancellationContext,
  serializeCancellation,
  type CancellationStage,
} from "../../../_lib/contract-cancellation";

// ─── CONTRACT CANCELLATIONS: list + staged create ───────────────────────────
// POST /api/contracts/:contractId/cancellations { reason }
//   pre-start    → creates a PENDING mutual request (counterpart decides)
//   in-progress  → escalates to a dispute (record + status + disputes row)
//   post-declaration / commission obligation / disputed / terminal → 409 with
//                  the stage-specific guidance; nothing is mutated.
// GET returns the full decision history to both parties (and staff).

const STAFF_READ_ROLES = ["admin", "super_admin", "support_agent", "financial_manager", "moderator"];

function participantLink(ctx: Awaited<ReturnType<typeof loadCancellationContext>>, role: "client" | "specialist"): string {
  if (!ctx) return "/notifications";
  if (role === "specialist") return "/specialist/projects";
  return ctx.request ? `/client/requests/${ctx.request.id}` : "/client/bookings";
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ contractId: string }> },
) {
  return withCallerUser(req, async (auth) => {
    const { contractId } = await params;
    const ctx = await loadCancellationContext(db, contractId);
    if (!ctx) {
      return NextResponse.json({ error: "NOT_FOUND", message: "قرارداد یافت نشد" }, { status: 404 });
    }
    const userId = auth.callerUser.user.id;
    const role = auth.callerUser.user.role;
    if (!isCancellationParticipant(ctx, userId) && !STAFF_READ_ROLES.includes(role)) {
      return NextResponse.json({ error: "FORBIDDEN", message: "این قرارداد متعلق به شما نیست" }, { status: 403 });
    }
    const rows = await db
      .select()
      .from(contractCancellations)
      .where(eq(contractCancellations.contractId, contractId))
      .orderBy(desc(contractCancellations.createdAt));
    return NextResponse.json({
      success: true,
      data: {
        cancellations: rows.map(serializeCancellation),
        stage: ctx.stage,
        myRole: isCancellationParticipant(ctx, userId) ?? role,
      },
    });
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ contractId: string }> },
) {
  return withCallerUser(req, async (auth) => {
    const { contractId } = await params;
    const userId = auth.callerUser.user.id;
    const body = await req.json().catch(() => ({}));
    const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
    if (reason.length < 5) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "دلیل لغو را با حداقل ۵ نویسه بنویسید" },
        { status: 400 },
      );
    }

    const outcome = await db.transaction(async (tx) => {
      // Serialize against the decision endpoint and sibling requests with a
      // per-contract advisory lock (a FOR UPDATE on the contract row itself
      // is filtered out by RLS for runtime callers).
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${contractId}))`);
      const [lockedContract] = await tx
        .select({ id: serviceContracts.id })
        .from(serviceContracts)
        .where(eq(serviceContracts.id, contractId))
        .limit(1);
      if (!lockedContract) return { kind: "not_found" as const };

      const ctx = await loadCancellationContext(tx, contractId);
      if (!ctx) return { kind: "not_found" as const };
      const myRole = isCancellationParticipant(ctx, userId);
      if (!myRole) return { kind: "forbidden" as const };

      if (await contractHasCommissionObligation(tx, contractId)) {
        return { kind: "commission_obligation" as const };
      }

      const stage: CancellationStage = ctx.stage;
      if (stage === "post_declaration" || stage === "disputed" || stage === "terminal" || stage === "not_accepted") {
        return { kind: "stage_blocked" as const, stage };
      }

      if (stage === "pre_start") {
        // Legacy v1 escrow: a pending/settled payment boundary must be
        // reviewed by the payment flow before any cancellation (same RPC
        // the generic cancel transition uses). v2_direct has no Karixo
        // payment to protect and skips this check.
        if (ctx.contract.workflowVersion === "v1_escrow" && ctx.request) {
          const boundaryResult = await tx.execute(
            sql`SELECT public.karixo_rls_request_payment_boundary(${ctx.request.id},${"cancel"}) AS boundary`,
          );
          const boundary = (boundaryResult as unknown as { rows: Array<{ boundary?: string | null }> }).rows[0]?.boundary;
          if (boundary !== null) return { kind: "payment_review" as const };
        }
        const [pending] = await tx
          .select({ id: contractCancellations.id })
          .from(contractCancellations)
          .where(and(eq(contractCancellations.contractId, contractId), eq(contractCancellations.status, "pending")))
          .limit(1);
        if (pending) return { kind: "already_pending" as const };

        const id = `ccx_${Date.now()}_${randomBytes(4).toString("hex")}`;
        const [row] = await tx.insert(contractCancellations).values({
          id,
          contractId,
          requestId: ctx.request?.id ?? null,
          bookingId: ctx.booking?.id ?? null,
          customerUserId: ctx.contract.customerUserId,
          specialistUserId: ctx.specialistUserId,
          requestedByUserId: userId,
          requestedByRole: myRole,
          reason,
          status: "pending",
        }).returning();
        const counterpartId = myRole === "client" ? ctx.specialistUserId : ctx.contract.customerUserId;
        const counterpartRole = myRole === "client" ? "specialist" : "client";
        await createNotification({
          userId: counterpartId,
          actorUserId: userId,
          operation: "request_lifecycle",
          type: "request",
          title: "درخواست لغو قرارداد",
          body: "طرف مقابل درخواست لغو این قرارداد را با ذکر دلیل ثبت کرده است. نتیجه را در صفحه پروژه بررسی کنید.",
          link: participantLink(ctx, counterpartRole),
        }, tx);
        return { kind: "pending" as const, row: serializeCancellation(row) };
      }

      // in_progress → escalate to a dispute; never a unilateral cancel.
      const id = `ccx_${Date.now()}_${randomBytes(4).toString("hex")}`;
      const now = new Date();
      const [row] = await tx.insert(contractCancellations).values({
        id,
        contractId,
        requestId: ctx.request?.id ?? null,
        bookingId: ctx.booking?.id ?? null,
        customerUserId: ctx.contract.customerUserId,
        specialistUserId: ctx.specialistUserId,
        requestedByUserId: userId,
        requestedByRole: myRole,
        reason,
        status: "dispute_escalated",
        decidedByUserId: userId,
        decidedAt: now,
        decisionNote: "خدمت آغاز شده بود؛ لغو یک‌طرفه ممکن نیست و موضوع به پرونده اختلاف ارجاع شد.",
      }).returning();
      if (ctx.request) {
        await tx.update(requests)
          .set({ status: "disputed", updatedAt: now })
          .where(eq(requests.id, ctx.request.id));
        // Paired participant ticket FIRST: deferred commit guards (0094)
        // require every arbitration case to have (a) a matching dispute
        // ticket from the filer and (b) a public 'created' ticket event —
        // the same atomic trio the tickets route writes. Dispute-category
        // tickets belong to the moderation team by the write guard.
        const [ticket] = await tx.insert(tickets).values({
          userId,
          subject: "ارجاع لغو قرارداد پس از شروع خدمت به بررسی اختلاف",
          description: reason,
          status: "open",
          priority: "high",
          category: "dispute",
          team: "moderation",
          relatedRequestId: ctx.request.id,
          lastMessageAt: now,
          lastCustomerMessageAt: now,
        }).returning({ id: tickets.id });
        // Raw insert with an explicit column list: runtime INSERT on
        // disputes is column-scoped (0094), and a Drizzle insert listing
        // every column (incl. DEFAULT placeholders for non-granted columns)
        // is denied. ON CONFLICT mirrors the one-open-dispute-per-request
        // partial unique index.
        const disputeInsert = await tx.execute(sql`
          INSERT INTO public.disputes (request_id, filed_by_id, filed_by_role, reason, description, evidence, status)
          VALUES (${ctx.request.id}, ${userId}, ${myRole}, 'لغو قرارداد پس از شروع خدمت', ${reason}, '[]'::jsonb, 'opened')
          ON CONFLICT (request_id) WHERE status <> 'closed' DO NOTHING
          RETURNING id
        `);
        const disputeRows = (disputeInsert as unknown as { rows?: Array<{ id?: string }> }).rows ?? [];
        if (ticket) {
          await recordTicketEvent({
            ticketId: ticket.id,
            actorId: userId,
            actorRole: myRole,
            type: "created",
            toValue: "dispute",
            visibility: "public",
            note: disputeRows[0]?.id ? "پرونده داوری مرتبط نیز ایجاد شد" : null,
          }, tx);
        }
      } else if (ctx.booking) {
        await tx.update(bookings)
          .set({ status: "disputed", updatedAt: now })
          .where(eq(bookings.id, ctx.booking.id));
      }
      const counterpartId = myRole === "client" ? ctx.specialistUserId : ctx.contract.customerUserId;
      const counterpartRole = myRole === "client" ? "specialist" : "client";
      await createNotification({
        userId: counterpartId,
        actorUserId: userId,
        operation: "request_lifecycle",
        type: "request",
        title: "ارجاع لغو قرارداد به بررسی اختلاف",
        body: "چون خدمت آغاز شده است، درخواست لغو به پرونده اختلاف ارجاع شد تا پشتیبانی با بررسی شواهد تصمیم بگیرد.",
        link: participantLink(ctx, counterpartRole),
      }, tx);
      return { kind: "dispute_escalated" as const, row: serializeCancellation(row) };
    });

    switch (outcome.kind) {
      case "not_found":
        return NextResponse.json({ error: "NOT_FOUND", message: "قرارداد یافت نشد" }, { status: 404 });
      case "forbidden":
        return NextResponse.json({ error: "FORBIDDEN", message: "این قرارداد متعلق به شما نیست" }, { status: 403 });
      case "commission_obligation":
        return NextResponse.json({
          error: "COMMISSION_OBLIGATION_ACTIVE",
          message: "برای این قرارداد تعهد کمیسیون ثبت شده است؛ لغو نمی‌تواند آن را از بین ببرد. اختلاف مالی فقط از مسیر بررسی پشتیبانی و ابطال اداری کمیسیون پیگیری می‌شود.",
        }, { status: 409 });
      case "payment_review":
        return NextResponse.json({
          error: "REQUEST_PAYMENT_REVIEW_REQUIRED",
          message: "برای لغو قرارداد دارای تلاش یا سابقه مالی، بررسی امن پرداخت لازم است",
        }, { status: 409 });
      case "already_pending":
        return NextResponse.json({
          error: "CANCELLATION_PENDING",
          message: "برای این قرارداد درخواست لغو در انتظار تصمیم طرف مقابل است",
        }, { status: 409 });
      case "stage_blocked":
        return NextResponse.json({
          error: "CANCELLATION_NOT_AVAILABLE",
          message: CANCELLATION_STAGE_MESSAGES[outcome.stage] || "لغو در وضعیت فعلی ممکن نیست",
        }, { status: 409 });
      case "pending":
        await logActivity({ userId, action: "contract_cancellation_requested", entityType: "contract_cancellation", entityId: outcome.row.id });
        return NextResponse.json({
          success: true,
          message: "درخواست لغو با دلیل ثبت شد و برای طرف مقابل ارسال گردید. تا تصمیم طرف مقابل، قرارداد به قوت خود باقی است.",
          data: { cancellation: outcome.row, status: "pending" },
        }, { status: 201 });
      case "dispute_escalated":
        await logActivity({ userId, action: "contract_cancellation_dispute_escalated", entityType: "contract_cancellation", entityId: outcome.row.id });
        return NextResponse.json({
          success: true,
          message: CANCELLATION_STAGE_MESSAGES.in_progress,
          data: { cancellation: outcome.row, status: "dispute_escalated" },
        }, { status: 201 });
    }
  });
}
