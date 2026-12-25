// ─── COMMISSION PAYMENT (V2, ZIBAL) ────────────────────────────────────────
// The specialist pays Karixo's commission invoice through the existing
// gateway stack. Discipline mirrors the legacy customer escrow chain:
//   reserve an attempt under lock → call gateway → persist trackId →
//   browser callback only IDENTIFIES the attempt → server-side Verify →
//   bind trackId + orderId + exact amount → atomically mark invoice paid.
// A callback alone never confirms payment. Attempts are idempotent:
// retries reuse the live attempt or create a new one only after the previous
// reaches a terminal/failed state.
import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  commissionInvoices,
  commissionPaymentAttempts,
  specialistFirstCommissionRedemptions,
} from "@/db/schema";
import { withRlsUserTransaction, type RlsUserIdentity } from "@/db/rls-identity";
import { paymentGatewayService } from "@/services/payment/payment-service";
import { appendFinancialAudit } from "@/services/finance/ledger-service";

const LIVE_ATTEMPT_STATUSES = ["created", "redirected", "callback_received", "verifying"] as const;

function redirectUrlFor(provider: string, gatewayRef: string | null, amountMinor: bigint): string | null {
  if (!gatewayRef) return null;
  if (provider === "zibal") return `https://gateway.zibal.ir/start/${gatewayRef}`;
  if (provider === "mock") return `/payment-gateway?txn=${gatewayRef}&amount=${amountMinor.toString()}`;
  return null;
}

