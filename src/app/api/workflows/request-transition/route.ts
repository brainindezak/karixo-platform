import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { requests, escrows } from "@/db/schema";
import { analyticsService } from "@/core/services/analyticsService";
import { transitionRequest, type RequestAction, type RequestStatus } from "@/core/workflows/requestStateMachine";
import { isServerOwnedRequestAction } from "@/core/workflows/request-transition-boundary";
import { transitionEscrow } from "@/core/workflows/escrowStateMachine";
import { getSpecialistProfileForUser, withCallerUser } from "../../_lib/slice";
import { requireCapability } from "../../_lib/capability";
import { notificationService } from "@/services/notification/notification-service";
import { getContractByRequest } from "@/services/finance/contract-service";
import { logActivity } from "../../_lib/activity";
import { declareV2Completion, serializeV2CommissionOutcome } from "../../_lib/v2-completion";
import { createNotification } from "../../_lib/notify";
import { archiveConversationForCompletion } from "../../_lib/chat-archive";

// ─── KARIXO REQUEST TRANSITION (workflow service) ───────────────────────────
// FORENSIC FIX (audit round 3):
//   1. The previous handler did an unguarded `db.update(requests).set(...)`
//      after a non-locking read, so two concurrent transitions could each
//      pass the `request.status === currentStatus` check and both write —
//      last-write-wins, with the loser's transition recorded as the new
//      status even though the state machine validated a different one. The
//      UPDATE is now a compare-and-swap against the validated status.
//   2. No audit log was written. Admin-initiated transitions on a financial
//      workflow are now logged (the activity log is the only place that
//      remembers "admin X changed request Y from state A to state B").

