import { and, desc, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { bookings, commissionInvoices, contractAmountVersions, contractFirstCommissionSnapshots, requests, serviceContracts, specialistFirstCommissionRedemptions, specialistProfiles } from "@/db/schema";
import { withCallerUser } from "../../../_lib/slice";
import { withRlsUserTransaction } from "@/db/rls-identity";
import { toMinor, toMinorAllowZero, type CurrencyCode } from "@/core/finance/money";
import { validatePricingBreakdown, type AmountKind, type PricingModel, type ServiceOutcome, type VisitFeeTreatment } from "@/core/finance/contract-amounts";

const privateHeaders = { "Cache-Control": "private, no-store" };
const pricingModels = new Set<PricingModel>(["fixed", "estimate", "variable", "hourly", "milestone", "inspection"]);
const outcomes = new Set<ServiceOutcome>(["planned", "completed", "partial", "cancelled"]);
const treatments = new Set<VisitFeeTreatment>(["included", "additional", "waived"]);
const MAX_AMOUNT_MINOR = 1_000_000_000n;

type Params = { params: Promise<{ contractId: string }> };

function serializeVersion(row: typeof contractAmountVersions.$inferSelect) {
  return {
    id: row.id,
    contractId: row.contractId,
    revision: row.revision,
    pricingModel: row.pricingModel,
    amountKind: row.amountKind,
    amountMinor: row.amountMinor.toString(),
    currency: row.currency,
    budgetCapMinor: row.budgetCapMinor?.toString() ?? null,
    visitFeeMinor: row.visitFeeMinor.toString(),
    visitFeeTreatment: row.visitFeeTreatment,
    serviceOutcome: row.serviceOutcome,
    pricingDetails: row.pricingDetails,
    proposedByUserId: row.proposedByUserId,
    status: row.status,
    customerApprovedAt: row.customerApprovedAt?.toISOString() ?? null,
    specialistApprovedAt: row.specialistApprovedAt?.toISOString() ?? null,
    decisionBy: row.decisionBy,
    decisionReason: row.decisionReason,
    supersededByRevision: row.supersededByRevision,
    createdAt: row.createdAt.toISOString(),
  };
}

async function participantContract(contractId: string, userId: string, role: string) {
  const [row] = await db.select({
    contract: serviceContracts,
    specialistUserId: specialistProfiles.userId,
  }).from(serviceContracts)
    .innerJoin(specialistProfiles, eq(specialistProfiles.id, serviceContracts.specialistId))
    .where(eq(serviceContracts.id, contractId)).limit(1);
  if (!row) return null;
  const customer = role === "client" && row.contract.customerUserId === userId;
  const specialist = role === "specialist" && row.specialistUserId === userId;
  return customer || specialist ? row : null;
}

export async function GET(req: NextRequest, { params }: Params) {
  return withCallerUser(req, async (auth) => {
    const { contractId } = await params;
    if (!await participantContract(contractId, auth.callerUser.user.id, auth.callerUser.user.role)) {
      return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    }
    const rows = await db.select().from(contractAmountVersions)
      .where(eq(contractAmountVersions.contractId, contractId))
      .orderBy(desc(contractAmountVersions.revision));
    const [snapshot] = await db.select().from(contractFirstCommissionSnapshots)
      .where(eq(contractFirstCommissionSnapshots.contractId, contractId)).limit(1);
    const [redemption] = await db.select().from(specialistFirstCommissionRedemptions)
      .where(eq(specialistFirstCommissionRedemptions.contractId, contractId)).limit(1);
    return NextResponse.json({
      success: true,
      data: rows.map(serializeVersion),
      firstContractCommissionBenefit: snapshot ? {
        eligibleAtCreation: snapshot.eligible,
        snapshotReason: snapshot.snapshotReason,
        policyVersion: snapshot.policyVersion,
        snapshottedAt: snapshot.snapshottedAt.toISOString(),
        consumed: Boolean(redemption),
        finalAmountMinor: redemption?.finalAmountMinor.toString() ?? null,
        currency: redemption?.currency ?? null,
        redeemedAt: redemption?.redeemedAt.toISOString() ?? null,
      } : null,
    }, { headers: privateHeaders });
  });
}

export async function POST(req: NextRequest, { params }: Params) {
  return withCallerUser(req, async (auth) => {
    const { contractId } = await params;
    const userId = auth.callerUser.user.id;
    const role = auth.callerUser.user.role;
    if (!await participantContract(contractId, userId, role)) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("invalid");
      body = parsed as Record<string, unknown>;
    } catch { return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 }); }

    const pricingModel = typeof body.pricingModel === "string" && pricingModels.has(body.pricingModel as PricingModel)
      ? body.pricingModel as PricingModel : null;
    const amountKind = body.amountKind === "final" ? "final" : body.amountKind === "estimate" ? "estimate" : null;
    const serviceOutcome = typeof body.serviceOutcome === "string" && outcomes.has(body.serviceOutcome as ServiceOutcome)
      ? body.serviceOutcome as ServiceOutcome : null;
    const visitFeeTreatment = typeof body.visitFeeTreatment === "string" && treatments.has(body.visitFeeTreatment as VisitFeeTreatment)
      ? body.visitFeeTreatment as VisitFeeTreatment : "included";
    const currency = body.currency === "IRR" ? "IRR" : body.currency === "TOMAN" || body.currency == null ? "TOMAN" : null;
    if (!pricingModel || !amountKind || !serviceOutcome || !currency) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "مدل قیمت، نوع مبلغ، نتیجه خدمت یا ارز نامعتبر است" }, { status: 400 });
    }
    let amountMinor: bigint;
    let budgetCapMinor: bigint | null;
    let visitFeeMinor: bigint;
    try {
      amountMinor = body.amountMinor === 0 || body.amountMinor === "0" ? 0n : toMinor(body.amountMinor as number | string);
      budgetCapMinor = body.budgetCapMinor == null || body.budgetCapMinor === "" ? null
        : toMinor(body.budgetCapMinor as number | string);
      visitFeeMinor = body.visitFeeMinor == null || body.visitFeeMinor === "" || body.visitFeeMinor === 0 || body.visitFeeMinor === "0"
        ? 0n : toMinor(body.visitFeeMinor as number | string);
    } catch { return NextResponse.json({ error: "VALIDATION_ERROR", message: "مبلغ باید تومان صحیح و در محدودهٔ مجاز باشد" }, { status: 400 }); }
    if (amountMinor > MAX_AMOUNT_MINOR || (budgetCapMinor !== null && budgetCapMinor > MAX_AMOUNT_MINOR) || visitFeeMinor > MAX_AMOUNT_MINOR) {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "مبلغ از سقف مجاز بیشتر است" }, { status: 400 });
    }
    const pricingDetails = typeof body.pricingDetails === "object" && body.pricingDetails !== null && !Array.isArray(body.pricingDetails)
      ? body.pricingDetails as Record<string, unknown> : {};
    try {
      validatePricingBreakdown({ pricingModel, amountKind, amountMinor, budgetCapMinor, visitFeeMinor,
        visitFeeTreatment, serviceOutcome, pricingDetails });
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "INVALID_PRICING_TERMS" }, { status: 400 });
    }

    const result = await withRlsUserTransaction(db, { kind: "user", subject: userId }, async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`contract-amount:${contractId}`}, 0))`);
      const [contract] = await tx.select().from(serviceContracts).where(eq(serviceContracts.id, contractId)).limit(1);
      if (!contract || contract.status !== "active") return { kind: "not_found" as const };
      // Marketplace v2: the amount is frozen in the contract snapshot at
      // acceptance. There is no amount-agreement/amendment step — neither
      // party may propose a new amount version. History stays readable (GET).
      if (contract.workflowVersion === "v2_direct") return { kind: "v2_amount_locked" as const };
      if (contract.currency !== currency) return { kind: "currency_mismatch" as const };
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
      if (amountKind === "final" && serviceOutcome !== "cancelled" &&
          !["service_completed", "customer_confirmed", "waiting_settlement", "settled", "completed"].includes(workflowStatus ?? "")) {
        return { kind: "service_not_completed" as const };
      }
      if (amountKind === "final" && serviceOutcome === "cancelled" && workflowStatus !== "cancelled") {
        return { kind: "service_not_cancelled" as const };
      }
      const [profile] = await tx.select({ userId: specialistProfiles.userId }).from(specialistProfiles)
        .where(eq(specialistProfiles.id, contract.specialistId)).limit(1);
      if (!profile || ![contract.customerUserId, profile.userId].includes(userId)) return { kind: "not_found" as const };
      const invoices = await tx.select({ status: commissionInvoices.status }).from(commissionInvoices)
        .where(eq(commissionInvoices.contractId, contractId));
      const [latest] = await tx.select().from(contractAmountVersions)
        .where(eq(contractAmountVersions.contractId, contractId))
        .orderBy(desc(contractAmountVersions.revision)).limit(1);
      if (latest?.status === "disputed") return { kind: "disputed" as const };
      // Since 0137 the commission invoice exists from the specialist's
      // declaration. A PAID invoice locks the amount for good; an unpaid one
      // locks estimates and blocks nothing else — a revised final amount
      // (after rejection, or superseding a pending declaration) replaces it
      // on bilateral approval. Voided rows are history and never block.
      if (invoices.some((invoice) => invoice.status === "paid")) return { kind: "invoice_exists" as const };
      if (amountKind === "estimate" && invoices.some((invoice) => invoice.status !== "voided")) {
        return { kind: "invoice_exists" as const };
      }
      const [approvedEstimate] = await tx.select().from(contractAmountVersions).where(and(
        eq(contractAmountVersions.contractId, contractId),
        eq(contractAmountVersions.status, "approved"),
        eq(contractAmountVersions.amountKind, "estimate"),
      )).orderBy(desc(contractAmountVersions.revision)).limit(1);
      if (approvedEstimate?.budgetCapMinor != null && amountMinor > approvedEstimate.budgetCapMinor &&
          (budgetCapMinor == null || budgetCapMinor < amountMinor)) return { kind: "cap_exceeded" as const };

      const revision = (latest?.revision ?? 0) + 1;
      if (latest?.status === "pending") {
        await tx.update(contractAmountVersions).set({ status: "superseded", supersededByRevision: revision })
          .where(and(eq(contractAmountVersions.id, latest.id), eq(contractAmountVersions.status, "pending")));
      }
      const [row] = await tx.insert(contractAmountVersions).values({
        contractId,
        revision,
        pricingModel,
        amountKind,
        amountMinor,
        currency: currency as CurrencyCode,
        budgetCapMinor,
        visitFeeMinor,
        visitFeeTreatment,
        serviceOutcome,
        pricingDetails,
        proposedByUserId: userId,
        status: "pending",
      }).returning();
      return { kind: "created" as const, row };
    });
    if (result.kind === "v2_amount_locked") return NextResponse.json({ error: "AMOUNT_LOCKED_V2", message: "مبلغ قراردادهای مدل جدید هنگام پذیرش پیشنهاد تثبیت شده است و قابل تغییر یا توافق مجدد نیست" }, { status: 409 });
    if (result.kind === "not_found") return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    if (result.kind === "currency_mismatch") return NextResponse.json({ error: "CURRENCY_MISMATCH", message: "ارز مبلغ باید دقیقاً با ارز snapshot قرارداد یکسان باشد" }, { status: 409 });
    if (result.kind === "service_not_completed") return NextResponse.json({ error: "SERVICE_NOT_COMPLETED", message: "مبلغ نهایی فقط پس از ثبت تکمیل خدمت پذیرفته می‌شود" }, { status: 409 });
    if (result.kind === "service_not_cancelled") return NextResponse.json({ error: "SERVICE_NOT_CANCELLED", message: "ثبت مبلغ لغو فقط پس از ثبت لغو رزرو یا درخواست مجاز است" }, { status: 409 });
    if (result.kind === "invoice_exists") return NextResponse.json({ error: "INVOICE_LOCKED", message: "پس از صدور صورتحساب، اصلاح مبلغ باید از مسیر اصلاح مالی مستند انجام شود" }, { status: 409 });
    if (result.kind === "disputed") return NextResponse.json({ error: "DISPUTE_REVIEW_REQUIRED" }, { status: 409 });
    if (result.kind === "cap_exceeded") return NextResponse.json({ error: "BUDGET_CAP_EXCEEDED", message: "عبور از سقف قبلی نیازمند سقف جدید و تأیید مستقل هر دو طرف است" }, { status: 409 });
    return NextResponse.json({ success: true, data: serializeVersion(result.row) }, { status: 201, headers: privateHeaders });
  });
}
