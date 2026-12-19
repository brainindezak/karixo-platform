import { and, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { feePolicies, specialistFirstCommissionRedemptions, specialistProfiles, contractFirstCommissionSnapshots } from "@/db/schema";
import { withCallerUser } from "../../../_lib/slice";
import { withRlsUserTransaction } from "@/db/rls-identity";
import { resolveCommissionPolicy } from "@/core/finance/commission-policy";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest) {
  return withCallerUser(req, async (auth) => {
    if (auth.callerUser.user.role !== "specialist") {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403, headers: privateHeaders });
    }
    const now = new Date();
    const data = await withRlsUserTransaction(db, { kind: "user", subject: auth.callerUser.user.id }, async (tx) => {
      const [profile] = await tx.select({ id: specialistProfiles.id }).from(specialistProfiles)
        .where(eq(specialistProfiles.userId, auth.callerUser.user.id)).limit(1);
      if (!profile) return null;
      const [campaign] = (await tx.execute(sql`SELECT * FROM public.karixo_first_contract_campaign_status()`))
        .rows as Array<{ policy_version: number; enabled: boolean; effective_from: Date; effective_until: Date | null }>;
      const [redemption] = await tx.select().from(specialistFirstCommissionRedemptions)
        .where(eq(specialistFirstCommissionRedemptions.specialistId, profile.id)).limit(1);
      const [eligibleSnapshots] = await tx.select({ count: sql<number>`count(*)::int` })
        .from(contractFirstCommissionSnapshots).where(and(
          eq(contractFirstCommissionSnapshots.specialistId, profile.id),
          eq(contractFirstCommissionSnapshots.eligible, true),
        ));
      const activePolicies = await tx.select().from(feePolicies).where(and(
        eq(feePolicies.isActive, true),
        lte(feePolicies.effectiveFrom, now),
        or(isNull(feePolicies.effectiveUntil), gt(feePolicies.effectiveUntil, now)),
      ));
      const resolved = resolveCommissionPolicy(activePolicies.map((p) => ({
        id: p.id, version: p.version, priority: p.priority,
        specialistId: p.specialistId, serviceId: p.serviceId, categoryId: p.categoryId,
        isActive: p.isActive, effectiveFrom: p.effectiveFrom, effectiveUntil: p.effectiveUntil,
        rateType: p.specialistFeeType, rateValue: Number(p.specialistFeeValue), currency: p.currency,
      })), { specialistId: profile.id, asOf: now });
      return {
        specialistId: profile.id,
        benefit: {
          state: redemption ? "consumed" : Number(eligibleSnapshots?.count ?? 0) > 0 ? "eligible_snapshot" : campaign?.enabled ? "available" : "inactive",
          remaining: redemption ? 0 : (Number(eligibleSnapshots?.count ?? 0) > 0 || campaign?.enabled) ? 1 : 0,
          campaignActive: campaign?.enabled === true,
          campaignVersion: campaign?.policy_version ?? null,
          eligibleContractCountAtSnapshot: Number(eligibleSnapshots?.count ?? 0),
          redeemedContractId: redemption?.contractId ?? null,
          redeemedAmountVersionId: redemption?.amountVersionId ?? null,
          redeemedFinalAmountMinor: redemption?.finalAmountMinor.toString() ?? null,
          redeemedCurrency: redemption?.currency ?? null,
          redeemedAt: redemption?.redeemedAt.toISOString() ?? null,
          redemptionPolicyVersion: redemption?.policyVersion ?? null,
        },
        futureCommissionPolicy: resolved.policy ? {
          rateType: resolved.policy.rateType,
          rateValue: resolved.policy.rateValue,
          currency: resolved.policy.currency,
          scope: resolved.scope,
          note: "نرخ قطعی هر قرارداد هنگام ایجاد در snapshot همان قرارداد ثبت می‌شود؛ خدمت یا دسته‌بندی ممکن است نرخ متفاوتی داشته باشد.",
        } : null,
      };
    });
    if (!data) return NextResponse.json({ error: "SPECIALIST_PROFILE_NOT_FOUND" }, { status: 404, headers: privateHeaders });
    return NextResponse.json({ success: true, data }, { headers: privateHeaders });
  });
}