export async function POST(req: NextRequest) {
  return withCallerUser(req, async (auth) => {
  try {

    const body = await req.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "اطلاعات تغییر وضعیت نامعتبر است" },
        { status: 400 }
      );
    }
    const currentStatus = typeof body.currentStatus === "string" ? body.currentStatus as RequestStatus : null;
    const action = typeof body.action === "string" ? body.action as RequestAction : null;
    const reqId = typeof body.requestId === "string" ? body.requestId.trim() : "";
    const completionNote = typeof body.completionNote === "string" ? body.completionNote.trim().slice(0, 2000) : undefined;
    // Customer request cancellation (pre-acceptance): optional free-text
    // reason, preserved in request history. Never trusted for authorization.
    const cancelReason = action === "cancel" && typeof body.cancelReason === "string"
      ? body.cancelReason.trim().slice(0, 1000) || null
      : action === "cancel" && body.cancelReason !== undefined && body.cancelReason !== null
        ? "__invalid__"
        : null;
    const completionEvidence: string[] = Array.isArray(body.completionEvidence)
      ? body.completionEvidence
          .map((a: unknown) => String(a).trim())
          .filter(
            (a: string) =>
              a.startsWith("/mock-storage/") ||
              a.startsWith("https://") ||
              a.startsWith("http://")
          )
          .slice(0, 10)
      : [];

    if (!currentStatus || !action) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "وضعیت فعلی و عملیات الزامی هستند" },
        { status: 400 }
      );
    }
    if (!reqId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
        { status: 400 }
      );
    }

    // The actor role comes from the database user — never from the request
    // body (M4 guarantee: no actor-role spoofing).
    const result = transitionRequest(currentStatus, action, auth.callerUser.user.role);

    if (!result.allowed) {
      return NextResponse.json(
        { success: false, message: result.message, data: result },
        { status: 403 }
      );
    }

    // These actions change a second authoritative record (offer, payment,
    // escrow, dispute or expiry state). A status-only write here would let a
    // caller synthesize payment/settlement or corrupt the linked workflow, so
    // they must go through the dedicated atomic endpoint/worker instead.
    if (isServerOwnedRequestAction(action)) {
      return NextResponse.json({
        error: "SERVER_OWNED_ACTION",
        message: "این عملیات باید از مسیر اختصاصی و کنترل‌شده انجام شود",
      }, { status: 409 });
    }

    // ── OWNERSHIP GATE (security pass) ────────────────────────────────────
    // The request is resolved from PostgreSQL and the caller must actually
    // be allowed to act on THIS request:
    //   - client   → only the request owner
    //   - specialist → only the SELECTED specialist of the request
    //   - staff    → any request
    // Without this, any client could cancel someone else's request and any
    // specialist could start/complete a project they were never assigned to.
    const [request] = await db
      .select()
      .from(requests)
      .where(eq(requests.id, reqId))
      .limit(1);
    if (!request) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "درخواست یافت نشد" },
        { status: 404 }
      );
    }

    const role = auth.callerUser.user.role;
    const isStaff = ["admin", "super_admin"].includes(role);

    if (role === "client" && !isStaff && request.userId !== auth.callerUser.user.id) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "این درخواست متعلق به شما نیست" },
        { status: 403 }
      );
    }

    if (role === "specialist" && !isStaff) {
      const profile = await getSpecialistProfileForUser(auth.callerUser.user.id);
      const isSelected = profile && request.selectedSpecialistId === profile.id;
      if (!isSelected) {
        return NextResponse.json(
          { error: "FORBIDDEN", message: "شما متخصص منتخب این پروژه نیستید" },
          { status: 403 }
        );
      }
      // §I.3.4 (fixes F-13): ownership is necessary but not sufficient. The
      // capability is re-resolved on EVERY transition, so a specialist whose
      // identity was revoked or whose qualification was suspended mid-project
      // loses `start_service` / `complete_service` at the next call — not at the
      // next page load. Without this the state machine happily advanced a job
      // belonging to a suspended specialist, and completing a job is what
      // releases escrow.
      const capGate = await requireCapability(auth.callerUser, "jobs");
      if (!capGate.ok) return capGate.res;
    }

    // State consistency: the caller's currentStatus must match the persisted
    // status (prevents racing/stale transitions from silently overwriting).
    if (request.status !== currentStatus) {
      return NextResponse.json(
        { error: "STATE_CONFLICT", message: "وضعیت درخواست تغییر کرده است؛ صفحه را به‌روزرسانی کنید" },
        { status: 409 }
      );
    }

    // Post-acceptance cancellation is a mutual, evidence-preserving process
    // (0138 contract_cancellations), never a unilateral status flip. The
    // generic cancel action remains available for PRE-acceptance states
    // (created / waiting_for_offers / offers_received) only.
    if (action === "cancel" && cancelReason === "__invalid__") {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "دلیل لغو نامعتبر است" }, { status: 400 });
    }

    if (action === "cancel" && !isStaff && (request.selectedSpecialistId || request.selectedOfferId)) {
      const contract = await getContractByRequest(reqId);
      return NextResponse.json({
        error: "CANCELLATION_PROCESS_REQUIRED",
        message: "این پیشنهاد پذیرفته شده است؛ لغو آن باید با ثبت دلیل و تصمیم طرفین از مسیر لغو قرارداد انجام شود",
        data: { contractId: contract?.id ?? null },
      }, { status: 409 });
    }

    // Marketplace v2 has NO customer confirmation step: the specialist's
    // «تأیید پایان خدمت» is final (amount frozen at acceptance, commission
    // settled at declaration). Afterwards the customer may only leave a
    // review/rating or open a dispute — never re-confirm completion.
    if (action === "confirm_completion") {
      const contract = await getContractByRequest(reqId);
      if (contract?.workflowVersion === "v2_direct") {
        return NextResponse.json({
          error: "V2_NO_CUSTOMER_CONFIRMATION",
          message: "در مدل جدید، تأیید نهایی پایان خدمت توسط متخصص انجام شده است؛ می‌توانید نظر و امتیاز خود را ثبت کنید یا در صورت نارضایتی اختلاف ثبت نمایید.",
          data: { contractId: contract.id },
        }, { status: 409 });
      }
    }

    if (action === "start_service" && request.status === "specialist_selected") {
      const contract = await getContractByRequest(reqId);
      if (!contract || (contract.workflowVersion !== "v2_direct" && contract.paymentMode !== "post_completion")) {
        return NextResponse.json(
          { error: "PAYMENT_POLICY", message: "طبق سیاست پرداخت این خدمت، شروع کار پیش از پرداخت مجاز نیست" },
          { status: 409 }
        );
      }
    }
    if (action === "unlock_contact" && request.status === "specialist_selected") {
      const contract = await getContractByRequest(reqId);
      if (!contract || (contract.workflowVersion !== "v2_direct" && contract.contactUnlockRule !== "on_contract")) {
        return NextResponse.json(
          { error: "PAYMENT_POLICY", message: "آزادسازی تماس برای این قرارداد منوط به پرداخت است" },
          { status: 409 }
        );
      }
    }

    // ── Marketplace v2 completion declaration ─────────────────────────────
    // For v2_direct contracts, «تأیید پایان خدمت» is the specialist's sole
    // final declaration: service performed + fee received directly from the
    // customer. The amount is frozen in the contract snapshot at acceptance
    // (never client-supplied), recorded as a specialist-approved final
    // amount version; the request advances and the commission obligation
    // (invoice or first-project exemption) settles in the same transaction.
    // No customer confirmation follows — only review or dispute. Legacy v1
    // contracts keep the generic path below.
    if (action === "complete_service") {
      const contract = await getContractByRequest(reqId);
      if (contract?.workflowVersion === "v2_direct") {
        if (body.directReceiptConfirmed !== true) {
          return NextResponse.json({
            error: "DIRECT_RECEIPT_REQUIRED",
            message: "برای ثبت پایان خدمت، تأیید دریافت مستقیم مبلغ از مشتری الزامی است",
          }, { status: 400 });
        }
        // The amount is NOT read from the body: it comes from the contract
        // snapshot frozen at acceptance (see declareV2Completion).
        const declared = await declareV2Completion({
          identity: { kind: "user", subject: auth.callerUser.user.id },
          actorUserId: auth.callerUser.user.id,
          origin: "request",
          originId: reqId,
          note: completionNote,
        });
        if (declared.kind === "not_specialist") {
          return NextResponse.json({ error: "FORBIDDEN", message: "فقط متخصص این پروژه می‌تواند پایان خدمت را اعلام کند" }, { status: 403 });
        }
        if (declared.kind === "already_invoiced") {
          return NextResponse.json({ error: "ALREADY_INVOICED", message: "کمیسیون این قرارداد قبلاً پرداخت شده است" }, { status: 409 });
        }
        if (declared.kind === "amount_disputed" || declared.kind === "open_dispute") {
          return NextResponse.json({ error: "AMOUNT_DISPUTED", message: "به‌دلیل اختلاف مبلغ باز، ثبت پایان خدمت ممکن نیست" }, { status: 409 });
        }
        if (declared.kind === "invalid_amount") {
          return NextResponse.json({ error: "VALIDATION_ERROR", message: "مبلغ نهایی با قرارداد سازگار نیست" }, { status: 400 });
        }
        if (declared.kind !== "declared" && declared.kind !== "already_declared") {
          return NextResponse.json({ error: "STATE_CONFLICT", message: "وضعیت درخواست اجازه ثبت پایان خدمت را نمی‌دهد" }, { status: 409 });
        }
        await logActivity({
          userId: auth.callerUser.user.id,
          action: "request_transition_complete_service_v2",
          entityType: "request",
          entityId: reqId,
          metadata: {
            fromStatus: currentStatus,
            toStatus: "service_completed",
            contractId: declared.contractId,
            amountVersionId: declared.versionId,
            revision: declared.revision,
            finalAmountMinor: declared.amountMinor.toString(),
            idempotent: declared.kind === "already_declared",
          },
        });
        analyticsService.trackServiceCompleted(reqId);
        await notificationService.send({
          userId: request.userId,
          actorUserId: auth.callerUser.user.id,
          operation: "request_lifecycle",
          type: "request",
          title: "پروژه تکمیل شد",
          body: completionNote
            ? `متخصص پایان خدمت را اعلام کرد: ${completionNote.slice(0, 120)} اکنون می‌توانید در صفحه پروژه نظر و امتیاز خود را ثبت کنید.`
            : "متخصص پایان خدمت را اعلام کرد. اکنون می‌توانید در صفحه پروژه نظر و امتیاز خود را ثبت کنید یا در صورت نارضایتی اختلاف ثبت نمایید.",
          link: `/client/requests/${reqId}`,
        });
        return NextResponse.json({
          success: true,
          message: result.message,
          data: {
            ...result,
            completionNote,
            completedAt: new Date().toISOString(),
            contractId: declared.contractId,
            amountVersionId: declared.versionId,
            amountMinor: declared.amountMinor.toString(),
            commission: serializeV2CommissionOutcome(declared.commission),
          },
        });
      }
    }

    // ── Persist the new status + completion metadata (if any) ────────────
    // For service_completed we store specialist's completion note/evidence and timestamp.
    // This makes completion auditable and generic for any service type (online/offline/etc).
    const now = new Date();
    const updateData: any = { status: result.nextStatus, updatedAt: now };

    if (action === "complete_service") {
      if (completionNote) updateData.completionNote = completionNote;
      if (completionEvidence.length > 0) updateData.completionEvidence = completionEvidence;
      updateData.completedAt = now;
    }
    if (action === "cancel") {
      updateData.cancelledAt = now;
      updateData.cancelReason = cancelReason;
    }

    // Lock, revalidate and transition as one unit. Cancellation additionally
    // checks the private payment/escrow boundary while holding the request row:
    // payment reservation takes the same request lock, so cancellation cannot
    // race a newly created or in-flight provider attempt. Completion locks and
    // advances any linked escrow in this transaction too; post-completion
    // payment flows without an escrow remain valid.
    const persisted = await db.transaction(async (tx) => {
      const [locked] = await tx.select({
        status: requests.status,
        userId: requests.userId,
        selectedSpecialistId: requests.selectedSpecialistId,
      }).from(requests).where(eq(requests.id, reqId)).for("update").limit(1);
      if (!locked) return { kind: "not_found" as const };
      if (locked.status !== currentStatus) return { kind: "conflict" as const };
      if (role === "client" && locked.userId !== auth.callerUser.user.id) return { kind: "forbidden" as const };
      if (role === "specialist" && locked.selectedSpecialistId !== request.selectedSpecialistId) {
        return { kind: "forbidden" as const };
      }

      if (action === "cancel") {
        const result = await tx.execute(sql`SELECT public.karixo_rls_request_payment_boundary(${reqId},${action}) AS boundary`);
        const boundary = (result as unknown as { rows: Array<{ boundary?: string | null }> }).rows[0]?.boundary;
        // An unknown/null-suppressed database result fails closed.
        if (boundary !== null) return { kind: "payment_review" as const };
        // Pre-acceptance invariant, re-checked under the row lock so a
        // concurrent accept cannot slip between the outer guard and this
        // write (the accept path commits only from waiting_for_offers /
        // offers_received; holding the request row serializes the two).
        // An accepted offer or an existing contract means the simple
        // request cancel must NOT bypass the staged contract-cancellation
        // process (0138).
        const [accepted] = (await tx.execute(sql`
          SELECT EXISTS (SELECT 1 FROM public.offers o WHERE o.request_id = ${reqId} AND o.status = 'accepted')
              OR EXISTS (SELECT 1 FROM public.service_contracts c WHERE c.request_id = ${reqId}) AS has_accepted
        `)).rows as Array<{ has_accepted?: boolean }>;
        if (accepted?.has_accepted !== false) return { kind: "accepted_offer" as const };
      }

      let escrowToComplete: string | null = null;
      if (action === "complete_service") {
        const [escrow] = await tx.select({ id: escrows.id, status: escrows.status })
          .from(escrows).where(eq(escrows.requestId, reqId)).for("update").limit(1);
        if (escrow && escrow.status !== "service_completed") {
          const escrowTransition = transitionEscrow(escrow.status as never, "complete_service", role);
          if (!escrowTransition.allowed || escrowTransition.nextStatus !== "service_completed") {
            return { kind: "escrow_conflict" as const };
          }
          escrowToComplete = escrow.id;
        }
      }

      const [updatedRow] = await tx.update(requests).set(updateData)
        .where(and(eq(requests.id, reqId), eq(requests.status, currentStatus)))
        .returning({ id: requests.id, status: requests.status });
      if (!updatedRow) return { kind: "conflict" as const };

      if (escrowToComplete) {
        const [updatedEscrow] = await tx.update(escrows)
          .set({ status: "service_completed", updatedAt: now })
          .where(eq(escrows.id, escrowToComplete))
          .returning({ id: escrows.id });
        // Any unexpected missing/hidden row throws so the request update rolls
        // back instead of committing a split request/escrow state.
        if (!updatedEscrow) throw new Error("REQUEST_ESCROW_SYNC_FAILED");
      }

      // Customer request cancellation (pre-acceptance): disposition every
      // live offer/invitation atomically with the status change, and notify
      // the affected specialists inside the same transaction (signed
      // notification RPC). Offers become `expired` (the accept path reserves
      // that status for requests that left the marketplace undecided), the
      // request leaves the marketplace, and history (request, offers,
      // invitations, reason) is preserved — never deleted.
      let cancelNotifiedUserIds: string[] = [];
      let cancelExpiredOffers = 0;
      let cancelExpiredInvitations = 0;
      if (action === "cancel") {
        const offerSenders = (await tx.execute(sql`
          SELECT DISTINCT sp.user_id AS user_id
            FROM public.offers o
            JOIN public.specialist_profiles sp ON sp.id = o.specialist_id
           WHERE o.request_id = ${reqId} AND o.status = 'pending'`)).rows as Array<{ user_id?: string }>;
        const invitees = (await tx.execute(sql`
          SELECT DISTINCT si.specialist_user_id AS user_id
            FROM public.specialist_invitations si
           WHERE si.request_id = ${reqId} AND si.status IN ('pending', 'viewed')`)).rows as Array<{ user_id?: string }>;
        // Lock live offers/invitations BEFORE updating them, in the same
        // request-row → offer-row order as the accept path, so a concurrent
        // accept-vs-cancel race serializes here instead of deadlocking.
        await tx.execute(sql`
          SELECT id FROM public.offers WHERE request_id = ${reqId} AND status = 'pending' FOR UPDATE`);
        await tx.execute(sql`
          SELECT id FROM public.specialist_invitations
           WHERE request_id = ${reqId} AND status IN ('pending', 'viewed') FOR UPDATE`);
        const expiredOffers = await tx.execute(sql`
          UPDATE public.offers SET status = 'expired', updated_at = now()
           WHERE request_id = ${reqId} AND status = 'pending'`);
        const expiredInvitations = await tx.execute(sql`
          UPDATE public.specialist_invitations SET status = 'expired', updated_at = now()
           WHERE request_id = ${reqId} AND status IN ('pending', 'viewed')`);
        cancelExpiredOffers = expiredOffers.rowCount ?? 0;
        cancelExpiredInvitations = expiredInvitations.rowCount ?? 0;
        const notifyIds = [...new Set([
          ...offerSenders.map((r) => r.user_id).filter((v): v is string => typeof v === "string" && v.length > 0),
          ...invitees.map((r) => r.user_id).filter((v): v is string => typeof v === "string" && v.length > 0),
        ])].filter((uid) => uid !== auth.callerUser.user.id);
        for (const uid of notifyIds) {
          await createNotification({
            userId: uid,
            actorUserId: auth.callerUser.user.id,
            operation: "request_lifecycle",
            type: "request",
            title: "درخواست مشتری لغو شد",
            body: "درخواستی که برای آن پیشنهاد ثبت کرده بودید یا به آن دعوت شده بودید توسط مشتری لغو شد و دیگر در دسترس نیست.",
            link: "/specialist/requests",
            metadata: { requestId: reqId },
          }, tx);
        }
        cancelNotifiedUserIds = notifyIds;
      }

      // Legacy (non-v2) completion finalizes the project artifacts only at
      // its terminal states (v2 archives inside declareV2Completion, above;
      // the escrow settle path is server-owned elsewhere). The request
      // state machine never yields "completed" here — legacy service
      // completion lands on service_completed and archives when the linked
      // booking (if any) completes, or on settlement via its own path.
      let conversationArchive: string | null = null;
      if (action === "complete_service" && result.nextStatus === "settled") {
        conversationArchive = await archiveConversationForCompletion(tx, {
          requestId: reqId,
          reason: "project_finalized",
        });
      }
      if (action === "cancel") {
        // Definitive customer cancellation finalizes the project: archive
        // its conversation(s) for both parties (deferred while a dispute is
        // open; messages/history preserved for staff retrieval).
        conversationArchive = await archiveConversationForCompletion(tx, {
          requestId: reqId,
          reason: "request_cancelled",
        });
      }

      return { kind: "updated" as const, updatedRow, cancelNotifiedUserIds, cancelExpiredOffers, cancelExpiredInvitations, conversationArchive };
    });
    if (persisted.kind === "not_found") {
      return NextResponse.json({ error: "NOT_FOUND", message: "درخواست یافت نشد" }, { status: 404 });
    }
    if (persisted.kind === "forbidden") {
      return NextResponse.json({ error: "FORBIDDEN", message: "این درخواست متعلق به شما نیست" }, { status: 403 });
    }
    if (persisted.kind === "payment_review") {
      return NextResponse.json({
        error: "REQUEST_PAYMENT_REVIEW_REQUIRED",
        message: "برای لغو درخواست دارای تلاش یا سابقه مالی، بررسی امن پرداخت لازم است",
      }, { status: 409 });
    }
    if (persisted.kind === "accepted_offer") {
      return NextResponse.json({
        error: "CANCELLATION_PROCESS_REQUIRED",
        message: "این درخواست پذیرفته شده است؛ لغو آن باید از مسیر لغو قرارداد با ثبت دلیل و تصمیم طرفین انجام شود",
      }, { status: 409 });
    }
    if (persisted.kind === "escrow_conflict") {
      return NextResponse.json({
        error: "ESCROW_STATE_CONFLICT",
        message: "وضعیت امانت اجازه ثبت پایان خدمت را نمی‌دهد؛ بررسی مالی لازم است",
      }, { status: 409 });
    }
    if (persisted.kind === "conflict") {
      return NextResponse.json(
        { error: "STATE_CONFLICT", message: "وضعیت درخواست همزمان تغییر کرده است؛ دوباره تلاش کنید" },
        { status: 409 }
      );
    }
    const updatedRow = persisted.updatedRow;

    // Audit log — every transition is recorded with actor + before/after.
    // Admin and staff transitions on a financial workflow were previously
    // invisible, which is the exact audit gap this row closes.
    await logActivity({
      userId: auth.callerUser.user.id,
      action: `request_transition_${action}`,
      entityType: "request",
      entityId: reqId,
      metadata: {
        fromStatus: currentStatus,
        toStatus: result.nextStatus,
        completionNote: action === "complete_service" ? completionNote : undefined,
        evidenceCount: action === "complete_service" ? completionEvidence.length : 0,
        cancelReason: action === "cancel" ? cancelReason : undefined,
        expiredOffers: action === "cancel" ? persisted.cancelExpiredOffers : undefined,
        expiredInvitations: action === "cancel" ? persisted.cancelExpiredInvitations : undefined,
        notifiedSpecialists: action === "cancel" ? persisted.cancelNotifiedUserIds.length : undefined,
        conversationArchive: persisted.conversationArchive ?? undefined,
        role: auth.callerUser.user.role,
      },
    });

    // Track analytics for key transitions
    if (action === "publish") analyticsService.trackRequestCreated(reqId, body.categoryId || "");
    if (action === "select_specialist") analyticsService.trackOfferAccepted("", reqId);
    if (action === "confirm_payment") analyticsService.trackPaymentCompleted("", 0);
    if (action === "complete_service") analyticsService.trackServiceCompleted(reqId);

    // Customer notifications for lifecycle events (non-fatal).
    if (action === "start_service") {
      await notificationService.send({
        userId: request.userId,
        actorUserId: auth.callerUser.user.id,
        operation: "request_lifecycle",
        type: "request",
        title: "پروژه شما آغاز شد",
        body: "متخصص کار روی پروژه شما را شروع کرد",
        link: `/client/requests/${reqId}`,
      });
    }
    if (action === "complete_service") {
      await notificationService.send({
        userId: request.userId,
        actorUserId: auth.callerUser.user.id,
        operation: "request_lifecycle",
        type: "request",
        title: "پروژه تکمیل شد",
        body: completionNote
          ? `متخصص پایان کار را اعلام کرد: ${completionNote.slice(0, 120)}`
          : "متخصص پایان کار را اعلام کرد. لطفا تایید کنید و نظر بدهید.",
        link: `/client/requests/${reqId}`,
      });
    }
    if (action === "confirm_completion") {
      // Notify specialist that customer confirmed, and review will be available
      try {
        if (request.selectedSpecialistId) {
          const { specialistProfiles, users } = await import("@/db/schema");
          const { eq } = await import("drizzle-orm");
          const { db } = await import("@/db");
          const [profile] = await db
            .select({ userId: specialistProfiles.userId })
            .from(specialistProfiles)
            .where(eq(specialistProfiles.id, request.selectedSpecialistId))
            .limit(1);
          if (profile) {
            await notificationService.send({
              userId: profile.userId,
              actorUserId: auth.callerUser.user.id,
              operation: "request_lifecycle",
              type: "request",
              title: "پایان کار تایید شد",
              body: "مشتری پایان کار را تایید کرد. پروژه آماده تسویه است.",
              link: `/specialist/projects`,
            });
          }
        }
      } catch {
        // non-fatal
      }
      // Also notify customer that review is now available
      await notificationService.send({
        userId: request.userId,
        actorUserId: auth.callerUser.user.id,
        operation: "request_lifecycle",
        type: "request",
        title: "امکان ثبت نظر",
        body: "پایان کار تایید شد — اکنون می‌توانید امتیاز و نظر خود را ثبت کنید.",
        link: `/client/requests/${reqId}/review`,
      });
    }

    return NextResponse.json({
      success: true,
      message: result.message,
      data: { ...result, completionNote, completedAt: now.toISOString() },
    });
  } catch (err) {
    console.error("[request-transition] error", err);
    return NextResponse.json(
      { error: "WORKFLOW_ERROR", message: "خطا در پردازش تغییر وضعیت" },
      { status: 500 }
    );
  }
  });
}
