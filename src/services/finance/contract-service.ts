// ─── KARIXO SERVICE CONTRACT ───────────────────────────────────────────────
// Created when a specialist is selected. Financial fields are a SNAPSHOT:
// later fee-policy edits never rewrite this row.

import { and, desc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { serviceContracts, contractAmountVersions, paymentPlans, requests, feePolicies, paymentPolicies } from "@/db/schema";
import {
  PLATFORM_CURRENCY,
  toDecimalString,
  toMinor,
  toMinorAllowZero,
  fromMinor,
} from "@/core/finance/money";
import { DEFAULT_FEE_POLICY, quoteFees, type FeeQuote, type FeePolicy } from "@/core/finance/feeEngine";
import { resolveCommissionPolicy } from "@/core/finance/commission-policy";
import { PLATFORM_DEFAULT_COMMISSION_PERCENTAGE } from "@/core/finance/platformRates";
import {
  DEFAULT_PAYMENT_POLICY,
  type PaymentPolicy,
  resolvePaymentPolicy,
} from "@/core/finance/paymentPolicy";

type Conn = typeof db;

async function resolveStoredFeePolicy(
  categoryId: string | null | undefined,
  serviceId: string | null | undefined,
  specialistId?: string | null,
  conn: Conn = db
): Promise<FeePolicy> {
  const now = new Date();
  const rows = await conn.select().from(feePolicies)
    .where(and(
      eq(feePolicies.isActive, true),
      lte(feePolicies.effectiveFrom, now),
      or(isNull(feePolicies.effectiveUntil), gt(feePolicies.effectiveUntil, now))!,
    ))
    .orderBy(desc(feePolicies.priority), desc(feePolicies.version));
  const { policy: row } = resolveCommissionPolicy(rows, { categoryId, serviceId, specialistId, asOf: now });
  if (!row) return { ...DEFAULT_FEE_POLICY, specialistFeeValue: PLATFORM_DEFAULT_COMMISSION_PERCENTAGE };

  return {
    id: row.id,
    version: row.version,
    name: row.name,
    // Karixo's approved commercial policy has no customer marketplace fee.
    // Historical rows retain their stored values; new quotes do not transfer
    // that legacy customer charge to a new contract.
    customerFeeType: "percentage",
    customerFeeValue: 0,
    specialistFeeType: row.specialistFeeType === "fixed" ? "fixed" : "percentage",
    specialistFeeValue: Number(row.specialistFeeValue),
    minFeeMinor: toMinorAllowZero(row.minFee),
    maxFeeMinor: row.maxFee == null ? null : toMinorAllowZero(row.maxFee),
    currency: (row.currency as "TOMAN" | "IRR") || PLATFORM_CURRENCY,
    categoryId: row.categoryId ?? undefined,
    serviceId: row.serviceId ?? undefined,
    effectiveFrom: row.effectiveFrom,
    effectiveUntil: row.effectiveUntil,
  };
}

export async function getDefaultCommissionPolicy(): Promise<{ type: FeePolicy["specialistFeeType"]; value: number }> {
  const policy = await resolveStoredFeePolicy(null, null, null);
  return { type: policy.specialistFeeType, value: policy.specialistFeeValue };
}

async function resolveStoredPaymentPolicy(
  categoryId?: string | null,
  serviceId?: string | null,
  conn: Conn = db
): Promise<PaymentPolicy> {
  const filters = [
    eq(paymentPolicies.isActive, true),
    categoryId ? or(eq(paymentPolicies.categoryId, categoryId), isNull(paymentPolicies.categoryId))! : isNull(paymentPolicies.categoryId),
    serviceId ? or(eq(paymentPolicies.serviceId, serviceId), isNull(paymentPolicies.serviceId))! : isNull(paymentPolicies.serviceId),
  ];

  const rows = await conn.select().from(paymentPolicies).where(and(...filters)).orderBy(desc(paymentPolicies.version)).limit(50);
  const selected = (serviceId ? rows.find((row) => row.serviceId === serviceId) : undefined)
    ?? (categoryId ? rows.find((row) => row.categoryId === categoryId && row.serviceId == null) : undefined)
    ?? rows.find((row) => row.isDefault && row.categoryId == null && row.serviceId == null)
    ?? rows.find((row) => row.categoryId == null && row.serviceId == null);
  if (!selected) return resolvePaymentPolicy({ categoryId });

  // The marketplace currently implements full, upfront payment only. Do not
  // silently snapshot milestone/post-completion policies without their money
  // collection and release workflows.
  if (selected.paymentMode !== "full") throw new Error("UNSUPPORTED_PAYMENT_MODE");

  return {
    id: selected.id,
    version: selected.version,
    name: selected.name,
    paymentMode: selected.paymentMode,
    contactUnlockRule: selected.contactUnlockRule,
    milestoneEnabled: false,
    minPaymentMinor: toMinor(Number(selected.minPayment)),
    refundPolicyVersion: selected.refundPolicyVersion,
    disputeWindowHours: selected.disputeWindowHours,
    reviewWindowHours: selected.reviewWindowHours,
    settlementPolicy: selected.settlementPolicy as PaymentPolicy["settlementPolicy"],
    feePolicyId: selected.feePolicyId ?? "fee_policy_default_v1",
    categoryId: selected.categoryId ?? undefined,
    serviceId: selected.serviceId ?? undefined,
  };
}

export async function quoteForOffer(
  input: {
    price: number | string;
    categoryId?: string | null;
    serviceId?: string | null;
    specialistId?: string | null;
  },
  options?: { enforceMinimum?: boolean; conn?: Conn },
): Promise<{ quote: FeeQuote; policy: PaymentPolicy; feePolicy: FeePolicy }> {
  const amountMinor = toMinor(input.price);
  const feePolicy = await resolveStoredFeePolicy(input.categoryId, input.serviceId, input.specialistId, options?.conn);
  // Marketplace offers and direct-booking prices are entered/displayed in
  // Toman. Until those intake paths carry an explicit currency field, an IRR
  // fee policy must not relabel the same integer amount as Rial.
  if (feePolicy.currency !== PLATFORM_CURRENCY) throw new Error("UNSUPPORTED_CONTRACT_CURRENCY");
  const quote = quoteFees(amountMinor, feePolicy);
  const policy = await resolveStoredPaymentPolicy(input.categoryId, input.serviceId, options?.conn);
  // The minimum is an escrow-viability guard for Karixo-collected payments.
  // v2_direct contracts collect nothing through Karixo (the customer pays
  // the specialist directly and only the commission is charged later), so
  // contract creation passes enforceMinimum:false — a legitimately small
  // offer must never make acceptance fail outright.
  if (options?.enforceMinimum !== false && amountMinor < policy.minPaymentMinor) throw new Error("PAYMENT_BELOW_MINIMUM");
  return { quote, policy, feePolicy };
}

export async function createContractFromAcceptance(
  conn: Conn,
  input: {
    requestId: string;
    offerId: string;
    customerUserId: string;
    specialistId: string;
    price: number | string;
    categoryId?: string | null;
    serviceId?: string | null;
  }
): Promise<{ contractId: string; quote: FeeQuote; policy: PaymentPolicy }> {
  // Serialize contract creation per request inside the caller's transaction
  // (mirrors the direct-booking path): the check-then-insert below must
  // never produce a second contract or a duplicate payment plan when two
  // accepts race. Policy reads run on the same connection/transaction.
  await conn.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`offer-contract:${input.requestId}`}, 0))`);

  const [existing] = await conn
    .select()
    .from(serviceContracts)
    .where(eq(serviceContracts.requestId, input.requestId))
    .limit(1);
  if (existing) {
    // Idempotent re-entry: the snapshot quote is authoritative; policy
    // resolution is informational here and must never fail the return.
    const policy = await resolveStoredPaymentPolicy(input.categoryId, input.serviceId, conn)
      .catch(() => resolvePaymentPolicy({ categoryId: input.categoryId }));
    return { contractId: existing.id, quote: quoteFromContractSnapshot(existing), policy };
  }

  const { quote, policy, feePolicy } = await quoteForOffer({
    price: input.price,
    categoryId: input.categoryId,
    serviceId: input.serviceId,
    specialistId: input.specialistId,
  }, { conn, enforceMinimum: false });

  const id = `ctr_${input.requestId}`;
  const [created] = await conn
    .insert(serviceContracts)
    .values({
      id,
      requestId: input.requestId,
      offerId: input.offerId,
      customerUserId: input.customerUserId,
      specialistId: input.specialistId,
      totalAmount: toDecimalString(quote.contractAmountMinor),
      amountMinor: Number(quote.contractAmountMinor),
      currency: quote.currency,
      customerFee: toDecimalString(quote.customerFeeMinor),
      specialistFee: toDecimalString(quote.specialistFeeMinor),
      platformFee: toDecimalString(quote.platformFeeMinor),
      customerPayable: toDecimalString(quote.customerPayableMinor),
      specialistNet: toDecimalString(quote.specialistNetMinor),
      feePolicyId: quote.feePolicyId,
      feePolicyVersion: quote.feePolicyVersion,
      paymentMode: policy.paymentMode,
      contactUnlockRule: policy.contactUnlockRule,
      refundPolicyVersion: policy.refundPolicyVersion,
      disputePolicyVersion: 1,
      workflowVersion: "v2_direct" as const,
      paymentTerms: {
        workflowVersion: "v2_direct",
        currency: quote.currency,
        rateLabel: quote.rateLabel,
        appliedRule: quote.appliedRule,
        commissionRateType: feePolicy.specialistFeeType,
        commissionRateValue: feePolicy.specialistFeeValue,
        commissionPayer: "specialist",
        commissionBasis: "accepted_offer_price",
        customerFeeMinor: quote.customerFeeMinor.toString(),
        paymentPolicyId: policy.id,
        paymentPolicyVersion: policy.version,
        paymentPolicyName: policy.name,
        paymentPolicyCategoryId: policy.categoryId ?? null,
        paymentPolicyServiceId: policy.serviceId ?? null,
        minPaymentMinor: policy.minPaymentMinor.toString(),
        settlementPolicy: policy.settlementPolicy,
        disputeWindowHours: policy.disputeWindowHours,
        reviewWindowHours: policy.reviewWindowHours,
      },
      status: "active",
    })
    .onConflictDoNothing()
    .returning({ id: serviceContracts.id });
  if (!created) {
    // Another transaction won the insert between the check and here; adopt
    // its contract instead of duplicating the payment plan.
    const [raced] = await conn.select().from(serviceContracts)
      .where(eq(serviceContracts.requestId, input.requestId)).limit(1);
    if (!raced) throw new Error("OFFER_CONTRACT_CREATE_CONFLICT");
    return { contractId: raced.id, quote: quoteFromContractSnapshot(raced), policy };
  }

  await conn.insert(paymentPlans).values({ contractId: id, mode: policy.paymentMode });

  return { contractId: id, quote, policy };
}

export async function createContractForDirectBooking(
  conn: Conn,
  input: {
    bookingId: string;
    customerUserId: string;
    specialistId: string;
    price: number | string;
    categoryId?: string | null;
    serviceId: string;
    depositAmount?: number | string | null;
    remainingAmount?: number | string | null;
  }
): Promise<{ contractId: string; quote: FeeQuote; policy: PaymentPolicy }> {
  await conn.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`direct-booking-contract:${input.bookingId}`}, 0))`);
  const [existing] = await conn.select().from(serviceContracts)
    .where(eq(serviceContracts.bookingId, input.bookingId)).limit(1);
  if (existing) return { contractId: existing.id, quote: quoteFromContractSnapshot(existing), policy: await resolveStoredPaymentPolicy(input.categoryId, input.serviceId, conn) };

  const { quote, policy, feePolicy } = await quoteForOffer({
    price: input.price,
    categoryId: input.categoryId,
    serviceId: input.serviceId,
    specialistId: input.specialistId,
  }, { conn, enforceMinimum: false });
  const contractId = `ctr_booking_${input.bookingId}`;
  const terms = {
    workflowVersion: "v2_direct",
    currency: quote.currency,
    rateLabel: quote.rateLabel,
    appliedRule: quote.appliedRule,
    commissionRateType: feePolicy.specialistFeeType,
    commissionRateValue: feePolicy.specialistFeeValue,
    commissionPayer: "specialist",
    commissionBasis: "bilaterally_approved_final_amount",
    origin: "direct_booking",
    bookingId: input.bookingId,
    paymentPolicyId: policy.id,
    paymentPolicyVersion: policy.version,
    paymentPolicyName: policy.name,
    paymentPolicyCategoryId: policy.categoryId ?? null,
    paymentPolicyServiceId: policy.serviceId ?? null,
    minPaymentMinor: policy.minPaymentMinor.toString(),
    legacyDepositAmount: input.depositAmount == null ? null : String(input.depositAmount),
    legacyRemainingAmount: input.remainingAmount == null ? null : String(input.remainingAmount),
    settlementPolicy: policy.settlementPolicy,
    disputeWindowHours: policy.disputeWindowHours,
    reviewWindowHours: policy.reviewWindowHours,
  };
  const [created] = await conn.insert(serviceContracts).values({
    id: contractId,
    requestId: null,
    bookingId: input.bookingId,
    offerId: null,
    customerUserId: input.customerUserId,
    specialistId: input.specialistId,
    totalAmount: toDecimalString(quote.contractAmountMinor),
    amountMinor: Number(quote.contractAmountMinor),
    currency: quote.currency,
    customerFee: toDecimalString(quote.customerFeeMinor),
    specialistFee: toDecimalString(quote.specialistFeeMinor),
    platformFee: toDecimalString(quote.platformFeeMinor),
    customerPayable: toDecimalString(quote.customerPayableMinor),
    specialistNet: toDecimalString(quote.specialistNetMinor),
    feePolicyId: quote.feePolicyId,
    feePolicyVersion: quote.feePolicyVersion,
    paymentMode: policy.paymentMode,
    contactUnlockRule: policy.contactUnlockRule,
    refundPolicyVersion: policy.refundPolicyVersion,
    disputePolicyVersion: 1,
    workflowVersion: "v2_direct" as const,
    paymentTerms: terms,
    status: "active",
  }).onConflictDoNothing().returning({ id: serviceContracts.id });
  if (!created) {
    const [raced] = await conn.select().from(serviceContracts)
      .where(eq(serviceContracts.bookingId, input.bookingId)).limit(1);
    if (!raced) throw new Error("DIRECT_BOOKING_CONTRACT_CREATE_CONFLICT");
    return { contractId: raced.id, quote: quoteFromContractSnapshot(raced), policy };
  }

  await conn.insert(paymentPlans).values({ contractId, mode: policy.paymentMode });
  // The configured service price is an initial estimate/proposal, not a final
  // commission basis. Both parties must explicitly approve a final version
  // after the booking workflow records completion.
  await conn.insert(contractAmountVersions).values({
    contractId,
    revision: 1,
    pricingModel: "fixed",
    amountKind: "estimate",
    amountMinor: quote.contractAmountMinor,
    currency: quote.currency,
    budgetCapMinor: null,
    visitFeeMinor: 0n,
    visitFeeTreatment: "included",
    serviceOutcome: "planned",
    pricingDetails: { source: "direct_booking_service_price", bookingId: input.bookingId },
    proposedByUserId: input.customerUserId,
    status: "pending",
  });
  return { contractId, quote, policy };
}

export async function getContractByRequest(requestId: string) {
  const [row] = await db
    .select()
    .from(serviceContracts)
    .where(eq(serviceContracts.requestId, requestId))
    .limit(1);
  return row ?? null;
}

export function quoteFromContractSnapshot(row: typeof serviceContracts.$inferSelect): FeeQuote {
  return {
    currency: (row.currency as "TOMAN" | "IRR") || PLATFORM_CURRENCY,
    feePolicyId: row.feePolicyId ?? "fee_policy_default_v1",
    feePolicyVersion: row.feePolicyVersion,
    contractAmountMinor: toMinor(row.totalAmount),
    customerFeeMinor: toMinorAllowZero(row.customerFee),
    specialistFeeMinor: toMinorAllowZero(row.specialistFee),
    platformFeeMinor: toMinorAllowZero(row.platformFee),
    customerPayableMinor: toMinor(row.customerPayable),
    specialistNetMinor: toMinorAllowZero(row.specialistNet),
    appliedRule: (row.paymentTerms as { appliedRule?: string } | null)?.appliedRule ?? "snapshot",
    rateLabel: (row.paymentTerms as { rateLabel?: string } | null)?.rateLabel ?? "",
  };
}

export { fromMinor };