function isUniqueViolation(error: unknown): boolean {
  const code = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

export type StartCommissionPaymentResult =
  | { kind: "started"; attemptId: string; provider: string; redirectUrl: string; amountMinor: bigint; currency: string; reused: boolean }
  | { kind: "attempt_in_progress"; attemptId: string; provider: string; redirectUrl: string | null; amountMinor: bigint; currency: string }
  | { kind: "not_found" }
  | { kind: "not_payable"; invoiceStatus: string }
  | { kind: "gateway_unavailable"; attemptId: string | null; errorCode: string };

export async function startCommissionPayment(
  identity: RlsUserIdentity,
  invoiceId: string,
  idempotencyKey: string,
  callbackBaseUrl: string,
): Promise<StartCommissionPaymentResult> {
  const providerName = paymentGatewayService.providerName;

  const reserved = await withRlsUserTransaction(db, identity, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`commission-invoice:${invoiceId}`}, 0))`);
    const [invoice] = await tx
      .select()
      .from(commissionInvoices)
      .where(eq(commissionInvoices.id, invoiceId))
      .for("update")
      .limit(1);
    if (!invoice) return { kind: "not_found" as const };
    if (invoice.status !== "issued") return { kind: "not_payable", invoiceStatus: invoice.status } as const;

    const [sameKey] = await tx
      .select()
      .from(commissionPaymentAttempts)
      .where(eq(commissionPaymentAttempts.idempotencyKey, idempotencyKey))
      .limit(1);
    if (sameKey) {
      if (sameKey.invoiceId !== invoice.id) return { kind: "idempotency_conflict" as const };
      return {
        kind: "reuse" as const,
        attempt: sameKey,
        amountMinor: invoice.amountMinor,
        currency: invoice.currency,
      };
    }

    const [live] = await tx
      .select()
      .from(commissionPaymentAttempts)
      .where(and(
        eq(commissionPaymentAttempts.invoiceId, invoice.id),
        inArray(commissionPaymentAttempts.status, [...LIVE_ATTEMPT_STATUSES]),
      ))
      .orderBy(desc(commissionPaymentAttempts.createdAt))
      .limit(1);
    if (live) {
      return { kind: "live" as const, attempt: live, amountMinor: invoice.amountMinor, currency: invoice.currency };
    }

    const attemptId = `cmp_${Date.now()}_${randomBytes(8).toString("hex")}`;
    const [attempt] = await tx
      .insert(commissionPaymentAttempts)
      .values({
        id: attemptId,
        invoiceId: invoice.id,
        specialistId: invoice.specialistId,
        specialistUserId: invoice.specialistUserId,
        provider: providerName === "fail_closed" ? "unconfigured" : providerName,
        amountMinor: invoice.amountMinor,
        currency: invoice.currency,
        status: "created",
        orderId: attemptId,
        idempotencyKey,
      })
      .returning();
    return { kind: "created" as const, attempt, amountMinor: invoice.amountMinor, currency: invoice.currency };
  });

  if (reserved.kind === "not_found") return { kind: "not_found" };
  if (reserved.kind === "not_payable") return { kind: "not_payable", invoiceStatus: reserved.invoiceStatus };
  if (reserved.kind === "idempotency_conflict") {
    return { kind: "gateway_unavailable", attemptId: null, errorCode: "idempotency_conflict" };
  }
  if (reserved.kind === "reuse") {
    const attempt = reserved.attempt;
    if (attempt.status === "succeeded") {
      return {
        kind: "started",
        attemptId: attempt.id,
        provider: attempt.provider,
        redirectUrl: redirectUrlFor(attempt.provider, attempt.gatewayRef, attempt.amountMinor) ?? "",
        amountMinor: attempt.amountMinor,
        currency: attempt.currency,
        reused: true,
      };
    }
    if ((LIVE_ATTEMPT_STATUSES as readonly string[]).includes(attempt.status)) {
      return {
        kind: "attempt_in_progress",
        attemptId: attempt.id,
        provider: attempt.provider,
        redirectUrl: redirectUrlFor(attempt.provider, attempt.gatewayRef, attempt.amountMinor),
        amountMinor: attempt.amountMinor,
        currency: attempt.currency,
      };
    }
    // Same idempotency key but a terminal failed attempt: the caller must use
    // a fresh key for a genuinely new payment try (safe-retry contract).
    return { kind: "gateway_unavailable", attemptId: attempt.id, errorCode: "attempt_failed_retry_with_new_key" };
  }
  if (reserved.kind === "live") {
    const attempt = reserved.attempt;
    return {
      kind: "attempt_in_progress",
      attemptId: attempt.id,
      provider: attempt.provider,
      redirectUrl: redirectUrlFor(attempt.provider, attempt.gatewayRef, attempt.amountMinor),
      amountMinor: attempt.amountMinor,
      currency: attempt.currency,
    };
  }

  // Gateway session creation happens outside any DB transaction.
  const attempt = reserved.attempt;
  const amountNumber = Number(attempt.amountMinor);
  if (!Number.isSafeInteger(amountNumber)) {
    await markCommissionAttemptFailed(identity, attempt.id, "amount_out_of_range");
    return { kind: "gateway_unavailable", attemptId: attempt.id, errorCode: "amount_out_of_range" };
  }
  const separator = callbackBaseUrl.includes("?") ? "&" : "?";
  const callbackUrl =
    providerName === "zibal" || providerName === "mock"
      ? `${callbackBaseUrl}${separator}provider=${encodeURIComponent(providerName)}`
      : callbackBaseUrl;
  const created = await paymentGatewayService.createPayment({
    amount: amountNumber,
    requestId: attempt.invoiceId,
    attemptId: attempt.id,
    callbackUrl,
    idempotencyKey,
    description: "پرداخت کمیسیون کاریخو",
  });

  if (!created.success || !created.gatewayRef) {
    await markCommissionAttemptFailed(identity, attempt.id, created.errorCode ?? "create_failed");
    return { kind: "gateway_unavailable", attemptId: attempt.id, errorCode: created.errorCode ?? "create_failed" };
  }

  try {
    await withRlsUserTransaction(db, identity, async (tx) => {
      const [updated] = await tx
        .update(commissionPaymentAttempts)
        .set({ status: "redirected", gatewayRef: created.gatewayRef, updatedAt: new Date() })
        .where(and(eq(commissionPaymentAttempts.id, attempt.id), eq(commissionPaymentAttempts.status, "created")))
        .returning({ id: commissionPaymentAttempts.id });
      if (!updated) throw new Error("COMMISSION_ATTEMPT_STATE_CHANGED");
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      await markCommissionAttemptStatus(identity, attempt.id, "reconciliation_required", "duplicate_gateway_ref");
      return { kind: "gateway_unavailable", attemptId: attempt.id, errorCode: "duplicate_gateway_ref" };
    }
    throw error;
  }

  return {
    kind: "started",
    attemptId: attempt.id,
    provider: attempt.provider,
    redirectUrl: created.redirectUrl,
    amountMinor: attempt.amountMinor,
    currency: attempt.currency,
    reused: false,
  };
}

async function markCommissionAttemptFailed(identity: RlsUserIdentity, attemptId: string, reason: string): Promise<void> {
  await markCommissionAttemptStatus(identity, attemptId, "failed", reason);
}

async function markCommissionAttemptStatus(
  identity: RlsUserIdentity,
  attemptId: string,
  status: string,
  failureReason?: string,
): Promise<void> {
  await withRlsUserTransaction(db, identity, async (tx) => {
    await tx
      .update(commissionPaymentAttempts)
      .set({
        status: status as typeof commissionPaymentAttempts.$inferInsert.status,
        ...(failureReason ? { failureReason } : {}),
        updatedAt: new Date(),
      })
      .where(eq(commissionPaymentAttempts.id, attemptId));
  });
}

export type ConfirmCommissionPaymentResult =
  | { kind: "confirmed"; invoiceId: string; attemptId: string; alreadyPaid: boolean }
  | { kind: "not_found" }
  | { kind: "provider_mismatch" }
  | { kind: "failed"; reason: string }
  | { kind: "unknown"; reason: string }
  | { kind: "needs_reconciliation"; reason: string };

type TrackLookupRow = {
  id: string;
  invoice_id: string;
  specialist_id: string;
  specialist_user_id: string;
  provider: string;
  amount_minor: string | number;
  currency: string;
  status: string;
  order_id: string;
};

/**
 * Confirms a commission payment after a gateway browser return. The callback
 * only identifies the attempt by trackId; the authoritative outcome comes
 * from the provider Verify call bound to this attempt's orderId and amount.
 */
export async function confirmCommissionPaymentByTrackId(
  trackId: string,
  provider: string,
  callbackIndicatedFailure: boolean,
): Promise<ConfirmCommissionPaymentResult> {
  const lookup = await db.execute(
    sql`SELECT * FROM public.karixo_rls_commission_attempt_by_track(${trackId})`,
  );
  const row = lookup.rows[0] as TrackLookupRow | undefined;
  if (!row) return { kind: "not_found" };
  if (row.provider !== provider) return { kind: "provider_mismatch" };
  if (row.provider === "unconfigured") return { kind: "needs_reconciliation", reason: "provider_unconfigured" };

  const identity: RlsUserIdentity = { kind: "user", subject: row.specialist_user_id };

  // Mark the attempt as verifying (idempotent; a succeeded attempt short-circuits).
  const preState = await withRlsUserTransaction(db, identity, async (tx) => {
    const [attempt] = await tx
      .select()
      .from(commissionPaymentAttempts)
      .where(eq(commissionPaymentAttempts.id, row.id))
      .for("update")
      .limit(1);
    if (!attempt) return { kind: "missing" as const };
    if (attempt.status === "succeeded") return { kind: "succeeded" as const, attempt };
    if (attempt.status === "verifying") return { kind: "verifying" as const, attempt };
    const [updated] = await tx
      .update(commissionPaymentAttempts)
      .set({ status: "verifying", updatedAt: new Date() })
      .where(eq(commissionPaymentAttempts.id, attempt.id))
      .returning();
    return { kind: "verifying" as const, attempt: updated ?? attempt };
  });
  if (preState.kind === "missing") return { kind: "not_found" };
  if (preState.kind === "succeeded") {
    return { kind: "confirmed", invoiceId: row.invoice_id, attemptId: row.id, alreadyPaid: true };
  }

  // The mock gateway has no authoritative verify: a failure callback is final.
  if (provider === "mock" && callbackIndicatedFailure) {
    await markCommissionAttemptFailed(identity, row.id, "callback_failed");
    return { kind: "failed", reason: "callback_failed" };
  }

  const verified = await paymentGatewayService.verifyPayment(
    { gatewayRef: trackId, amount: Number(row.amount_minor), attemptId: row.order_id },
    provider,
  );

  if (!verified.success) {
    const code = verified.errorCode ?? "unknown";
    if (code === "provider_timeout" || code === "unknown") {
      await markCommissionAttemptStatus(identity, row.id, "unknown", code);
      return { kind: "unknown", reason: code };
    }
    if (code === "signature_invalid") {
      await markCommissionAttemptStatus(identity, row.id, "reconciliation_required", code);
      return { kind: "needs_reconciliation", reason: code };
    }
    await markCommissionAttemptFailed(identity, row.id, code);
    return { kind: "failed", reason: code };
  }

  if (verified.paidAmount != null && BigInt(verified.paidAmount) !== BigInt(row.amount_minor)) {
    await markCommissionAttemptStatus(identity, row.id, "reconciliation_required", "amount_mismatch");
    return { kind: "needs_reconciliation", reason: "amount_mismatch" };
  }

  // Definitive provider proof: settle attempt + invoice atomically.
  return withRlsUserTransaction(db, identity, async (tx) => {
    const [attempt] = await tx
      .select()
      .from(commissionPaymentAttempts)
      .where(eq(commissionPaymentAttempts.id, row.id))
      .for("update")
      .limit(1);
    if (!attempt) return { kind: "not_found" as const };
    if (attempt.status === "succeeded") {
      return { kind: "confirmed", invoiceId: row.invoice_id, attemptId: row.id, alreadyPaid: true } as const;
    }
    const [invoice] = await tx
      .select()
      .from(commissionInvoices)
      .where(eq(commissionInvoices.id, attempt.invoiceId))
      .for("update")
      .limit(1);
    if (!invoice) return { kind: "not_found" as const };
    if (invoice.status === "paid" && invoice.paidViaAttemptId === attempt.id) {
      return { kind: "confirmed", invoiceId: invoice.id, attemptId: attempt.id, alreadyPaid: true } as const;
    }
    if (invoice.status !== "issued") {
      await tx.update(commissionPaymentAttempts).set({
        status: "reconciliation_required",
        failureReason: "invoice_not_issued",
        updatedAt: new Date(),
      }).where(eq(commissionPaymentAttempts.id, attempt.id));
      return { kind: "needs_reconciliation", reason: "invoice_not_issued" } as const;
    }
    if (attempt.amountMinor !== invoice.amountMinor || attempt.currency !== invoice.currency) {
      await tx.update(commissionPaymentAttempts).set({
        status: "reconciliation_required",
        failureReason: "amount_or_currency_mismatch",
        updatedAt: new Date(),
      }).where(eq(commissionPaymentAttempts.id, attempt.id));
      return { kind: "needs_reconciliation", reason: "amount_or_currency_mismatch" } as const;
    }

    const now = new Date();
    await tx.update(commissionPaymentAttempts).set({
      status: "succeeded",
      succeededAt: now,
      failureReason: null,
      updatedAt: now,
    }).where(eq(commissionPaymentAttempts.id, attempt.id));
    await tx.update(commissionInvoices).set({
      status: "paid",
      paidAt: now,
      paidViaAttemptId: attempt.id,
    }).where(eq(commissionInvoices.id, invoice.id));
    await appendFinancialAudit(tx, {
      actorId: identity.subject,
      actorRole: "specialist",
      action: "commission_payment_confirmed",
      entityType: "commission_invoice",
      entityId: invoice.id,
      amountMinor: invoice.amountMinor,
      currency: invoice.currency,
      afterState: { attemptId: attempt.id, provider: attempt.provider },
    });
    return { kind: "confirmed", invoiceId: invoice.id, attemptId: attempt.id, alreadyPaid: false } as const;
  });
}

export type VoidCommissionInvoiceResult =
  | { kind: "voided"; quotaRestored: boolean }
  | { kind: "not_found" }
  | { kind: "not_voidable"; invoiceStatus: string };

/**
 * Administrative void of an unpaid commission invoice. Historical rows are
 * never deleted; the invoice transitions to `voided` with actor + reason.
 * Restoring the first-project quota is explicit (audited) and deletes only
 * the redemption claim row so a future completion can claim exemption again.
 */
export async function voidCommissionInvoice(
  identity: RlsUserIdentity,
  actorRole: string,
  invoiceId: string,
  reason: string,
  restoreQuota: boolean,
): Promise<VoidCommissionInvoiceResult> {
  return withRlsUserTransaction(db, identity, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`commission-invoice:${invoiceId}`}, 0))`);
    const [invoice] = await tx
      .select()
      .from(commissionInvoices)
      .where(eq(commissionInvoices.id, invoiceId))
      .for("update")
      .limit(1);
    if (!invoice) return { kind: "not_found" as const };
    if (invoice.status !== "issued" && invoice.status !== "overdue") {
      return { kind: "not_voidable", invoiceStatus: invoice.status } as const;
    }

    let quotaRestored = false;
    if (restoreQuota) {
      const [redemption] = await tx
        .select({ specialistId: specialistFirstCommissionRedemptions.specialistId })
        .from(specialistFirstCommissionRedemptions)
        .where(eq(specialistFirstCommissionRedemptions.contractId, invoice.contractId))
        .limit(1);
      if (redemption) {
        await tx
          .delete(specialistFirstCommissionRedemptions)
          .where(eq(specialistFirstCommissionRedemptions.contractId, invoice.contractId));
        quotaRestored = true;
      }
    }

    const now = new Date();
    await tx.update(commissionInvoices).set({
      status: "voided",
      voidedAt: now,
      voidReason: reason,
      voidedBy: identity.subject,
    }).where(eq(commissionInvoices.id, invoice.id));

    await appendFinancialAudit(tx, {
      actorId: identity.subject,
      actorRole,
      action: "commission_invoice_voided",
      entityType: "commission_invoice",
      entityId: invoice.id,
      amountMinor: invoice.amountMinor,
      currency: invoice.currency,
      reason,
      beforeState: { status: invoice.status },
      afterState: { status: "voided", quotaRestored },
    });

    return { kind: "voided" as const, quotaRestored };
  });
}

/**
 * Callback helper: run the trackId confirm under the attempt owner's RLS
 * identity (the public callback carries no session).
 */
export async function confirmCommissionPaymentUnauthenticated(
  trackId: string,
  provider: string,
  callbackIndicatedFailure: boolean,
): Promise<ConfirmCommissionPaymentResult> {
  return confirmCommissionPaymentByTrackId(trackId, provider, callbackIndicatedFailure);
}

