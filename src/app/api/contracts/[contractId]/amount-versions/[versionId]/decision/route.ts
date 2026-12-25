import { and, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { bookings, contractAmountVersions, requests, serviceContracts, specialistProfiles } from "@/db/schema";
import { withCallerUser } from "../../../../../_lib/slice";
import { withRlsUserTransaction } from "@/db/rls-identity";

const privateHeaders = { "Cache-Control": "private, no-store" };
type Params = { params: Promise<{ contractId: string; versionId: string }> };

function serialize(row: typeof contractAmountVersions.$inferSelect) {
  return {
    id: row.id,
    contractId: row.contractId,
    revision: row.revision,
    amountMinor: row.amountMinor.toString(),
    currency: row.currency,
    amountKind: row.amountKind,
    pricingModel: row.pricingModel,
    serviceOutcome: row.serviceOutcome,
    status: row.status,
    customerApprovedAt: row.customerApprovedAt?.toISOString() ?? null,
    specialistApprovedAt: row.specialistApprovedAt?.toISOString() ?? null,
    decisionBy: row.decisionBy,
    decisionReason: row.decisionReason,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function POST(req: NextRequest, { params }: Params) {
  return withCallerUser(req, async (auth) => {
    const { contractId, versionId } = await params;
    const userId = auth.callerUser.user.id;
    const role = auth.callerUser.user.role;
    if (role !== "client" && role !== "specialist") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    let body: { decision?: unknown; reason?: unknown };
    try { body = await req.json(); }
    catch { return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 }); }
    const decision = body.decision === "approve" || body.decision === "reject" || body.decision === "dispute"
      ? body.decision : null;
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) : "";
    if (!decision || ((decision === "reject" || decision === "dispute") && reason.length < 5)) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "تصمیم یا دلیل اختلاف نامعتبر است" }, { status: 400 });
    }

    const result = await withRlsUserTransaction(db, { kind: "user", subject: userId }, async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`contract-amount:${contractId}`}, 0))`);
      const [contract] = await tx.select({
        customerUserId: serviceContracts.customerUserId,
        requestId: serviceContracts.requestId,
        bookingId: serviceContracts.bookingId,
        specialistId: serviceContracts.specialistId,
        specialistUserId: specialistProfiles.userId,
      }).from(serviceContracts).innerJoin(specialistProfiles, eq(specialistProfiles.id, serviceContracts.specialistId))
        .where(eq(serviceContracts.id, contractId)).limit(1);
      if (!contract) return { kind: "not_found" as const };
      const isCustomer = role === "client" && userId === contract.customerUserId;
      const isSpecialist = role === "specialist" && userId === contract.specialistUserId;
      if (!isCustomer && !isSpecialist) return { kind: "not_found" as const };
      const [version] = await tx.select().from(contractAmountVersions)
        .where(and(eq(contractAmountVersions.id, versionId), eq(contractAmountVersions.contractId, contractId)))
        .limit(1);
      if (!version) return { kind: "not_found" as const };
      if (version.status === "approved" && decision === "approve") return { kind: "already_approved" as const, row: version };
      if (version.status !== "pending") return { kind: "conflict" as const, row: version };
      if (decision === "approve" && version.amountKind === "final") {
        let workflowStatus: string | null = null;
        if (contract.requestId) {
          const [request] = await tx.select({ status: requests.status }).from(requests)
            .where(eq(requests.id, contract.requestId)).limit(1);
          workflowStatus = request?.status ?? null;
        } else if (contract.bookingId) {
          const [booking] = await tx.select({ status: bookings.status }).from(bookings)
            .where(eq(bookings.id, contract.bookingId)).limit(1);
          workflowStatus = booking?.status ?? null;
        }
        if (version.serviceOutcome === "cancelled" ? workflowStatus !== "cancelled"
          : !["service_completed", "customer_confirmed", "waiting_settlement", "settled", "completed"].includes(workflowStatus ?? "")) {
          return { kind: "service_not_completed" as const, row: version };
        }
      }

      if (decision === "approve") {
        const ownApproval = isCustomer ? version.customerApprovedAt : version.specialistApprovedAt;
        if (ownApproval) return { kind: "already_approved" as const, row: version };
        const bothApprove = isCustomer ? Boolean(version.specialistApprovedAt) : Boolean(version.customerApprovedAt);
        const [updated] = await tx.update(contractAmountVersions).set({
          ...(isCustomer ? { customerApprovedAt: new Date() } : { specialistApprovedAt: new Date() }),
          status: bothApprove ? "approved" : "pending",
        }).where(and(eq(contractAmountVersions.id, versionId), eq(contractAmountVersions.status, "pending"))).returning();
        return updated ? { kind: "done" as const, row: updated } : { kind: "conflict" as const, row: version };
      }
      const [updated] = await tx.update(contractAmountVersions).set({
        status: decision === "reject" ? "rejected" : "disputed",
        decisionBy: userId,
        decisionReason: reason,
      }).where(and(eq(contractAmountVersions.id, versionId), eq(contractAmountVersions.status, "pending"))).returning();
      return updated ? { kind: "done" as const, row: updated } : { kind: "conflict" as const, row: version };
    });

    if (result.kind === "not_found") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (result.kind === "conflict") return NextResponse.json({ error: "AMOUNT_VERSION_CONFLICT", data: serialize(result.row) }, { status: 409 });
    if (result.kind === "service_not_completed") return NextResponse.json({ error: "SERVICE_NOT_COMPLETED", message: "تأیید مبلغ نهایی تا ثبت تکمیل خدمت ممکن نیست" }, { status: 409 });

    // Marketplace v2: bilateral agreement on a v2_direct final amount
    // ensures the commission outcome for THIS revision. The obligation
    // normally already settled at the specialist's declaration (0137), so
    // this is an idempotent ensure — except when the amount was revised
    // after issuance (customer rejected, new revision approved), where the
    // stale unpaid invoice is voided and replaced. Participation was
    // verified inside the transaction above; a retry is safe.
    let commission: { status: string; invoiceKind?: string } | undefined;
    if (decision === "approve" && result.row.status === "approved" && result.row.amountKind === "final") {
      const [contract] = await db
        .select({
          workflowVersion: serviceContracts.workflowVersion,
          specialistUserId: specialistProfiles.userId,
        })
        .from(serviceContracts)
        .innerJoin(specialistProfiles, eq(specialistProfiles.id, serviceContracts.specialistId))
        .where(eq(serviceContracts.id, contractId))
        .limit(1);
      if (contract?.workflowVersion === "v2_direct" && contract.specialistUserId) {
        const { issueCommissionInvoice } = await import("@/services/finance/commission-invoice-service");
        // Invoice INSERT policy + guard trigger require the specialist's
        // bound identity and created_by; participation was verified in the
        // approval transaction above.
        const issued = await issueCommissionInvoice(
          { kind: "user", subject: contract.specialistUserId },
          contractId,
          { allowParticipantTrigger: true, replaceStaleUnpaid: true },
        );
        commission = { status: "issued", invoiceKind: issued.kind };
      }
    }

    return NextResponse.json({
      success: true,
      idempotent: result.kind === "already_approved",
      data: { ...serialize(result.row), ...(commission ? { commission } : {}) },
    }, { headers: privateHeaders });
  });
}
