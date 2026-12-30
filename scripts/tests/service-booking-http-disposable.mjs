#!/usr/bin/env node
// End-to-end service configuration and contract amount workflow tests against
// a real Next HTTP server and the least-privilege karixo_runtime PostgreSQL
// role. Callers/sessions use the production signed-session path; only fixture
// setup and inspection use the isolated test admin connection.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { generate } from 'otplib';

const adminUrl = process.env.KARIXO_RLS_TEST_ADMIN_DATABASE_URL;
const runtimeUrl = process.env.KARIXO_RLS_TEST_RUNTIME_DATABASE_URL;
const secret = process.env.KARIXO_RLS_TEST_SECRET;
process.env.OTP_HMAC_SECRET ??= randomBytes(32).toString('hex');
assert.ok(adminUrl && runtimeUrl && /^[a-f0-9]{64}$/i.test(secret ?? ''), 'isolated RLS fixture inputs required');

const admin = new pg.Client({ connectionString: adminUrl });
await admin.connect();
const suffix = crypto.randomUUID();
const userA = `http-service-owner-${suffix}`;
  const userB = `http-service-other-${suffix}`;
  const userC = `http-marketplace-specialist-${suffix}`;
  const userD = `http-nonqualifying-specialist-${suffix}`;
  const userE = `http-onboarding-specialist-${suffix}`;
  const userF = `http-commission-specialist-${suffix}`;
  const userAdmin = `http-benefit-admin-${suffix}`;
  const customerUser = `http-booking-client-${suffix}`;
const clientProfile = `http-booking-client-profile-${suffix}`;
const profileE = `http-onboarding-profile-${suffix}`;
const profileF = `http-commission-profile-${suffix}`;
  const directBookingId = `bk_direct_${suffix.replaceAll('-', '')}`;
  const secondDirectBookingId = `bk_direct_second_${suffix.replaceAll('-', '')}`;
  const raceBookingA = `bk_race_a_${suffix.replaceAll('-', '')}`;
  const raceBookingB = `bk_race_b_${suffix.replaceAll('-', '')}`;
  const cancelledBooking = `bk_cancel_${suffix.replaceAll('-', '')}`;
  const pendingApprovalBooking = `bk_pending_approval_${suffix.replaceAll('-', '')}`;
  const rejectedBooking = `bk_rejected_${suffix.replaceAll('-', '')}`;
  const lockRaceBooking = `bk_lock_race_${suffix.replaceAll('-', '')}`;
  const amountApiBookingId = `bk_amount_api_${suffix.replaceAll('-', '')}`;
  const commissionBookingId = `bk_http_commission_${suffix.replaceAll('-', '')}`;
  const workflowCommissionRequestId = `req_http_commission_${suffix.replaceAll('-', '')}`;
  const workflowCommissionOfferId = `offer_http_commission_${suffix.replaceAll('-', '')}`;
  const workflowPaymentRequestId = `req_workflow_payment_${suffix.replaceAll('-', '')}`;
  const workflowPendingPaymentId = `pay_workflow_pending_${suffix.replaceAll('-', '')}`;
  const workflowSelectionRequestId = `req_workflow_select_${suffix.replaceAll('-', '')}`;
  const workflowSettlementRequestId = `req_workflow_settle_${suffix.replaceAll('-', '')}`;
  const workflowCancelRequestId = `req_workflow_cancel_${suffix.replaceAll('-', '')}`;
  const workflowPaymentRaceRequestId = `req_workflow_payment_race_${suffix.replaceAll('-', '')}`;
  const workflowPaymentRaceOfferId = `offer_workflow_payment_race_${suffix.replaceAll('-', '')}`;
  const workflowPaymentRaceId = `pay_workflow_payment_race_${suffix.replaceAll('-', '')}`;
  const workflowCancelFirstRequestId = `req_workflow_cancel_first_${suffix.replaceAll('-', '')}`;
  const workflowCancelFirstOfferId = `offer_workflow_cancel_first_${suffix.replaceAll('-', '')}`;
  const workflowCompleteRequestId = `req_workflow_complete_${suffix.replaceAll('-', '')}`;
  const workflowCompletePaymentId = `pay_workflow_complete_${suffix.replaceAll('-', '')}`;
  const workflowCompleteTransactionId = crypto.randomUUID();
const profileA = `http-service-profile-${suffix}`;
const profileB = `http-service-profile-${suffix}-b`;
const profileC = `http-marketplace-profile-${suffix}`;
const profileD = `http-nonqualifying-profile-${suffix}`;
const unmappedSkillId = crypto.randomUUID();
const unmappedInactiveSkillId = crypto.randomUUID();
const unmappedRepairSkillId = crypto.randomUUID();
const marketplaceRequestId = `req_market_${suffix.replaceAll('-', '')}`;
const marketplaceOfferId = `offer_market_${suffix.replaceAll('-', '')}`;
const category = `http-service-category-${suffix}`;
const subcategory = `http-service-subcategory-${suffix}`;
const relatedSubcategory = `http-service-related-subcategory-${suffix}`;
const serviceGroup = `http-service-group-${suffix}`;
const inactiveGroup = `http-service-inactive-group-${suffix}`;
const deepCategory = `http-service-too-deep-category-${suffix}`;
const repairCategory = `http-service-repair-category-${suffix}`;
const repairSubcategory = `http-service-repair-subcategory-${suffix}`;
const service = `svc_http_${suffix.replaceAll('-', '')}`;
const serviceName = `HTTP service fixture ${suffix}`;
const slug = `http-service-${suffix}`;
const backupService = `svc_http_keep_${suffix.replaceAll('-', '')}`;
const backupSlug = `http-service-keep-${suffix}`;
const groupedService = `svc_http_group_${suffix.replaceAll('-', '')}`;
const groupedSlug = `http-service-grouped-${suffix}`;
const inactiveService = `svc_http_inactive_${suffix.replaceAll('-', '')}`;
const inactiveSlug = `http-service-inactive-${suffix}`;
const deepService = `svc_http_deep_${suffix.replaceAll('-', '')}`;
const deepSlug = `http-service-deep-${suffix}`;
const repairService = `svc_http_repair_${suffix.replaceAll('-', '')}`;
const repairSlug = `http-service-repair-${suffix}`;
const repairServiceName = `HTTP service repair fixture ${suffix}`;
const phones = [`09${String(Date.now()).slice(-9)}`, `08${String(Date.now() + 1).slice(-9)}`, `07${String(Date.now() + 2).slice(-9)}`, `06${String(Date.now() + 3).slice(-9)}`, `09${String(Date.now() + 4).slice(-9)}`, `09${String(Date.now() + 5).slice(-9)}`, `09${String(Date.now() + 6).slice(-9)}`, `09${String(Date.now() + 7).slice(-9)}`];
let server;
let sessionA;
let sessionAReauth;
let sessionB;
let sessionCustomer;
let amountApiContractId;
let commissionContractId;
let sessionE;
let sessionF;
let sessionEReauth;
let sessionAdmin;
let sessionAdminNoStepUp;
let reconciliationInvoiceId;
let appPool;
let storageRoot;
let privateCardFixtureId;
let port;

try {
  await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at)
    VALUES ($1,$3,'specialist',true,true,now()),($2,$4,'specialist',true,true,now())`,
    [userA, userB, phones[0], phones[1]]);
  await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at)
    VALUES ($1,$2,'client',true,true,now())`, [customerUser, phones[2]]);
  await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at)
    VALUES ($1,$2,'specialist',true,true,now())`, [userC, phones[3]]);
  await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at)
    VALUES ($1,$2,'super_admin',true,true,now())`, [userAdmin, phones[4]]);
  await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at)
    VALUES ($1,$2,'specialist',true,true,now())`, [userD, phones[5]]);
  await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at)
    VALUES ($1,$2,'specialist',true,true,now())`, [userE, phones[6]]);
  await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at)
    VALUES ($1,$2,'specialist',true,true,now())`, [userF, phones[7]]);
  await admin.query(`INSERT INTO public.client_profiles(id,user_id) VALUES ($1,$2)`, [clientProfile, customerUser]);
  await admin.query(`INSERT INTO public.specialist_profiles(id,user_id,verification_status,is_available)
    VALUES ($1,$2,'approved',true),($3,$4,'approved',true),($5,$6,'approved',true),($7,$8,'approved',true),
      ($9,$10,'pending',false),($11,$12,'approved',true)`,
    [profileA, userA, profileB, userB, profileC, userC, profileD, userD, profileE, userE, profileF, userF]);
  // Match the production provisioning RPC, which always creates the private
  // companion row with a specialist profile. Migration 0080 backfills only
  // profiles present when it runs, while these HTTP fixtures are inserted later.
  await admin.query(`INSERT INTO public.specialist_private_profiles(specialist_id)
    VALUES ($1),($2),($3),($4),($5),($6) ON CONFLICT (specialist_id) DO NOTHING`,
  [profileA, profileB, profileC, profileD, profileE, profileF]);
  await admin.query(`INSERT INTO public.categories(id,name,slug,is_active,parent_id)
    VALUES ($1,'HTTP service fixture',$2,true,NULL),
      ($3,'HTTP service subcategory',$4,true,$1),
      ($5,'HTTP related service subcategory',$6,true,$1),
      ($7,'HTTP service group',$8,true,$3),
      ($9,'HTTP inactive service group',$10,false,$3),
      ($11,'HTTP invalid fourth-level category',$12,true,$7)`,
    [category, category, subcategory, subcategory, relatedSubcategory, relatedSubcategory,
      serviceGroup, serviceGroup, inactiveGroup, inactiveGroup, deepCategory, deepCategory]);
  await admin.query(`INSERT INTO public.categories(id,name,slug,is_active,parent_id)
    VALUES ($1,'HTTP repair root',$2,true,NULL),($3,'HTTP repair subcategory',$4,true,$1)`,
    [repairCategory, repairCategory, repairSubcategory, repairSubcategory]);
  await admin.query(`INSERT INTO public.services(id,category_id,name,slug,min_price,is_active)
    VALUES ($1,$2,$12,$3,100,true),
      ($4,$2,'HTTP service continuity fixture',$5,100,true),
      ($6,$7,'HTTP grouped service fixture',$8,100,true),
      ($9,$10,'HTTP service in inactive group',$11,100,true)`,
    [service, subcategory, slug, backupService, backupSlug, groupedService, serviceGroup, groupedSlug,
      inactiveService, inactiveGroup, inactiveSlug, serviceName]);
  await admin.query(`INSERT INTO public.services(id,category_id,name,slug,min_price,is_active)
    VALUES ($1,$2,$3,$4,100,true)`, [repairService, repairSubcategory, repairServiceName, repairSlug]);
  await admin.query(`INSERT INTO public.services(id,category_id,name,slug,min_price,is_active)
    VALUES ($1,$2,'HTTP service under an invalid fourth-level category',$3,100,true)`,
    [deepService, deepCategory, deepSlug]);
  await admin.query(`INSERT INTO public.service_risk_overrides(service_id,risk_level,requires_license,reason_fa)
    VALUES ($1,'HIGH',false,'Private catalog evidence redaction fixture')`, [groupedService]);
  const bookingDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await admin.query(`INSERT INTO public.bookings(id,specialist_id,client_id,user_id,service_id,booking_date,
      start_time,end_time,status,booking_type,price)
    VALUES ($1,$2,$3,$4,$5,$6,'10:00','11:00','confirmed','direct','100000')`,
    [directBookingId, profileA, clientProfile, customerUser, service, bookingDate]);
  await admin.query(`INSERT INTO public.requests(id,client_id,user_id,category_id,service_id,title,description,status,selected_specialist_id)
    VALUES ($1,$2,$3,$4,$5,'Marketplace incentive test','Verified service fixture','specialist_selected',$6)`,
    [marketplaceRequestId, clientProfile, customerUser, category, service, profileC]);
  await admin.query(`INSERT INTO public.offers(id,request_id,specialist_id,user_id,price,status,description)
    VALUES ($1,$2,$3,$4,'100000','accepted','Accepted offer fixture')`,
    [marketplaceOfferId, marketplaceRequestId, profileC, userC]);
  await admin.query(`UPDATE public.requests SET selected_offer_id=$2 WHERE id=$1`, [marketplaceRequestId, marketplaceOfferId]);
  // A legacy claim without delivery setup stays visible but cannot qualify.
  // The backup service is retained as inactive history: every specialist may
  // have exactly one active primary service, even in disposable fixtures.
  await admin.query(`INSERT INTO public.specialist_services(specialist_id,service_id,is_active)
    VALUES ($1,$2,true),($1,$3,false),($4,$3,true),($5,$6,true),($7,$6,true)`,
    [profileA, service, backupService, profileB, profileC, service, profileD]);
  await admin.query(`INSERT INTO public.specialist_service_qualifications(specialist_id,service_id,status,path)
    VALUES ($1,$2,'approved','auto'),($3,$2,'review_required','legacy')`, [profileC, service, profileD]);
  await admin.query(`INSERT INTO public.service_booking_configs(specialist_id,service_id,is_active)
    VALUES ($1,$2,true),($1,$3,true)`, [profileD, backupService, inactiveService]);
  // A completed specialist is needed by the HTTP financial workflow fixtures.
  // A/B receive trusted identity-worker outcomes here and complete their
  // service/photo steps later through the real onboarding routes.
  await admin.query(`INSERT INTO public.specialist_services(specialist_id,service_id,is_active)
    VALUES ($1,$2,true)`, [profileF, service]);
  await admin.query(`INSERT INTO public.service_booking_configs(specialist_id,service_id,is_active,delivery_modes)
    VALUES ($1,$2,true,'["online"]'::jsonb)`, [profileF, service]);
  await admin.query(`INSERT INTO public.specialist_onboarding_identity
      (specialist_id,status,shahkar_status,person_info_status,provider_source,provider_case_id,verified_at,expires_at)
    VALUES
      ($1,'verified','verified','verified','apiir-live',gen_random_uuid(),statement_timestamp(),statement_timestamp()+interval '30 days'),
      ($2,'verified','verified','verified','apiir-live',gen_random_uuid(),statement_timestamp(),statement_timestamp()+interval '30 days'),
      ($3,'verified','verified','verified','apiir-live',gen_random_uuid(),statement_timestamp(),statement_timestamp()+interval '30 days')`,
    [profileA, profileB, profileF]);
  await admin.query(`INSERT INTO public.specialist_skills_unmapped(id,specialist_id,raw_skill)
    VALUES ($1,$2,$4),($3,$2,$5),($6,$2,$7)`,
    [unmappedSkillId, profileD, unmappedInactiveSkillId, `legacy secondary skill ${suffix}`,
      `legacy inactive service ${suffix}`, unmappedRepairSkillId, `legacy service requiring replacement ${suffix}`]);

  process.env.DATABASE_URL = runtimeUrl;
  process.env.DATABASE_SSL = 'disable';
  process.env.DATABASE_RLS_CONTEXT_ENABLED = 'true';
  process.env.DATABASE_RLS_CONTEXT_SECRET = secret;
  process.env.NODE_ENV = 'test';
  const [{ createSession, hashToken }, { pool, db }, { withRlsUserTransaction, runWithRlsUserIdentity },
    { resolveSpecialistOnboardingComplete, resolveSpecialistOnboardingPath }, { createContractFromAcceptance, createContractForDirectBooking },
    { issueCommissionInvoice }, { enrollTotp, verifyTotpCode }, { commissionInvoices, contractAmountVersions, contractFirstCommissionSnapshots, firstContractCommissionPolicies, specialistFirstCommissionRedemptions }, { eq, sql }] = await Promise.all([
    import('../../src/app/api/_lib/session-manager.ts'),
    import('../../src/db/index.ts'),
    import('../../src/db/rls-identity.ts'),
    import('../../src/app/api/_lib/auth-redirect.ts'),
    import('../../src/services/finance/contract-service.ts'),
    import('../../src/services/finance/commission-invoice-service.ts'),
    import('../../src/services/otp/totp.ts'),
    import('../../src/db/schema.ts'),
    import('drizzle-orm'),
  ]);
  appPool = pool;
  sessionA = await createSession({ userId: userA, ip: '127.0.0.1', userAgent: 'service-config-http-test' });
  sessionAReauth = await createSession({ userId: userA, ip: '127.0.0.1', userAgent: 'service-config-reauth-test' });
  sessionB = await createSession({ userId: userB, ip: '127.0.0.1', userAgent: 'service-config-http-test' });
  sessionCustomer = await createSession({ userId: customerUser, ip: '127.0.0.1', userAgent: 'contract-amount-http-test' });
  sessionE = await createSession({ userId: userE, ip: '127.0.0.1', userAgent: 'first-service-onboarding-http-test' });
  sessionEReauth = await createSession({ userId: userE, ip: '127.0.0.1', userAgent: 'specialty-selection-reauth-http-test' });
  assert.equal(await resolveSpecialistOnboardingComplete(userE), false,
    'RLS-bound onboarding facts do not treat an unclaimed specialist as complete');
  assert.equal(await resolveSpecialistOnboardingPath(userE), '/specialist/services',
    'the first persisted onboarding route is service selection');
  sessionF = await createSession({ userId: userF, ip: '127.0.0.1', userAgent: 'commission-benefit-http-test' });
  sessionAdmin = await createSession({ userId: userAdmin, ip: '127.0.0.1', userAgent: 'finance-reconciliation-http-test' });
  sessionAdminNoStepUp = await createSession({ userId: userAdmin, ip: '127.0.0.1', userAgent: 'commission-policy-unstepped-test' });
  const { secret: adminTotpSecret } = await runWithRlsUserIdentity({ kind: 'user', subject: userAdmin }, () =>
    enrollTotp(userAdmin, 'first-contract-benefit-http-test'));
  const activationCode = await generate({ secret: adminTotpSecret });
  assert.equal(await runWithRlsUserIdentity({ kind: 'user', subject: userAdmin }, () =>
    verifyTotpCode(userAdmin, activationCode)), true, 'the isolated Super Admin enrolls a working TOTP second factor');

  const bookingIdentity = { kind: 'user', subject: customerUser };
  const createDirectContract = () => withRlsUserTransaction(db, bookingIdentity, (tx) => createContractForDirectBooking(tx, {
    bookingId: directBookingId,
    customerUserId: customerUser,
    specialistId: profileA,
    price: '100000',
    categoryId: category,
    serviceId: service,
    depositAmount: '0',
    remainingAmount: '100000',
  }));
  const [firstDirectContract, retriedDirectContract] = await Promise.all([
    createDirectContract(), createDirectContract(),
  ]);
  assert.equal(firstDirectContract.contractId, retriedDirectContract.contractId,
    'concurrent direct-booking contract creation converges on one contract id');
  const directContractRows = await admin.query(`SELECT c.id,c.currency,c.booking_id,v.amount_kind,v.status,v.amount_minor
    FROM public.service_contracts c JOIN public.contract_amount_versions v ON v.contract_id=c.id
    WHERE c.booking_id=$1`, [directBookingId]);
  assert.equal(directContractRows.rowCount, 1, 'a direct booking receives exactly one pending estimate version');
  assert.equal(directContractRows.rows[0].amount_kind, 'estimate', 'configured booking price is not treated as billable final value');
  assert.equal(directContractRows.rows[0].status, 'pending');
  assert.equal(directContractRows.rows[0].currency, 'TOMAN');

  const contractId = firstDirectContract.contractId;
  const { rows: [estimateVersion] } = await admin.query(`SELECT id FROM public.contract_amount_versions WHERE contract_id=$1`, [contractId]);
  assert.ok(estimateVersion?.id, 'the direct booking starts with an amount version, not a bare contract');
  await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ customerApprovedAt: new Date() })
    .where(eq(contractAmountVersions.id, estimateVersion.id)));
  await withRlsUserTransaction(db, { kind: 'user', subject: userA }, (tx) => tx.update(contractAmountVersions)
    .set({ specialistApprovedAt: new Date(), status: 'approved' })
    .where(eq(contractAmountVersions.id, estimateVersion.id)));

  let prematureFinalDenied = false;
  let prematureFinalError = "";
  try {
    await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.insert(contractAmountVersions).values({
      contractId, revision: 2, pricingModel: 'fixed', amountKind: 'final', amountMinor: 100000n,
      currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome: 'completed',
      pricingDetails: {}, proposedByUserId: customerUser, status: 'pending',
    }));
  } catch (error) {
    const cause = error?.cause;
    prematureFinalError = [String(error), cause?.message, cause?.detail, cause?.code].filter(Boolean).join(' | ');
    prematureFinalDenied = prematureFinalError.includes('service completion is required');
  }
  assert.equal(prematureFinalDenied, true, `the database rejects a final amount before actual booking completion (${prematureFinalError || 'insert unexpectedly succeeded'})`);

  await admin.query(`UPDATE public.bookings SET status='completed',completed_at=now(),updated_at=now() WHERE id=$1`, [directBookingId]);
  const [finalVersion] = await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.insert(contractAmountVersions).values({
    contractId, revision: 2, pricingModel: 'fixed', amountKind: 'final', amountMinor: 42000n,
    currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome: 'partial',
    pricingDetails: {}, proposedByUserId: customerUser, status: 'pending',
  }).returning({ id: contractAmountVersions.id }));
  await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, finalVersion.id)));
  await withRlsUserTransaction(db, { kind: 'user', subject: userA }, (tx) => tx.update(contractAmountVersions)
    .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, finalVersion.id)));
  const specialistIdentity = { kind: 'user', subject: userA };
  const [freeA, freeB] = await Promise.all([
    withRlsUserTransaction(db, specialistIdentity, (tx) => issueCommissionInvoice({ kind: 'user', subject: userA }, contractId)),
    withRlsUserTransaction(db, specialistIdentity, (tx) => issueCommissionInvoice({ kind: 'user', subject: userA }, contractId)),
  ]);
  assert.deepEqual([freeA.kind, freeB.kind], ['exempt', 'exempt'], 'first completed eligible contract never creates a commission invoice, including retries');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.commission_invoices WHERE contract_id=$1`, [contractId])).rows[0].count, 0,
    'no commission invoice or debt row is created for the exempt contract');
  const redemption = await admin.query(`SELECT specialist_id,contract_id,amount_version_id,policy_version,final_amount_minor
    FROM public.specialist_first_commission_redemptions WHERE specialist_id=$1`, [profileA]);
  assert.equal(redemption.rowCount, 1, 'one immutable first-contract redemption is allocated for this specialist');
  assert.equal(redemption.rows[0].contract_id, contractId);
  assert.equal(redemption.rows[0].amount_version_id, finalVersion.id);
  assert.equal(redemption.rows[0].final_amount_minor, '42000', 'partial completion claims only the bilaterally approved final amount');
  let redeemedAmountLocked = false;
  try {
    await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.insert(contractAmountVersions).values({
      contractId, revision: 3, pricingModel: 'fixed', amountKind: 'estimate', amountMinor: 42000n,
      currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome: 'planned',
      pricingDetails: {}, proposedByUserId: customerUser, status: 'pending',
    }));
  } catch (error) {
    redeemedAmountLocked = [String(error), error?.cause?.message].some((text) => text?.includes('first-free commission redemption locks contract amounts'));
  }
  assert.equal(redeemedAmountLocked, true, 'a consumed benefit makes its approved amount history immutable');
  const snapshot = await admin.query(`SELECT eligible,snapshot_reason FROM public.contract_first_commission_snapshots WHERE contract_id=$1`, [contractId]);
  assert.deepEqual(snapshot.rows[0], { eligible: true, snapshot_reason: 'eligible_at_creation' },
    'eligibility is recorded by the database when the contract is created');
  const ownerSnapshot = await withRlsUserTransaction(db, specialistIdentity, (tx) => tx.select({ eligible: contractFirstCommissionSnapshots.eligible })
    .from(contractFirstCommissionSnapshots).where(eq(contractFirstCommissionSnapshots.contractId, contractId)));
  const unrelatedSnapshot = await withRlsUserTransaction(db, { kind: 'user', subject: userB }, (tx) => tx.select({ eligible: contractFirstCommissionSnapshots.eligible })
    .from(contractFirstCommissionSnapshots).where(eq(contractFirstCommissionSnapshots.contractId, contractId)));
  assert.deepEqual(ownerSnapshot.map((row) => row.eligible), [true], 'contract participant can read the eligibility snapshot');
  assert.equal(unrelatedSnapshot.length, 0, 'RLS hides eligibility snapshots from unrelated specialists');
  await assert.rejects(admin.query(`UPDATE public.contract_first_commission_snapshots SET eligible=false WHERE contract_id=$1`, [contractId]),
    /immutable/ , 'database trigger prevents rewriting the contract-time eligibility record');
  const adminIdentity = { kind: 'user', subject: userAdmin };
  const scheduledEffectiveFrom = new Date(Date.now() + 60 * 60 * 1000);
  const [scheduledPolicy] = await withRlsUserTransaction(db, adminIdentity, (tx) => tx.insert(firstContractCommissionPolicies).values({
    version: 2, name: 'Scheduled pause after historical contracts', enabled: false, effectiveFrom: scheduledEffectiveFrom,
    effectiveUntil: null, changeReason: 'Future scheduled policy change for disposable regression test', createdBy: userAdmin,
  }).returning({ version: firstContractCommissionPolicies.version }));
  assert.equal(scheduledPolicy.version, 2, 'Super Admin can append a future version through the RLS-protected configuration table');
  const unchangedSnapshot = await admin.query(`SELECT policy_version,eligible FROM public.contract_first_commission_snapshots WHERE contract_id=$1`, [contractId]);
  assert.deepEqual(unchangedSnapshot.rows[0], { policy_version: 1, eligible: true },
    'future policy changes do not rewrite or retroactively disable an existing contract snapshot');
  await assert.rejects(admin.query(`UPDATE public.first_contract_commission_policies SET enabled=false WHERE version=1`),
    /append-only/ , 'database trigger prevents policy-history rewrites');

  const secondBookingDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await admin.query(`INSERT INTO public.bookings(id,specialist_id,client_id,user_id,service_id,booking_date,
      start_time,end_time,status,booking_type,price)
    VALUES ($1,$2,$3,$4,$5,$6,'12:00','13:00','confirmed','direct','100000')`,
    [secondDirectBookingId, profileA, clientProfile, customerUser, service, secondBookingDate]);
  const secondContract = await withRlsUserTransaction(db, bookingIdentity, (tx) => createContractForDirectBooking(tx, {
    bookingId: secondDirectBookingId, customerUserId: customerUser, specialistId: profileA,
    price: '100000', categoryId: category, serviceId: service,
  }));
  const secondSnapshot = await admin.query(`SELECT eligible,snapshot_reason FROM public.contract_first_commission_snapshots WHERE contract_id=$1`, [secondContract.contractId]);
  assert.deepEqual(secondSnapshot.rows[0], { eligible: false, snapshot_reason: 'already_redeemed' },
    'later contracts snapshot that the specialist quota was already consumed');
  await admin.query(`UPDATE public.bookings SET status='completed',completed_at=now(),updated_at=now() WHERE id=$1`, [secondDirectBookingId]);
  const { rows: [secondEstimate] } = await admin.query(`SELECT id FROM public.contract_amount_versions WHERE contract_id=$1 AND revision=1`, [secondContract.contractId]);
  await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, secondEstimate.id)));
  await withRlsUserTransaction(db, specialistIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, secondEstimate.id)));
  const [invoiceFinalVersion] = await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.insert(contractAmountVersions).values({
    contractId: secondContract.contractId, revision: 2, pricingModel: 'fixed', amountKind: 'final', amountMinor: 100000n,
    currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome: 'completed',
    pricingDetails: {}, proposedByUserId: customerUser, status: 'pending',
  }).returning({ id: contractAmountVersions.id }));
  await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, invoiceFinalVersion.id)));
  await withRlsUserTransaction(db, specialistIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, invoiceFinalVersion.id)));
  const invoiceContractId = secondContract.contractId;
  const [invoiceA, invoiceB] = await Promise.all([
    withRlsUserTransaction(db, specialistIdentity, (tx) => issueCommissionInvoice({ kind: 'user', subject: userA }, invoiceContractId)),
    withRlsUserTransaction(db, specialistIdentity, (tx) => issueCommissionInvoice({ kind: 'user', subject: userA }, invoiceContractId)),
  ]);
  assert.equal(invoiceA.invoice.id, invoiceB.invoice.id, 'later contract invoice issuance is serialized and idempotent');
  const invoiceRows = await admin.query(`SELECT id,amount_version_id,amount_minor,commission_base_minor,service_amount_minor,
      fee_type,fee_value,currency,status FROM public.commission_invoices WHERE contract_id=$1`, [invoiceContractId]);
  assert.equal(invoiceRows.rowCount, 1, 'one direct booking has one commission invoice at most');
  assert.equal(invoiceRows.rows[0].amount_version_id, invoiceFinalVersion.id);
  assert.equal(invoiceRows.rows[0].service_amount_minor, '100000');
  assert.equal(invoiceRows.rows[0].commission_base_minor, '100000');
  assert.equal(invoiceRows.rows[0].fee_type, 'percentage');
  assert.equal(invoiceRows.rows[0].fee_value, '5.00', 'invoice uses frozen 5 percent policy');
  assert.equal(invoiceRows.rows[0].amount_minor, '5000');
  assert.equal(invoiceRows.rows[0].currency, 'TOMAN');
  assert.equal(invoiceRows.rows[0].status, 'issued');
  const invoiceStatusPrivileges = await admin.query(`SELECT
    has_column_privilege('karixo_runtime','public.commission_invoices','status','UPDATE') AS runtime_can_update_status,
    has_column_privilege('karixo_backend_api','public.commission_invoices','status','UPDATE') AS backend_can_update_status`);
  assert.deepEqual(invoiceStatusPrivileges.rows[0], {
    runtime_can_update_status: false,
    backend_can_update_status: false,
  }, 'neither application database role receives direct invoice status-update privilege');
  let specialistForgedPaymentStatusDenied = false;
  try {
    const changed = await withRlsUserTransaction(db, specialistIdentity, (tx) => tx.update(commissionInvoices)
      .set({ status: 'paid' }).where(eq(commissionInvoices.id, invoiceA.invoice.id))
      .returning({ id: commissionInvoices.id }));
    specialistForgedPaymentStatusDenied = changed.length === 0;
  } catch (error) {
    const code = error?.cause?.code ?? error?.code;
    specialistForgedPaymentStatusDenied = code === '42501';
  }
  assert.equal(specialistForgedPaymentStatusDenied, true,
    'runtime specialists cannot mark an invoice paid without a verified invoice-payment boundary');
  assert.equal((await admin.query(`SELECT status FROM public.commission_invoices WHERE id=$1`, [invoiceA.invoice.id])).rows[0].status,
    'issued', 'a rejected payment-status write leaves the invoice open and honest');
  const customerInvoiceRows = await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.select({ id: commissionInvoices.id })
    .from(commissionInvoices).where(eq(commissionInvoices.contractId, invoiceContractId)));
  const unrelatedSpecialistInvoiceRows = await withRlsUserTransaction(db, { kind: 'user', subject: userB }, (tx) => tx.select({ id: commissionInvoices.id })
    .from(commissionInvoices).where(eq(commissionInvoices.contractId, invoiceContractId)));
  assert.equal(customerInvoiceRows.length, 0, 'invoice rows are not exposed to the customer');
  assert.equal(unrelatedSpecialistInvoiceRows.length, 0, 'specialists cannot read another specialist invoice');
  let postInvoiceAmendmentDenied = false;
  let postInvoiceAmendmentError = "";
  try {
    await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.insert(contractAmountVersions).values({
      contractId: invoiceContractId, revision: 3, pricingModel: 'fixed', amountKind: 'estimate', amountMinor: 100000n,
      currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome: 'planned',
      pricingDetails: {}, proposedByUserId: customerUser, status: 'pending',
    }));
  } catch (error) {
    const cause = error?.cause;
    postInvoiceAmendmentError = [String(error), cause?.message, cause?.detail, cause?.code].filter(Boolean).join(' | ');
    postInvoiceAmendmentDenied = postInvoiceAmendmentError.includes('locked by an issued commission invoice');
  }
  assert.equal(postInvoiceAmendmentDenied, true, `the DB prevents an untracked unilateral amount amendment after invoice issue (${postInvoiceAmendmentError || 'insert unexpectedly succeeded'})`);

  // The invoice issuer and amount-version APIs must take one shared lock. Hold
  // that lock while a new estimate is submitted, then ensure invoice issuance
  // observes the new pending proposal rather than billing the prior final row.
  const lockRaceDate = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await admin.query(`INSERT INTO public.bookings(id,specialist_id,client_id,user_id,service_id,booking_date,
      start_time,end_time,status,booking_type,price)
    VALUES ($1,$2,$3,$4,$5,$6,'18:00','19:00','confirmed','direct','100000')`,
    [lockRaceBooking, profileA, clientProfile, customerUser, service, lockRaceDate]);
  const lockRaceContract = await withRlsUserTransaction(db, bookingIdentity, (tx) => createContractForDirectBooking(tx, {
    bookingId: lockRaceBooking, customerUserId: customerUser, specialistId: profileA,
    price: '100000', categoryId: category, serviceId: service,
  }));
  await admin.query(`UPDATE public.bookings SET status='completed',completed_at=now(),updated_at=now() WHERE id=$1`, [lockRaceBooking]);
  const { rows: [lockRaceEstimate] } = await admin.query(`SELECT id FROM public.contract_amount_versions WHERE contract_id=$1 AND revision=1`, [lockRaceContract.contractId]);
  await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, lockRaceEstimate.id)));
  await withRlsUserTransaction(db, specialistIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, lockRaceEstimate.id)));
  const [lockRaceFinal] = await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.insert(contractAmountVersions).values({
    contractId: lockRaceContract.contractId, revision: 2, pricingModel: 'fixed', amountKind: 'final', amountMinor: 100000n,
    currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome: 'completed',
    pricingDetails: {}, proposedByUserId: customerUser, status: 'pending',
  }).returning({ id: contractAmountVersions.id }));
  await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, lockRaceFinal.id)));
  await withRlsUserTransaction(db, specialistIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, lockRaceFinal.id)));

  let signalLockAcquired;
  let releaseProposalTransaction;
  const lockAcquired = new Promise((resolve) => { signalLockAcquired = resolve; });
  const proposalMayCommit = new Promise((resolve) => { releaseProposalTransaction = resolve; });
  const proposalTransaction = withRlsUserTransaction(db, bookingIdentity, async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`contract-amount:${lockRaceContract.contractId}`}, 0))`);
    signalLockAcquired();
    await proposalMayCommit;
    return tx.insert(contractAmountVersions).values({
      contractId: lockRaceContract.contractId, revision: 3, pricingModel: 'fixed', amountKind: 'estimate', amountMinor: 100000n,
      currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome: 'planned',
      pricingDetails: { source: 'concurrent-proposal-fixture' }, proposedByUserId: customerUser, status: 'pending',
    }).returning({ id: contractAmountVersions.id });
  });
  await lockAcquired;
  let invoiceFinished = false;
  const racingInvoice = withRlsUserTransaction(db, specialistIdentity,
    (tx) => issueCommissionInvoice(specialistIdentity, lockRaceContract.contractId))
    .finally(() => { invoiceFinished = true; });
  await delay(100);
  const invoiceWaitedForProposalLock = !invoiceFinished;
  releaseProposalTransaction();
  await proposalTransaction;
  const racingInvoiceResult = await racingInvoice;
  assert.equal(invoiceWaitedForProposalLock, true, 'invoice creation waits for the same contract lock as a concurrent amount proposal');
  assert.equal(racingInvoiceResult.kind, 'pending_or_disputed', 'invoice issuance observes the newer pending amount after the proposal commits');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.commission_invoices WHERE contract_id=$1`, [lockRaceContract.contractId])).rows[0].count, 0,
    'no invoice is created from a stale final amount during a concurrent proposal');

  const createRaceCandidate = async (bookingId, date, startTime, finalAmount) => {
    const endHour = String(Number(startTime.slice(0, 2)) + 1).padStart(2, '0');
    await admin.query(`INSERT INTO public.bookings(id,specialist_id,client_id,user_id,service_id,booking_date,
        start_time,end_time,status,booking_type,price)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'confirmed','direct','100000')`,
      [bookingId, profileB, clientProfile, customerUser, service, date, startTime, `${endHour}:00`]);
    const created = await withRlsUserTransaction(db, bookingIdentity, (tx) => createContractForDirectBooking(tx, {
      bookingId, customerUserId: customerUser, specialistId: profileB, price: '100000', categoryId: category, serviceId: service,
    }));
    const { rows: [estimate] } = await admin.query(`SELECT id FROM public.contract_amount_versions WHERE contract_id=$1 AND revision=1`, [created.contractId]);
    await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
      .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, estimate.id)));
    await withRlsUserTransaction(db, { kind: 'user', subject: userB }, (tx) => tx.update(contractAmountVersions)
      .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, estimate.id)));
    await admin.query(`UPDATE public.bookings SET status='completed',completed_at=now(),updated_at=now() WHERE id=$1`, [bookingId]);
    const [amount] = await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.insert(contractAmountVersions).values({
      contractId: created.contractId, revision: 2, pricingModel: 'fixed', amountKind: 'final', amountMinor: BigInt(finalAmount),
      currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome: 'completed',
      pricingDetails: {}, proposedByUserId: customerUser, status: 'pending',
    }).returning({ id: contractAmountVersions.id }));
    await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
      .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, amount.id)));
    return { contractId: created.contractId, amountVersionId: amount.id, finalAmount };
  };
  const raceDay = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const candidates = await Promise.all([
    createRaceCandidate(raceBookingA, raceDay(16), '14:00', 80000),
    createRaceCandidate(raceBookingB, raceDay(17), '15:00', 70000),
  ]);
  const raceSnapshots = await admin.query(`SELECT count(*)::int AS count,bool_and(eligible) AS all_eligible
    FROM public.contract_first_commission_snapshots WHERE contract_id=ANY($1::text[])`, [candidates.map((item) => item.contractId)]);
  assert.deepEqual(raceSnapshots.rows[0], { count: 2, all_eligible: true },
    'both contracts snapshot eligibility before either concurrent completion consumes the one quota');
  const specialistB = { kind: 'user', subject: userB };
  await Promise.all(candidates.map((item) => withRlsUserTransaction(db, specialistB, (tx) => tx.update(contractAmountVersions)
    .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, item.amountVersionId)))));
  const raceRedemption = await admin.query(`SELECT contract_id,amount_version_id,final_amount_minor
    FROM public.specialist_first_commission_redemptions WHERE specialist_id=$1`, [profileB]);
  assert.equal(raceRedemption.rowCount, 1, 'concurrent eligible completions atomically consume at most one specialist quota');
  const winner = candidates.find((item) => item.contractId === raceRedemption.rows[0].contract_id);
  assert.ok(winner, 'the one redemption belongs to one of the simultaneous qualifying contracts');
  assert.equal(raceRedemption.rows[0].amount_version_id, winner.amountVersionId);
  assert.equal(raceRedemption.rows[0].final_amount_minor, String(winner.finalAmount), 'the redemption stores the winner’s exact approved final amount');
  const raceInvoiceResults = await Promise.all(candidates.map((item) => withRlsUserTransaction(db, specialistB,
    (tx) => issueCommissionInvoice(specialistB, item.contractId))));
  assert.deepEqual(raceInvoiceResults.map((item) => item.kind).sort(), ['created', 'exempt'],
    'the competing eligible contract remains billable at its frozen policy while the winner receives no invoice');
  const winnerInvoiceCount = await admin.query(`SELECT count(*)::int AS count FROM public.commission_invoices WHERE contract_id=$1`, [winner.contractId]);
  assert.equal(winnerInvoiceCount.rows[0].count, 0, 'no invoice/debt is emitted for the race winner');

  const ownBenefitRows = await withRlsUserTransaction(db, specialistB, (tx) => tx.select({ specialistId: specialistFirstCommissionRedemptions.specialistId })
    .from(specialistFirstCommissionRedemptions).where(eq(specialistFirstCommissionRedemptions.specialistId, profileB)));
  const otherBenefitRows = await withRlsUserTransaction(db, { kind: 'user', subject: userA }, (tx) => tx.select({ specialistId: specialistFirstCommissionRedemptions.specialistId })
    .from(specialistFirstCommissionRedemptions).where(eq(specialistFirstCommissionRedemptions.specialistId, profileB)));
  assert.equal(ownBenefitRows.length, 1, 'specialists can see only their own redemption status');
  assert.equal(otherBenefitRows.length, 0, 'RLS hides another specialist redemption');
  const privateCampaignRows = await withRlsUserTransaction(db, specialistB, (tx) => tx.select({ version: firstContractCommissionPolicies.version })
    .from(firstContractCommissionPolicies));
  assert.equal(privateCampaignRows.length, 0, 'campaign administration history is not exposed to specialist users');
  let forgedPolicyDenied = false;
  try {
    await withRlsUserTransaction(db, specialistB, (tx) => tx.insert(firstContractCommissionPolicies).values({
      version: 999, name: 'forged', enabled: false, effectiveFrom: new Date(Date.now() + 60_000),
      changeReason: 'forged specialist config', createdBy: userB,
    }));
  } catch { forgedPolicyDenied = true; }
  assert.equal(forgedPolicyDenied, true, 'specialists cannot publish or modify the Super Admin campaign configuration');
  let forgedRedemptionDenied = false;
  try {
    await withRlsUserTransaction(db, specialistB, (tx) => tx.insert(specialistFirstCommissionRedemptions).values({
      specialistId: profileA, contractId, amountVersionId: finalVersion.id, policyVersion: redemption.rows[0].policy_version,
      finalAmountMinor: 1n, currency: 'TOMAN',
    }));
  } catch { forgedRedemptionDenied = true; }
  assert.equal(forgedRedemptionDenied, true, 'runtime participants cannot forge a redemption row');

  const marketplaceIdentity = { kind: 'user', subject: customerUser };
  const marketplaceContract = await withRlsUserTransaction(db, marketplaceIdentity, (tx) => createContractFromAcceptance(tx, {
    requestId: marketplaceRequestId, offerId: marketplaceOfferId, customerUserId: customerUser,
    specialistId: profileC, price: '100000', categoryId: category, serviceId: service,
  }));
  const marketplaceSnapshot = await admin.query(`SELECT eligible,snapshot_reason FROM public.contract_first_commission_snapshots WHERE contract_id=$1`,
    [marketplaceContract.contractId]);
  assert.deepEqual(marketplaceSnapshot.rows[0], { eligible: true, snapshot_reason: 'eligible_at_creation' },
    'accepted Marketplace offer uses the same database-authored campaign snapshot');
  await admin.query(`UPDATE public.requests SET status='service_completed',completed_at=now(),updated_at=now() WHERE id=$1`, [marketplaceRequestId]);
  const [marketplaceFinal] = await withRlsUserTransaction(db, marketplaceIdentity, (tx) => tx.insert(contractAmountVersions).values({
    contractId: marketplaceContract.contractId, revision: 1, pricingModel: 'fixed', amountKind: 'final', amountMinor: 55000n,
    currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome: 'completed',
    pricingDetails: {}, proposedByUserId: customerUser, status: 'pending',
  }).returning({ id: contractAmountVersions.id }));
  await withRlsUserTransaction(db, marketplaceIdentity, (tx) => tx.update(contractAmountVersions)
    .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, marketplaceFinal.id)));
  const { rows: [openDispute] } = await admin.query(`INSERT INTO public.disputes(request_id,filed_by_id,filed_by_role,reason,description,status)
    VALUES ($1,$2,'client','completion review','Open dispute prevents first-contract redemption','opened') RETURNING id`,
    [marketplaceRequestId, customerUser]);
  const marketplaceSpecialist = { kind: 'user', subject: userC };
  await withRlsUserTransaction(db, marketplaceSpecialist, (tx) => tx.update(contractAmountVersions)
    .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, marketplaceFinal.id)));
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.specialist_first_commission_redemptions WHERE specialist_id=$1`, [profileC])).rows[0].count, 0,
    'an open dispute prevents Marketplace quota consumption even after both amount approvals');
  const blockedInvoice = await withRlsUserTransaction(db, marketplaceSpecialist,
    (tx) => issueCommissionInvoice(marketplaceSpecialist, marketplaceContract.contractId));
  assert.equal(blockedInvoice.kind, 'pending_or_disputed', 'open Marketplace dispute blocks invoice issuance');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.commission_invoices WHERE contract_id=$1`, [marketplaceContract.contractId])).rows[0].count, 0,
    'no commission debt row appears during an open dispute');
  await admin.query(`UPDATE public.disputes SET status='closed',resolution='close',updated_at=now() WHERE id=$1`, [openDispute.id]);
  const resolvedInvoiceRequest = await withRlsUserTransaction(db, marketplaceSpecialist,
    (tx) => issueCommissionInvoice(marketplaceSpecialist, marketplaceContract.contractId));
  assert.equal(resolvedInvoiceRequest.kind, 'exempt', 'after dispute closure, a retry atomically claims the captured eligibility snapshot');
  assert.equal((await admin.query(`SELECT final_amount_minor FROM public.specialist_first_commission_redemptions WHERE specialist_id=$1`, [profileC])).rows[0].final_amount_minor,
    '55000', 'Marketplace redemption uses the exact final amount approved by both parties');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.commission_invoices WHERE contract_id=$1`, [marketplaceContract.contractId])).rows[0].count, 0,
    'resolved exempt Marketplace contract still creates no invoice');

  const userDIdentity = { kind: 'user', subject: userD };
  const createNonQualifyingCase = async ({ bookingId, days, startTime, serviceOutcome, finalAmount, workflowStatus }) => {
    const date = raceDay(days);
    const endTime = `${String(Number(startTime.slice(0, 2)) + 1).padStart(2, '0')}:00`;
    await admin.query(`INSERT INTO public.bookings(id,specialist_id,client_id,user_id,service_id,booking_date,
        start_time,end_time,status,booking_type,price)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'confirmed','direct','100000')`,
      [bookingId, profileD, clientProfile, customerUser, service, date, startTime, endTime]);
    const contract = await withRlsUserTransaction(db, bookingIdentity, (tx) => createContractForDirectBooking(tx, {
      bookingId, customerUserId: customerUser, specialistId: profileD, price: '100000', categoryId: category, serviceId: service,
    }));
    const { rows: [estimate] } = await admin.query(`SELECT id FROM public.contract_amount_versions WHERE contract_id=$1 AND revision=1`, [contract.contractId]);
    await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
      .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, estimate.id)));
    await withRlsUserTransaction(db, userDIdentity, (tx) => tx.update(contractAmountVersions)
      .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, estimate.id)));
    await admin.query(`UPDATE public.bookings SET status=$2,completed_at=CASE WHEN $3 THEN now() ELSE NULL END,updated_at=now() WHERE id=$1`,
      [bookingId, workflowStatus, workflowStatus === 'completed']);
    const amount = await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.insert(contractAmountVersions).values({
      contractId: contract.contractId, revision: 2, pricingModel: 'fixed', amountKind: 'final', amountMinor: BigInt(finalAmount),
      currency: 'TOMAN', visitFeeMinor: 0n, visitFeeTreatment: 'included', serviceOutcome,
      pricingDetails: {}, proposedByUserId: customerUser, status: 'pending',
    }).returning({ id: contractAmountVersions.id }));
    await withRlsUserTransaction(db, bookingIdentity, (tx) => tx.update(contractAmountVersions)
      .set({ customerApprovedAt: new Date() }).where(eq(contractAmountVersions.id, amount[0].id)));
    return { contractId: contract.contractId, amountVersionId: amount[0].id };
  };
  const cancelledCase = await createNonQualifyingCase({ bookingId: cancelledBooking, days: 18, startTime: '16:00', serviceOutcome: 'cancelled', finalAmount: 0, workflowStatus: 'cancelled' });
  const pendingCase = await createNonQualifyingCase({ bookingId: pendingApprovalBooking, days: 19, startTime: '16:00', serviceOutcome: 'completed', finalAmount: 30000, workflowStatus: 'completed' });
  const rejectedCase = await createNonQualifyingCase({ bookingId: rejectedBooking, days: 20, startTime: '16:00', serviceOutcome: 'completed', finalAmount: 25000, workflowStatus: 'completed' });
  const specialistD = { kind: 'user', subject: userD };
  await withRlsUserTransaction(db, specialistD, (tx) => tx.update(contractAmountVersions)
    .set({ specialistApprovedAt: new Date(), status: 'approved' }).where(eq(contractAmountVersions.id, cancelledCase.amountVersionId)));
  await withRlsUserTransaction(db, specialistD, (tx) => tx.update(contractAmountVersions).set({
    status: 'rejected', decisionBy: userD, decisionReason: 'Specialist rejects the proposed final amount',
  }).where(eq(contractAmountVersions.id, rejectedCase.amountVersionId)));
  const nonQualifyingRedemptions = await admin.query(`SELECT count(*)::int AS count FROM public.specialist_first_commission_redemptions WHERE specialist_id=$1`, [profileD]);
  assert.equal(nonQualifyingRedemptions.rows[0].count, 0,
    'cancellation, one-sided approval, and rejection do not consume the first-contract quota');
  const nonQualifyingSnapshots = await admin.query(`SELECT count(*)::int AS count,bool_and(eligible) AS all_eligible
    FROM public.contract_first_commission_snapshots WHERE contract_id=ANY($1::text[])`,
    [[cancelledCase.contractId, pendingCase.contractId, rejectedCase.contractId]]);
  assert.deepEqual(nonQualifyingSnapshots.rows[0], { count: 3, all_eligible: true },
    'ineligibility at completion does not erase the original contract-time snapshot');

  let outsiderDenied = false;
  try {
    await withRlsUserTransaction(db, { kind: 'user', subject: userB }, (tx) => createContractForDirectBooking(tx, {
      bookingId: directBookingId, customerUserId: customerUser, specialistId: profileA,
      price: '100000', categoryId: category, serviceId: service,
    }));
  } catch { outsiderDenied = true; }
  assert.equal(outsiderDenied, true, 'a non-participant cannot attach or read a direct-booking contract');

  // A separate active contract is reserved for exercising the real amount
  // version handlers over HTTP without colliding with the service/invoice race
  // fixtures above. Its workflow starts incomplete so the API's final-amount
  // gate is observable before the test advances it to completed.
  const amountApiDate = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await admin.query(`INSERT INTO public.bookings(id,specialist_id,client_id,user_id,service_id,booking_date,
      start_time,end_time,status,booking_type,price)
    VALUES ($1,$2,$3,$4,$5,$6,'17:00','18:00','confirmed','direct','100000')`,
    [amountApiBookingId, profileA, clientProfile, customerUser, service, amountApiDate]);
  const amountApiContract = await withRlsUserTransaction(db, bookingIdentity, (tx) => createContractForDirectBooking(tx, {
    bookingId: amountApiBookingId, customerUserId: customerUser, specialistId: profileA,
    price: '100000', categoryId: category, serviceId: service,
  }));
  amountApiContractId = amountApiContract.contractId;

  // A separate direct booking is reserved for the complete HTTP lifecycle
  // (start → complete → customer confirmation → final amount → invoice). It is
  // independent of the amount-version rejection/dispute history above.
  const commissionBookingDate = new Date(Date.now() + 26 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await admin.query(`INSERT INTO public.bookings(id,specialist_id,client_id,user_id,service_id,booking_date,
      start_time,end_time,status,booking_type,price)
    VALUES ($1,$2,$3,$4,$5,$6,'19:00','20:00','confirmed','direct','100000')`,
    [commissionBookingId, profileA, clientProfile, customerUser, service, commissionBookingDate]);
  const commissionBookingContract = await withRlsUserTransaction(db, bookingIdentity, (tx) => createContractForDirectBooking(tx, {
    bookingId: commissionBookingId, customerUserId: customerUser, specialistId: profileA,
    price: '100000', categoryId: category, serviceId: service,
  }));
  commissionContractId = commissionBookingContract.contractId;

  // Marketplace flow for the real HTTP offer-acceptance and payment endpoints.
  // The payment provider is explicitly mocked by the disposable Next server;
  // no real charge or PSP credentials are involved.
  await admin.query(`INSERT INTO public.requests(id,client_id,user_id,category_id,service_id,title,description,status)
    VALUES ($1,$2,$3,$4,$5,'HTTP commission benefit lifecycle','Disposable end-to-end first-contract benefit fixture','offers_received')`,
    [workflowCommissionRequestId, clientProfile, customerUser, category, service]);
  await admin.query(`INSERT INTO public.offers(id,request_id,specialist_id,user_id,price,status,description)
    VALUES ($1,$2,$3,$4,'100000','pending','HTTP commission lifecycle accepted offer')`,
    [workflowCommissionOfferId, workflowCommissionRequestId, profileF, userF]);

  const insertWorkflowFixture = (id, status, selectedSpecialistId = profileA) => admin.query(`
    INSERT INTO public.requests(id,client_id,user_id,category_id,service_id,title,description,status,selected_specialist_id)
    VALUES ($1,$2,$3,$4,$5,'HTTP workflow boundary fixture','isolated route regression',$6,$7)`,
    [id, clientProfile, customerUser, category, service, status, selectedSpecialistId]);
  await insertWorkflowFixture(workflowPaymentRequestId, 'waiting_payment');
  await insertWorkflowFixture(workflowSelectionRequestId, 'offers_received', null);
  await insertWorkflowFixture(workflowSettlementRequestId, 'waiting_settlement');
  await insertWorkflowFixture(workflowCancelRequestId, 'waiting_for_offers', null);
  await insertWorkflowFixture(workflowPaymentRaceRequestId, 'specialist_selected');
  await insertWorkflowFixture(workflowCancelFirstRequestId, 'specialist_selected');
  await insertWorkflowFixture(workflowCompleteRequestId, 'service_started');
  await admin.query(`INSERT INTO public.payments(id,request_id,user_id,amount,amount_minor,status)
    VALUES ($1,$2,$3,'10000',10000,'payment_pending')`,
    [workflowPendingPaymentId, workflowPaymentRequestId, customerUser]);
  await admin.query(`INSERT INTO public.offers(id,request_id,specialist_id,user_id,price,status,description)
    VALUES ($1,$2,$3,$4,'10000','accepted','Payment reservation race fixture'),
      ($5,$6,$3,$4,'10000','accepted','Cancellation wins before payment reservation fixture')`,
    [workflowPaymentRaceOfferId, workflowPaymentRaceRequestId, profileA, userA,
      workflowCancelFirstOfferId, workflowCancelFirstRequestId]);
  await admin.query(`UPDATE public.requests SET selected_offer_id=CASE id
      WHEN $1 THEN $2 WHEN $3 THEN $4 END
    WHERE id=ANY($5::text[])`,
    [workflowPaymentRaceRequestId, workflowPaymentRaceOfferId, workflowCancelFirstRequestId,
      workflowCancelFirstOfferId, [workflowPaymentRaceRequestId, workflowCancelFirstRequestId]]);
  await admin.query(`INSERT INTO public.payments(id,request_id,user_id,amount,commission_amount,settlement_amount,
      status,currency,amount_minor,idempotency_key,provider,customer_fee_amount,specialist_fee_amount,platform_fee_amount)
    VALUES ($1,$2,$3,'10000','1000','9000','held_in_escrow','TOMAN',10000,$4,'mock','0','1000','1000')`,
    [workflowCompletePaymentId, workflowCompleteRequestId, customerUser, `pay:${workflowCompleteRequestId}:completed`]);
  await admin.query(`INSERT INTO public.transactions(id,user_id,request_id,payment_id,amount,commission_amount,
      settlement_amount,type,method,status,gateway_ref,paid_at)
    VALUES ($1,$2,$3,$4,'10000','1000','9000','payment','online_gateway','paid',$5,now())`,
    [workflowCompleteTransactionId, customerUser, workflowCompleteRequestId, workflowCompletePaymentId,
      `workflow-complete-${suffix}`]);
  await admin.query(`INSERT INTO public.escrows(transaction_id,request_id,client_id,specialist_id,amount,
      commission_rate,commission_amount,settlement_amount,status)
    VALUES ($1,$2,$3,$4,'10000','10','1000','9000','held_in_escrow')`,
    [workflowCompleteTransactionId, workflowCompleteRequestId, clientProfile, profileA]);

  // Keep the parent pool available for isolated lock-race setup while the
  // Next HTTP child runs; the child owns a separate runtime pool.
  const portProbe = createServer();
  await new Promise((resolve, reject) => {
    portProbe.once('error', reject);
    portProbe.listen(0, '127.0.0.1', resolve);
  });
  port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));

  // Use a private disposable disk root rather than MockStorageProvider: the
  // HTTP assertions below must prove the uploaded bytes survive and can be
  // streamed back through owner/admin authorization.
  storageRoot = await mkdtemp(join(tmpdir(), 'karixo-personnel-photo-http-'));
  await chmod(storageRoot, 0o700);
  const storageUrlSecret = randomBytes(32).toString('hex');
  const env = {
    ...process.env,
    DATABASE_URL: runtimeUrl,
    DATABASE_SSL: 'disable',
    DATABASE_RLS_CONTEXT_ENABLED: 'true',
    DATABASE_RLS_CONTEXT_SECRET: secret,
    DATABASE_POOL_MAX: '5',
    NEXT_TELEMETRY_DISABLED: '1',
    NEXT_PUBLIC_SITE_URL: `http://127.0.0.1:${port}`,
    WEB_AUTHN_ORIGIN: `http://127.0.0.1:${port}`,
    NEXT_PUBLIC_API_URL: '/api',
    NEXT_PUBLIC_USE_MOCK_API: 'true',
    STORAGE_PROVIDER: 'disk',
    KARIXO_STORAGE_ROOT: storageRoot,
    KARIXO_STORAGE_URL_SECRET: storageUrlSecret,
    KARIXO_STORAGE_PUBLIC_ORIGIN: `http://127.0.0.1:${port}`,
    // This isolated development server has no ClamAV sidecar; never copied to deployment config.
    KARIXO_UPLOAD_SCAN_POLICY: 'allow-unscanned',
    NODE_ENV: 'development',
  };
  server = spawn('./node_modules/.bin/next', ['dev', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: process.cwd(), env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  for (const stream of [server.stdout, server.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', chunk => { logs = (logs + chunk).slice(-16000); });
  }
  const baseUrl = `http://127.0.0.1:${port}`;
  const request = (path, token, init = {}) => fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      cookie: `karixo_session=${token}`,
      origin: baseUrl,
      'content-type': 'application/json',
      ...init.headers,
    },
  });
  const { default: sharp } = await import('sharp');
  const personnelPhotoBytes = await sharp({
    create: { width: 1, height: 1, channels: 3, background: '#f5f5f5' },
  }).jpeg().toBuffer();
  const uploadPersonnelPhoto = async (session, label) => {
    const form = new FormData();
    form.set('folder', 'personnel-photo');
    form.set('file', new Blob([personnelPhotoBytes], { type: 'image/jpeg' }), `${label}.jpg`);
    const response = await fetch(`${baseUrl}/api/files/upload`, {
      method: 'POST',
      headers: { cookie: `karixo_session=${session.token}`, origin: baseUrl },
      body: form,
    });
    const payload = await response.json();
    assert.equal(response.status, 200,
      `the owner can upload a validated private JPEG during the photo step: ${JSON.stringify(payload)}\n${logs}`);
    assert.equal(payload.data.private, true);
    assert.equal(payload.data.bucket, 'documents');
    assert.equal(payload.data.contentType, 'image/jpeg');
    assert.match(payload.data.url, /^\/api\/files\/[0-9a-f-]{36}$/i);
    return payload.data.url;
  };
  const submitPersonnelPhoto = async (session, fileUrl, label) => {
    const response = await request('/api/specialists/me/personnel-photo', session.token, {
      method: 'POST', body: JSON.stringify({ fileUrl }),
    });
    const payload = await response.json();
    assert.equal(response.status, 201,
      `${label}: specialist binds their own private file to the photo workflow: ${JSON.stringify(payload)}\n${logs}`);
    assert.equal(payload.data.status, 'pending');
    assert.equal(payload.data.fileUrl, fileUrl);
    return payload.data.id;
  };
  const adminSpecialistRecord = async (specialistId, searchPhone) => {
    const response = await request(`/api/admin/specialists?search=${encodeURIComponent(searchPhone)}`, sessionAdmin.token);
    const payload = await response.json();
    assert.equal(response.status, 200,
      `authorized admin can retrieve the specialist photo review row: ${JSON.stringify(payload)}\n${logs}`);
    const record = payload.data.find((item) => item.id === specialistId);
    assert.ok(record, 'the isolated specialist is present in the reviewer list');
    return record;
  };
  const completePersonnelPhotoOnboarding = async (session, userId, specialistId, label, searchPhone) => {
    const rejectedFileUrl = await uploadPersonnelPhoto(session, `${label}-rejected`);
    const rejectedPhotoId = await submitPersonnelPhoto(session, rejectedFileUrl, 'first photo submission is accepted into the pending review queue');
    const reviewPath = (photoId) => `/api/admin/specialists/${encodeURIComponent(specialistId)}/personnel-photo/${encodeURIComponent(photoId)}/review`;

    const pendingRecord = await adminSpecialistRecord(specialistId, searchPhone);
    assert.deepEqual(
      { id: pendingRecord.personnelPhoto.id, status: pendingRecord.personnelPhoto.status, fileUrl: pendingRecord.personnelPhoto.fileUrl },
      { id: rejectedPhotoId, status: 'pending', fileUrl: rejectedFileUrl },
      'the admin list exposes only the owner-bound private photo handle and pending state',
    );
    const adminPreviewResponse = await request(rejectedFileUrl, sessionAdmin.token);
    assert.equal(adminPreviewResponse.status, 200,
      `an authorized reviewer can retrieve the private submitted image: ${logs}`);
    assert.match(adminPreviewResponse.headers.get('content-type') ?? '', /^image\/jpeg/i);
    assert.deepEqual(Buffer.from(await adminPreviewResponse.arrayBuffer()), personnelPhotoBytes,
      'admin preview streams the exact private object bytes');
    const otherOwnerPreviewResponse = await request(rejectedFileUrl, sessionCustomer.token);
    assert.notEqual(otherOwnerPreviewResponse.status, 200,
      'another account cannot retrieve a private personnel photo');

    const rejectionReason = 'عکس واضح نیست؛ لطفاً تصویر تازه و روشن بارگذاری کنید.';
    const rejectionResponse = await request(reviewPath(rejectedPhotoId), sessionAdmin.token, {
      method: 'POST', body: JSON.stringify({ action: 'reject', note: rejectionReason }),
    });
    const rejectionPayload = await rejectionResponse.json();
    assert.equal(rejectionResponse.status, 200,
      `reviewer can reject the pending photo with an actionable reason: ${JSON.stringify(rejectionPayload)}\n${logs}`);
    const rejectedStateResponse = await request('/api/specialists/me/personnel-photo', session.token);
    const rejectedStatePayload = await rejectedStateResponse.json();
    assert.equal(rejectedStateResponse.status, 200);
    assert.equal(rejectedStatePayload.data.status, 'rejected');
    assert.equal(rejectedStatePayload.data.rejectionReason, rejectionReason);
    assert.equal(await resolveSpecialistOnboardingComplete(userId), false,
      'a rejected photo never completes specialist onboarding');
    assert.equal(await resolveSpecialistOnboardingPath(userId), '/specialist/verification');
    const rejectedRecord = await adminSpecialistRecord(specialistId, searchPhone);
    assert.equal(rejectedRecord.personnelPhoto.status, 'rejected');
    assert.equal(rejectedRecord.personnelPhoto.rejectionReason, rejectionReason);
    assert.equal(rejectedRecord.personnelPhoto.fileUrl, rejectedFileUrl,
      'the reviewer can still inspect the rejected object and its reason');

    const replacementFileUrl = await uploadPersonnelPhoto(session, `${label}-replacement`);
    const replacementPhotoId = await submitPersonnelPhoto(session, replacementFileUrl,
      'a rejected submission may be replaced with a new private image');
    assert.notEqual(replacementPhotoId, rejectedPhotoId);
    const replacementRecord = await adminSpecialistRecord(specialistId, searchPhone);
    assert.deepEqual(
      { id: replacementRecord.personnelPhoto.id, status: replacementRecord.personnelPhoto.status, fileUrl: replacementRecord.personnelPhoto.fileUrl },
      { id: replacementPhotoId, status: 'pending', fileUrl: replacementFileUrl },
      'the admin queue now selects the newest resubmission rather than the rejected image',
    );

    const approvalResponse = await request(reviewPath(replacementPhotoId), sessionAdmin.token, {
      method: 'POST', body: JSON.stringify({ action: 'approve' }),
    });
    const approvalPayload = await approvalResponse.json();
    assert.equal(approvalResponse.status, 200,
      `an authorized reviewer approves the resubmitted photo: ${JSON.stringify(approvalPayload)}\n${logs}`);

    const photoResponse = await request('/api/specialists/me/personnel-photo', session.token);
    const photoPayload = await photoResponse.json();
    assert.equal(photoResponse.status, 200);
    assert.equal(photoPayload.data.status, 'approved');
    assert.equal(photoPayload.data.fileUrl, replacementFileUrl);
    const ownerPreviewResponse = await request(replacementFileUrl, session.token);
    assert.equal(ownerPreviewResponse.status, 200, 'the owner retains access to their private file after review');
    assert.equal(await resolveSpecialistOnboardingComplete(userId), true,
      'only the admin-approved latest private photo completes the activation flow');
    assert.equal(await resolveSpecialistOnboardingPath(userId), '/specialist/dashboard');
    const onboardingResponse = await request('/api/specialists/me/onboarding', session.token);
    const onboardingPayload = await onboardingResponse.json();
    assert.equal(onboardingResponse.status, 200);
    assert.equal(onboardingPayload.data.step, 'complete');
    assert.deepEqual(onboardingPayload.data.completedSteps, ['services', 'identity', 'photo', 'complete']);
    return { fileUrl: replacementFileUrl, photoId: replacementPhotoId, rejectedPhotoId };
  };
  const endpoint = '/api/specialists/me/service-booking-configs';
  const specialtyEndpoint = '/api/specialists/me/specialties';
  const publicSpecialistsEndpoint = '/api/specialists';
  const qualificationEndpoint = '/api/specialists/me/qualifications';

  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (server.exitCode !== null) throw new Error(`Next dev server exited early:\n${logs}`);
    try {
      const response = await request(endpoint, sessionA.token);
      if (response.status !== 500 && response.status !== 502) { ready = true; break; }
    } catch { /* Next is still compiling/starting. */ }
    await delay(500);
  }
  assert.ok(ready, `Next HTTP server did not become ready:\n${logs}`);

  const incompleteAmountPath = `/api/contracts/${encodeURIComponent(amountApiContractId)}/amount-versions`;
  const incompleteAmountResponse = await request(incompleteAmountPath, sessionA.token);
  const incompleteAmountPayload = await incompleteAmountResponse.json();
  assert.equal(incompleteAmountResponse.status, 403,
    `a linked but incompletely onboarded specialist cannot use contract APIs: ${JSON.stringify(incompleteAmountPayload)}\n${logs}`);
  assert.equal(incompleteAmountPayload.error, 'ONBOARDING_REQUIRED');
  assert.equal(incompleteAmountPayload.nextAction, '/specialist/services',
    'the gate names the missing active delivery configuration rather than trusting the legacy profile status');

  await completePersonnelPhotoOnboarding(sessionF, userF, profileF, 'http-commission-specialist', phones[7]);
  assert.equal(await resolveSpecialistOnboardingComplete(userF), true,
    'live identity, configured service, and admin-approved private photo unlock the specialist contract APIs');
  assert.equal(await resolveSpecialistOnboardingPath(userF), '/specialist/dashboard');

  // Regress the original first-paint bug over real SSR HTML: admin TOTP inputs
  // must exist before any password request or client hydration challenge.
  for (const loginPath of ['/admin/login', '/super-admin/login']) {
    const loginPage = await fetch(`${baseUrl}${loginPath}`);
    const loginHtml = await loginPage.text();
    assert.equal(loginPage.status, 200, `${loginPath} renders without an authenticated session`);
    assert.ok(loginHtml.includes('aria-label="کد احراز دومرحله‌ای ۶ رقمی"'),
      `${loginPath} includes the authenticator-code control in the initial server-rendered HTML`);
  }

  const stepUpCode = await generate({
    secret: adminTotpSecret,
    epoch: Math.floor(Date.now() / 30_000) * 30 + 30,
  });
  const stepUpResponse = await request('/api/auth/stepup/totp/verify', sessionAdmin.token, {
    method: 'POST', body: JSON.stringify({ token: stepUpCode }),
  });
  const stepUpPayload = await stepUpResponse.json();
  assert.equal(stepUpResponse.status, 200,
    `the isolated Super Admin establishes step-up through the real TOTP route: ${JSON.stringify(stepUpPayload)}\n${logs}`);
  const { freshSessionStepUp } = await import('../../src/services/auth/step-up-service.ts');
  const freshAdminStepUp = await runWithRlsUserIdentity({ kind: 'user', subject: userAdmin }, () =>
    freshSessionStepUp(userAdmin, hashToken(sessionAdmin.token)));
  assert.equal(freshAdminStepUp?.method, 'totp',
    'the real TOTP route writes fresh assurance for the exact isolated staff session');
  const stepUpStatusResponse = await request('/api/auth/stepup/status', sessionAdmin.token);
  const stepUpStatusPayload = await stepUpStatusResponse.json();
  assert.equal(stepUpStatusPayload.data?.fresh, true,
    `the real status route sees the exact-session assurance: ${JSON.stringify(stepUpStatusPayload)}\n${logs}`);

  // The generic request transition endpoint is a lifecycle CAS, not a way to
  // synthesize coupled offers, payment confirmations, disputes or settlement.
  const requestTransitionPath = '/api/workflows/request-transition';
  const transitionPost = (session, requestId, currentStatus, action) => request(requestTransitionPath, session.token, {
    method: 'POST', body: JSON.stringify({ requestId, currentStatus, action }),
  });
  await admin.query(`UPDATE public.requests SET status='specialist_selected' WHERE id=$1`, [workflowPaymentRequestId]);
  let workflowResponse = await transitionPost(sessionCustomer, workflowPaymentRequestId, 'specialist_selected', 'request_payment');
  let workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 409);
  assert.equal(workflowPayload.error, 'SERVER_OWNED_ACTION', 'payment creation stays on its payment endpoint');
  assert.equal((await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [workflowPaymentRequestId])).rows[0].status,
    'specialist_selected');

  await admin.query(`UPDATE public.requests SET status='waiting_payment' WHERE id=$1`, [workflowPaymentRequestId]);
  workflowResponse = await transitionPost(sessionCustomer, workflowPaymentRequestId, 'waiting_payment', 'confirm_payment');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 409);
  assert.equal(workflowPayload.error, 'SERVER_OWNED_ACTION', 'a client cannot make a request look paid through a status-only write');
  workflowResponse = await transitionPost(sessionCustomer, workflowPaymentRequestId, 'waiting_payment', 'open_dispute');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 409);
  assert.equal(workflowPayload.error, 'SERVER_OWNED_ACTION', 'disputes must be created through the dispute/ticket workflow');
  assert.equal((await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [workflowPaymentRequestId])).rows[0].status,
    'waiting_payment');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.disputes WHERE request_id=$1`,
    [workflowPaymentRequestId])).rows[0].count, 0, 'the generic transition cannot create a fake dispute status without a dispute row');
  workflowResponse = await transitionPost(sessionCustomer, workflowPaymentRequestId, 'waiting_payment', 'cancel');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 409);
  assert.equal(workflowPayload.error, 'REQUEST_PAYMENT_REVIEW_REQUIRED',
    'a pending provider attempt cannot be abandoned by the generic cancellation route');
  assert.equal((await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [workflowPaymentRequestId])).rows[0].status,
    'waiting_payment');

  // Hold the same request-row lock used by payment reservation, insert a
  // legitimate pending attempt, and race the real HTTP cancellation against
  // its commit. Cancellation must wait for the reservation and then fail
  // closed instead of leaving an abandoned provider attempt on a cancelled job.
  let notifyReservationLocked;
  const reservationLocked = new Promise((resolve) => { notifyReservationLocked = resolve; });
  let allowReservationCommit;
  const reservationCommitGate = new Promise((resolve) => { allowReservationCommit = resolve; });
  const paymentReservation = withRlsUserTransaction(db, { kind: 'user', subject: customerUser }, async (tx) => {
    const locked = await tx.execute(sql`SELECT status FROM public.requests WHERE id=${workflowPaymentRaceRequestId} FOR UPDATE`);
    assert.equal(locked.rows[0]?.status, 'specialist_selected');
    notifyReservationLocked();
    await reservationCommitGate;
    await tx.execute(sql`INSERT INTO public.payments(id,request_id,user_id,amount,commission_amount,settlement_amount,
        status,currency,amount_minor,idempotency_key,provider,customer_fee_amount,specialist_fee_amount,platform_fee_amount)
      VALUES (${workflowPaymentRaceId},${workflowPaymentRaceRequestId},${customerUser},10000,1000,9000,
        'payment_pending','TOMAN',10000,${`pay:${workflowPaymentRaceRequestId}:race`},'mock',0,1000,1000)`);
  });
  await reservationLocked;
  let cancellationSettled = false;
  const paymentRaceCancellation = transitionPost(sessionCustomer, workflowPaymentRaceRequestId, 'specialist_selected', 'cancel')
    .then(async (response) => ({ response, payload: await response.json() }))
    .finally(() => { cancellationSettled = true; });
  await delay(150);
  const cancellationWaitedForReservationLock = !cancellationSettled;
  allowReservationCommit();
  await paymentReservation;
  const paymentRaceResult = await paymentRaceCancellation;
  assert.equal(cancellationWaitedForReservationLock, true,
    'the cancellation HTTP transaction waits for an in-flight payment reservation on the request lock');
  assert.equal(paymentRaceResult.response.status, 409);
  assert.equal(paymentRaceResult.payload.error, 'REQUEST_PAYMENT_REVIEW_REQUIRED');
  assert.deepEqual((await admin.query(`SELECT r.status,p.status AS payment_status FROM public.requests r
      JOIN public.payments p ON p.request_id=r.id WHERE r.id=$1`, [workflowPaymentRaceRequestId])).rows[0],
    { status: 'specialist_selected', payment_status: 'payment_pending' },
    'after the reservation wins the lock race, request and provider-attempt state remain consistent');

  workflowResponse = await transitionPost(sessionCustomer, workflowCancelFirstRequestId, 'specialist_selected', 'cancel');
  assert.equal(workflowResponse.status, 200, 'cancellation may win before any payment reservation exists');
  const paymentAfterCancel = await request('/api/payments/create', sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ requestId: workflowCancelFirstRequestId }),
  });
  const paymentAfterCancelPayload = await paymentAfterCancel.json();
  assert.equal(paymentAfterCancel.status, 409);
  assert.equal(paymentAfterCancelPayload.error, 'REQUEST_STATE_CONFLICT',
    'when cancellation wins the request lock, the dedicated payment endpoint refuses a later reservation');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.payments WHERE request_id=$1`,
    [workflowCancelFirstRequestId])).rows[0].count, 0);

  workflowResponse = await transitionPost(sessionCustomer, workflowSelectionRequestId, 'offers_received', 'select_specialist');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 409);
  assert.equal(workflowPayload.error, 'SERVER_OWNED_ACTION');
  const selectionState = await admin.query(`SELECT status,selected_specialist_id FROM public.requests WHERE id=$1`,
    [workflowSelectionRequestId]);
  assert.deepEqual(selectionState.rows[0], { status: 'offers_received', selected_specialist_id: null },
    'the offer acceptance endpoint remains the only way to select a specialist');

  await admin.query(`UPDATE public.requests SET status='customer_confirmed' WHERE id=$1`, [workflowSettlementRequestId]);
  workflowResponse = await transitionPost(sessionAdmin, workflowSettlementRequestId, 'customer_confirmed', 'request_settlement');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 409);
  assert.equal(workflowPayload.error, 'SERVER_OWNED_ACTION', 'release requests must update the request and escrow together');
  await admin.query(`UPDATE public.requests SET status='waiting_settlement' WHERE id=$1`, [workflowSettlementRequestId]);
  workflowResponse = await transitionPost(sessionAdmin, workflowSettlementRequestId, 'waiting_settlement', 'settle');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 409);
  assert.equal(workflowPayload.error, 'SERVER_OWNED_ACTION', 'settlement status requires verified escrow capture and ledger posting');
  assert.equal((await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [workflowSettlementRequestId])).rows[0].status,
    'waiting_settlement');

  workflowResponse = await transitionPost(sessionAdmin, workflowCompleteRequestId, 'service_started', 'complete_service');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 200,
    `service completion and linked escrow transition commit together: ${JSON.stringify(workflowPayload)}\n${logs}`);
  assert.deepEqual((await admin.query(`SELECT r.status,r.completed_at IS NOT NULL AS completion_recorded,
      e.status AS escrow_status FROM public.requests r JOIN public.escrows e ON e.request_id=r.id WHERE r.id=$1`,
    [workflowCompleteRequestId])).rows[0], {
    status: 'service_completed', completion_recorded: true, escrow_status: 'service_completed',
  }, 'a completed request cannot commit while its captured escrow remains held');
  await admin.query(`UPDATE public.requests SET status='service_started',completed_at=NULL WHERE id=$1`,
    [workflowCompleteRequestId]);
  await admin.query(`UPDATE public.escrows SET status='release_requested',release_requested_at=now() WHERE request_id=$1`,
    [workflowCompleteRequestId]);
  workflowResponse = await transitionPost(sessionAdmin, workflowCompleteRequestId, 'service_started', 'complete_service');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 409);
  assert.equal(workflowPayload.error, 'ESCROW_STATE_CONFLICT');
  assert.deepEqual((await admin.query(`SELECT r.status,e.status AS escrow_status FROM public.requests r
      JOIN public.escrows e ON e.request_id=r.id WHERE r.id=$1`, [workflowCompleteRequestId])).rows[0], {
    status: 'service_started', escrow_status: 'release_requested',
  }, 'an escrow already in a release workflow is not silently overwritten by generic completion');

  // Full Marketplace commission-benefit journey through real HTTP boundaries:
  // accept an offer, reserve and mock-verify payment, atomically complete the
  // request/escrow, agree the final amount bilaterally, and retry invoice
  // issuance. The explicit mock provider is isolated to this disposable test;
  // it is not evidence of live PSP collection or production readiness.
  let acceptanceResponse = await request(`/api/offers/${encodeURIComponent(workflowCommissionOfferId)}/accept`, sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({}),
  });
  let acceptancePayload = await acceptanceResponse.json();
  assert.equal(acceptanceResponse.status, 200,
    `the request owner accepts the persisted offer through HTTP: ${JSON.stringify(acceptancePayload)}\n${logs}`);
  assert.equal(acceptancePayload.data.status, 'accepted');
  const marketplaceCommissionContract = await admin.query(`SELECT id,specialist_id,customer_user_id
    FROM public.service_contracts WHERE request_id=$1`, [workflowCommissionRequestId]);
  assert.equal(marketplaceCommissionContract.rowCount, 1, 'offer acceptance creates one linked contract atomically');
  const marketplaceCommissionContractId = marketplaceCommissionContract.rows[0].id;
  assert.deepEqual(marketplaceCommissionContract.rows[0], {
    id: `ctr_${workflowCommissionRequestId}`, specialist_id: profileF, customer_user_id: customerUser,
  });
  assert.deepEqual((await admin.query(`SELECT eligible,snapshot_reason FROM public.contract_first_commission_snapshots WHERE contract_id=$1`,
    [marketplaceCommissionContractId])).rows[0], {
    eligible: true, snapshot_reason: 'eligible_at_creation',
  }, 'the first-contract benefit is snapshotted by the database when the accepted offer creates its contract');

  let marketplacePaymentResponse = await request('/api/payments/create', sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ requestId: workflowCommissionRequestId, amountMinor: '1' }),
  });
  let marketplacePaymentPayload = await marketplacePaymentResponse.json();
  assert.equal(marketplacePaymentResponse.status, 200,
    `payment reservation uses the accepted server-side offer, not the forged body amount: ${JSON.stringify(marketplacePaymentPayload)}\n${logs}`);
  const marketplacePayment = marketplacePaymentPayload.data.transaction;
  assert.equal(marketplacePayment.amount, 100000);
  assert.equal((await admin.query(`SELECT provider,status FROM public.payments WHERE id=$1`, [marketplacePayment.id])).rows[0].provider,
    'mock', 'only the isolated mock payment adapter is used in this disposable journey');
  marketplacePaymentResponse = await request('/api/payments/verify', sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ transactionId: marketplacePayment.id, gatewayRef: marketplacePayment.gatewayRef }),
  });
  marketplacePaymentPayload = await marketplacePaymentResponse.json();
  assert.equal(marketplacePaymentResponse.status, 200,
    `mock server-side verification captures the isolated request payment: ${JSON.stringify(marketplacePaymentPayload)}\n${logs}`);
  assert.deepEqual((await admin.query(`SELECT r.status,e.status AS escrow_status,p.status AS payment_status,
      count(t.id)::int AS payment_transactions
    FROM public.requests r JOIN public.escrows e ON e.request_id=r.id
    JOIN public.payments p ON p.request_id=r.id LEFT JOIN public.transactions t ON t.request_id=r.id AND t.type='payment'
    WHERE r.id=$1 GROUP BY r.status,e.status,p.status`, [workflowCommissionRequestId])).rows[0], {
    status: 'payment_confirmed', escrow_status: 'held_in_escrow', payment_status: 'paid', payment_transactions: 1,
  }, 'the request, payment, capture transaction, and escrow agree before work starts');

  workflowResponse = await transitionPost(sessionAdmin, workflowCommissionRequestId, 'payment_confirmed', 'start_service');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 200,
    `Marketplace service starts through the persisted request workflow: ${JSON.stringify(workflowPayload)}\n${logs}`);
  assert.equal(workflowPayload.data.nextStatus, 'service_started');
  workflowResponse = await transitionPost(sessionAdmin, workflowCommissionRequestId, 'service_started', 'complete_service');
  workflowPayload = await workflowResponse.json();
  assert.equal(workflowResponse.status, 200,
    `Marketplace request and escrow complete through one HTTP transaction: ${JSON.stringify(workflowPayload)}\n${logs}`);
  assert.deepEqual((await admin.query(`SELECT r.status,r.completed_at IS NOT NULL AS completed,e.status AS escrow_status
    FROM public.requests r JOIN public.escrows e ON e.request_id=r.id WHERE r.id=$1`, [workflowCommissionRequestId])).rows[0], {
    status: 'service_completed', completed: true, escrow_status: 'service_completed',
  });

  const marketplaceAmountPath = `/api/contracts/${encodeURIComponent(marketplaceCommissionContractId)}/amount-versions`;
  const marketplaceFinalResponse = await request(marketplaceAmountPath, sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({
      pricingModel: 'fixed', amountKind: 'final', amountMinor: '55000', currency: 'TOMAN',
      serviceOutcome: 'completed', visitFeeMinor: '0', visitFeeTreatment: 'included',
      pricingDetails: { source: 'http-marketplace-lifecycle' },
    }),
  });
  const marketplaceFinalPayload = await marketplaceFinalResponse.json();
  assert.equal(marketplaceFinalResponse.status, 201,
    `final Marketplace amount is accepted only after the HTTP completion transition: ${JSON.stringify(marketplaceFinalPayload)}\n${logs}`);
  const marketplaceFinalVersionId = marketplaceFinalPayload.data.id;
  assert.equal(marketplaceFinalPayload.data.revision, 1);
  const marketplaceDecisionPath = `${marketplaceAmountPath}/${encodeURIComponent(marketplaceFinalVersionId)}/decision`;
  let marketplaceDecisionResponse = await request(marketplaceDecisionPath, sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ decision: 'approve' }),
  });
  assert.equal(marketplaceDecisionResponse.status, 200, 'the customer approval is bound to their session');
  marketplaceDecisionResponse = await request(marketplaceDecisionPath, sessionF.token, {
    method: 'POST', body: JSON.stringify({ decision: 'approve' }),
  });
  const marketplaceDecisionPayload = await marketplaceDecisionResponse.json();
  assert.equal(marketplaceDecisionResponse.status, 200, 'the selected specialist supplies the independent second approval');
  assert.equal(marketplaceDecisionPayload.data.status, 'approved');

  let benefitInvoiceResponse = await request('/api/specialists/me/commission-invoices', sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ contractId: marketplaceCommissionContractId }),
  });
  assert.equal(benefitInvoiceResponse.status, 403, 'customers cannot issue specialist commission invoices');
  benefitInvoiceResponse = await request('/api/specialists/me/commission-invoices', sessionF.token, {
    method: 'POST', body: JSON.stringify({ contractId: marketplaceCommissionContractId }),
  });
  const benefitInvoicePayload = await benefitInvoiceResponse.json();
  assert.equal(benefitInvoiceResponse.status, 200,
    `the eligible specialist receives the captured first-contract exemption: ${JSON.stringify(benefitInvoicePayload)}\n${logs}`);
  assert.equal(benefitInvoicePayload.kind, 'first_contract_commission_exempt');
  assert.equal(benefitInvoicePayload.data.finalAmountMinor, '55000');
  const marketplaceRedemption = await admin.query(`SELECT contract_id,amount_version_id,policy_version,final_amount_minor
    FROM public.specialist_first_commission_redemptions WHERE specialist_id=$1`, [profileF]);
  assert.equal(marketplaceRedemption.rowCount, 1, 'the HTTP lifecycle consumes at most one immutable specialist quota');
  assert.deepEqual(marketplaceRedemption.rows[0], {
    contract_id: marketplaceCommissionContractId,
    amount_version_id: marketplaceFinalVersionId,
    policy_version: 1,
    final_amount_minor: '55000',
  }, 'the redemption records the active creation-time campaign and the exact approved final amount');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.commission_invoices WHERE contract_id=$1`,
    [marketplaceCommissionContractId])).rows[0].count, 0, 'exemption creates neither an invoice nor a commission debt row');
  const benefitStatusResponse = await request('/api/specialists/me/first-contract-benefit', sessionF.token);
  const benefitStatusPayload = await benefitStatusResponse.json();
  assert.equal(benefitStatusResponse.status, 200);
  assert.equal(benefitStatusPayload.data.benefit.state, 'consumed');
  assert.equal(benefitStatusPayload.data.benefit.remaining, 0);
  const benefitInvoiceList = await request('/api/specialists/me/commission-invoices', sessionF.token);
  assert.deepEqual((await benefitInvoiceList.json()).data, [], 'the exemption is not misrepresented as a payable invoice');

  const cancelRace = await Promise.all([1, 2].map(async () => {
    const res = await transitionPost(sessionCustomer, workflowCancelRequestId, 'waiting_for_offers', 'cancel');
    return { status: res.status, payload: await res.json() };
  }));
  assert.deepEqual(cancelRace.map((item) => item.status).sort((a, b) => a - b), [200, 409],
    'concurrent lifecycle transitions use compare-and-swap so exactly one cancel wins');
  assert.equal((await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [workflowCancelRequestId])).rows[0].status,
    'cancelled');

  const bookingTransitionResponse = await request(`/api/bookings/${encodeURIComponent(directBookingId)}`, sessionCustomer.token, {
    method: 'PATCH', body: JSON.stringify({ action: 'settle' }),
  });
  const bookingTransitionPayload = await bookingTransitionResponse.json();
  assert.equal(bookingTransitionResponse.status, 409);
  assert.equal(bookingTransitionPayload.error, 'SERVER_OWNED_ACTION',
    'the booking PATCH cannot settle or release funds outside the dedicated finance workflow');

  let response = await request(qualificationEndpoint, sessionA.token);
  let payload = await response.json();
  assert.equal(response.status, 403,
    `qualification data remains outside the onboarding allowlist until all activation facts are approved: ${JSON.stringify(payload)}\n${logs}`);
  assert.equal(payload.error, 'ONBOARDING_REQUIRED');
  assert.equal(payload.nextAction, '/specialist/services');

  const body = (active, priceOverride) => ({
    serviceId: service,
    deliveryModes: ['online'],
    requiresScheduling: true,
    isActive: active,
    priceOverride,
  });

  // A brand-new account has no claim and has not completed identity review.
  // The services page must still load its DB catalog and accept the first
  // server-resolved service selection, while unrelated capability writes stay
  // blocked by the default onboarding gate before and after that selection.
  const portfolioEndpoint = '/api/specialists/me/portfolio';
  let onboardingResponse = await request(portfolioEndpoint, sessionE.token, {
    method: 'POST', body: JSON.stringify({ title: 'must remain locked during onboarding' }),
  });
  let onboardingPayload = await onboardingResponse.json();
  assert.equal(onboardingResponse.status, 403);
  assert.equal(onboardingPayload.error, 'ONBOARDING_REQUIRED',
    'unrelated portfolio writes remain fail-closed before the first service claim');

  onboardingResponse = await request(endpoint, sessionE.token);
  onboardingPayload = await onboardingResponse.json();
  assert.equal(onboardingResponse.status, 200,
    `an unclaimed specialist can load the active catalog: ${JSON.stringify(onboardingPayload)}\n${logs}`);
  assert.equal(onboardingPayload.data.configs.length, 0);
  assert.equal(onboardingPayload.data.offered.length, 0);
  assert.ok(onboardingPayload.data.catalog.some(item => item.id === service),
    'the first service picker is populated from the active database catalog');
  const directCatalogEntry = onboardingPayload.data.catalog.find(item => item.id === service);
  assert.equal(directCatalogEntry.categoryId, category, 'the picker keeps the actual root category');
  assert.equal(directCatalogEntry.subcategoryId, subcategory, 'the picker keeps the dependent subcategory tag');
  const groupedCatalogEntry = onboardingPayload.data.catalog.find(item => item.id === groupedService);
  assert.equal(groupedCatalogEntry.categoryId, category);
  assert.equal(groupedCatalogEntry.subcategoryId, subcategory);
  assert.equal(groupedCatalogEntry.groupId, serviceGroup, 'a third-level catalog group remains an explicit dependent tag');
  assert.equal(groupedCatalogEntry.risk, 'HIGH');
  assert.ok(groupedCatalogEntry.evidenceHints.length > 0,
    'the authenticated specialist picker receives the service-specific evidence preview');
  assert.equal(groupedCatalogEntry.reasonFa, undefined,
    'the specialist picker does not expose the internal decision justification');
  assert.ok(!onboardingPayload.data.catalog.some(item => item.id === inactiveService),
    'an active service beneath an inactive group is not offered in the picker');
  assert.ok(!onboardingPayload.data.catalog.some(item => item.id === deepService),
    'a service below the supported root → subcategory → group depth is not selectable');

  onboardingResponse = await request(endpoint, sessionE.token, {
    method: 'POST', body: JSON.stringify({ ...body(true, 1400), serviceId: inactiveService }),
  });
  assert.equal(onboardingResponse.status, 404,
    'the save endpoint also fails closed for an inactive ancestor, even when a client bypasses the picker');
  onboardingResponse = await request(endpoint, sessionE.token, {
    method: 'POST', body: JSON.stringify({ ...body(true, 1400), serviceId: deepService }),
  });
  assert.equal(onboardingResponse.status, 404,
    'the save endpoint rejects a fourth-level category path, matching the database catalog projection');

  let specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceId: deepService }),
  });
  let specialtyPayload = await specialtyResponse.json();
  assert.equal(specialtyResponse.status, 400,
    'the primary-selection API independently rejects a service below a fourth-level category');
  assert.equal(specialtyPayload.error, 'INVALID_SPECIALTY');

  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({}),
  });
  specialtyPayload = await specialtyResponse.json();
  assert.equal(specialtyResponse.status, 400,
    'a primary service is mandatory; an empty request cannot clear the specialist selection');
  assert.equal(specialtyPayload.error, 'PRIMARY_SERVICE_REQUIRED');

  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceIds: [service, groupedService] }),
  });
  specialtyPayload = await specialtyResponse.json();
  assert.equal(specialtyResponse.status, 400,
    'the claim API rejects more than one primary service before touching persisted claims');
  assert.equal(specialtyPayload.error, 'MULTIPLE_PRIMARY_SERVICES_NOT_ALLOWED');

  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceId: service }),
  });
  const emptyTagBody = await specialtyResponse.text();
  try { specialtyPayload = JSON.parse(emptyTagBody); }
  catch { throw new Error(`single-primary selection returned non-JSON (${specialtyResponse.status}): ${emptyTagBody}\n${logs}`); }
  assert.equal(specialtyResponse.status, 200,
    `a single primary service persists without requiring subcategories: ${JSON.stringify(specialtyPayload)}\n${logs}`);
  assert.equal(specialtyPayload.data.selectedCount, 1);
  assert.deepEqual(specialtyPayload.data.subcategoryIds, [],
    'zero related subcategories is an accepted persisted selection');

  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceId: service, subcategoryIds: [subcategory, relatedSubcategory] }),
  });
  specialtyPayload = await specialtyResponse.json();
  assert.equal(specialtyResponse.status, 200,
    `optional related subcategories persist on the one primary claim: ${JSON.stringify(specialtyPayload)}\n${logs}`);
  assert.deepEqual(specialtyPayload.data.subcategoryIds, [subcategory, relatedSubcategory]);

  specialtyResponse = await request(specialtyEndpoint, sessionE.token);
  specialtyPayload = await specialtyResponse.json();
  assert.equal(specialtyResponse.status, 200);
  assert.equal(specialtyPayload.data.activeServiceCount, 1);
  assert.equal(specialtyPayload.data.primaryService.serviceId, service);
  assert.deepEqual(specialtyPayload.data.primaryService.subcategoryIds, [subcategory, relatedSubcategory],
    'the selected service and all optional tags are read back from PostgreSQL');
  assert.equal(specialtyPayload.data.selected.length, 1);
  const directClaim = specialtyPayload.data.selected[0];
  assert.equal(directClaim.categoryName, 'HTTP service fixture');
  assert.equal(directClaim.subcategoryName, 'HTTP service subcategory');
  assert.equal(directClaim.groupName, null);

  const publicSearchResponse = await request(`${publicSpecialistsEndpoint}?search=${encodeURIComponent(serviceName)}`, sessionCustomer.token);
  const publicSearchPayload = await publicSearchResponse.json();
  assert.equal(publicSearchResponse.status, 200,
    `public specialist search remains available to customer sessions: ${JSON.stringify(publicSearchPayload)}\n${logs}`);
  const publicSearchIds = publicSearchPayload.data.items.map((item) => item.id);
  assert.ok(publicSearchIds.includes(profileC),
    'public search finds the identity-approved specialist with an approved, active service claim');
  assert.ok(!publicSearchIds.includes(profileD),
    'public search does not expose a specialist whose service qualification is review-required');
  const roleRestrictedSearchResponse = await request(`${publicSpecialistsEndpoint}?search=${encodeURIComponent(serviceName)}`, sessionE.token);
  assert.equal(roleRestrictedSearchResponse.status, 403,
    'specialist-role sessions cannot use customer-only marketplace search');

  specialtyResponse = await request(specialtyEndpoint, sessionEReauth.token);
  specialtyPayload = await specialtyResponse.json();
  assert.equal(specialtyResponse.status, 200,
    `a newly authenticated session reads the same persisted selection: ${JSON.stringify(specialtyPayload)}\n${logs}`);
  assert.equal(specialtyPayload.data.activeServiceCount, 1);
  assert.equal(specialtyPayload.data.primaryService.serviceId, service);
  assert.deepEqual(specialtyPayload.data.primaryService.subcategoryIds, [subcategory, relatedSubcategory],
    'the service and optional subcategories survive a fresh session');

  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceId: service, subcategoryIds: [subcategory, inactiveGroup] }),
  });
  specialtyPayload = await specialtyResponse.json();
  assert.equal(specialtyResponse.status, 400,
    'inactive or non-sibling category nodes cannot be stored as related subcategories');
  assert.equal(specialtyPayload.error, 'INVALID_SUBCATEGORY_SELECTION');
  specialtyResponse = await request(specialtyEndpoint, sessionE.token);
  specialtyPayload = await specialtyResponse.json();
  assert.equal(specialtyPayload.data.primaryService.serviceId, service);
  assert.deepEqual(specialtyPayload.data.primaryService.subcategoryIds, [subcategory, relatedSubcategory],
    'a rejected related-subcategory write leaves the previous selection unchanged');

  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceId: service, subcategoryIds: [' '] }),
  });
  assert.equal(specialtyResponse.status, 400, 'blank subcategory identifiers are rejected');
  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceIds: [] }),
  });
  assert.equal(specialtyResponse.status, 400,
    'an explicit empty legacy list cannot clear the required primary service');
  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceIds: [service, groupedService] }),
  });
  assert.equal(specialtyResponse.status, 400,
    'the legacy serviceIds spelling never permits two primary services');

  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceId: groupedService, subcategoryIds: [subcategory] }),
  });
  specialtyPayload = await specialtyResponse.json();
  assert.equal(specialtyResponse.status, 200,
    `changing the primary service replaces the former claim: ${JSON.stringify(specialtyPayload)}\n${logs}`);
  const primarySwitch = await admin.query(`SELECT service_id,is_active FROM public.specialist_services
    WHERE specialist_id=$1 ORDER BY service_id`, [profileE]);
  assert.equal(primarySwitch.rows.filter(row => row.is_active).length, 1,
    'switching the primary service leaves exactly one active specialist_service row');
  assert.equal(primarySwitch.rows.find(row => row.service_id === service)?.is_active, false);
  assert.equal(primarySwitch.rows.find(row => row.service_id === groupedService)?.is_active, true);
  await assert.rejects(
    admin.query(`INSERT INTO public.specialist_services(specialist_id,service_id,is_active)
      VALUES ($1,$2,true)`, [profileE, backupService]),
    error => error.code === '23505',
    'the database partial unique index rejects a second active primary claim even if an API guard is bypassed',
  );

  // Restore the direct service as primary for the onboarding/configuration checks below.
  specialtyResponse = await request(specialtyEndpoint, sessionE.token, {
    method: 'PUT', body: JSON.stringify({ serviceId: service, subcategoryIds: [subcategory, relatedSubcategory] }),
  });
  assert.equal(specialtyResponse.status, 200);

  onboardingResponse = await request(endpoint, sessionE.token, {
    method: 'POST', body: JSON.stringify(body(true, 1500)),
  });
  onboardingPayload = await onboardingResponse.json();
  assert.equal(onboardingResponse.status, 200,
    `the first service claim/configuration succeeds during onboarding: ${JSON.stringify(onboardingPayload)}\n${logs}`);
  assert.equal(onboardingPayload.success, true);
  assert.equal(onboardingPayload.data.serviceId, service);
  const firstOnboardingClaim = await admin.query(`SELECT s.is_active AS claim_active,c.id AS config_id,
      c.is_active AS config_active,q.status AS qualification_status
    FROM public.specialist_services s
    LEFT JOIN public.service_booking_configs c ON c.specialist_id=s.specialist_id AND c.service_id=s.service_id
    LEFT JOIN public.specialist_service_qualifications q ON q.specialist_id=s.specialist_id AND q.service_id=s.service_id
    WHERE s.specialist_id=$1 AND s.service_id=$2`, [profileE, service]);
  assert.equal(firstOnboardingClaim.rowCount, 1, 'the first claim is persisted once for the session-bound specialist');
  assert.equal(firstOnboardingClaim.rows[0].claim_active, true);
  assert.ok(firstOnboardingClaim.rows[0].config_id);
  assert.equal(firstOnboardingClaim.rows[0].config_active, true);
  assert.equal(firstOnboardingClaim.rows[0].qualification_status, 'review_required',
    'the selected service creates server-derived review state, never client-approved qualification');
  assert.equal(await resolveSpecialistOnboardingComplete(userE), false,
    'an active service claim alone does not complete identity onboarding');
  assert.equal(await resolveSpecialistOnboardingPath(userE), '/specialist/verification',
    'once the service is active, identity verification is the next route');

  onboardingResponse = await request(portfolioEndpoint, sessionE.token, {
    method: 'POST', body: JSON.stringify({ title: 'still locked until identity approval' }),
  });
  onboardingPayload = await onboardingResponse.json();
  assert.equal(onboardingResponse.status, 403);
  assert.equal(onboardingPayload.error, 'ONBOARDING_REQUIRED',
    'the onboarding opt-in is limited to the service configuration endpoint while identity remains pending');

  assert.equal(await resolveSpecialistOnboardingComplete(userB), false,
    'an active service claim and live identity are still incomplete until its separate delivery configuration is active');
  assert.equal(await resolveSpecialistOnboardingPath(userB), '/specialist/services',
    'the delivery setup remains the next step even when legacy profile verification is approved');
  assert.equal(await resolveSpecialistOnboardingComplete(userA), false,
    'a selected service and live identity do not complete onboarding before delivery settings are saved');
  assert.equal(await resolveSpecialistOnboardingPath(userA), '/specialist/services');

  // Exercise the real private-document → staff-review → specialist-resubmission
  // path over HTTP under the least-privilege runtime role. The object catalog
  // rows are fixture-owned; no external storage or provider is contacted.
  const verificationBatchEndpoint = '/api/specialists/me/documents/batch';
  const addOwnedVerificationFile = async () => {
    const fileId = crypto.randomUUID();
    await admin.query(`INSERT INTO public.stored_files(id,owner_user_id,bucket,object_key,folder,content_type,byte_size,visibility)
      VALUES ($1,$2,'documents',$3,'verification','application/pdf',20,'private')`,
    [fileId, userE, `verification/http-onboarding-${fileId}.pdf`]);
    return `/api/files/${fileId}`;
  };
  let evidenceResponse = await request(verificationBatchEndpoint, sessionE.token, {
    method: 'POST', body: JSON.stringify({ documents: [{ documentType: 'national_card', fileUrl: await addOwnedVerificationFile() }] }),
  });
  let evidencePayload = await evidenceResponse.json();
  assert.equal(evidenceResponse.status, 201,
    `the specialist can bind an owned private file to the onboarding case: ${JSON.stringify(evidencePayload)}\n${logs}`);
  const rejectedDocumentId = evidencePayload.data[0].id;
  const reviewUrl = `/api/admin/specialists/${encodeURIComponent(profileE)}/documents/${encodeURIComponent(rejectedDocumentId)}/review`;
  let documentReviewResponse = await request(reviewUrl, sessionAdmin.token, {
    method: 'POST', body: JSON.stringify({ action: 'reject' }),
  });
  let documentReviewPayload = await documentReviewResponse.json();
  assert.equal(documentReviewResponse.status, 400,
    `a reviewer cannot reject evidence without a reason: ${JSON.stringify(documentReviewPayload)}\n${logs}`);
  assert.equal(documentReviewPayload.error, 'VALIDATION_ERROR');
  assert.equal((await admin.query(`SELECT status FROM public.verification_documents WHERE id=$1`, [rejectedDocumentId])).rows[0].status, 'pending',
    'invalid rejection attempts leave the pending document and identity facts untouched');

  const rejectionReason = 'تصویر کارت ملی تار است؛ لطفاً عکس واضح و کامل بارگذاری کنید.';
  documentReviewResponse = await request(reviewUrl, sessionAdmin.token, {
    method: 'POST', body: JSON.stringify({ action: 'reject', note: rejectionReason }),
  });
  documentReviewPayload = await documentReviewResponse.json();
  assert.equal(documentReviewResponse.status, 200,
    `a scoped reviewer can reject with an actionable reason: ${JSON.stringify(documentReviewPayload)}\n${logs}`);
  assert.equal(documentReviewPayload.data.verificationStatus, 'rejected');
  const rejectedDocument = await admin.query(`SELECT status,review_note,rejection_reason FROM public.verification_documents WHERE id=$1`, [rejectedDocumentId]);
  assert.deepEqual(rejectedDocument.rows[0], { status: 'rejected', review_note: rejectionReason, rejection_reason: rejectionReason },
    'the canonical UI review route persists the rejection reason in both specialist-facing and audit fields');

  const rejectionProfileResponse = await request('/api/specialists/me', sessionE.token);
  const rejectionProfilePayload = await rejectionProfileResponse.json();
  assert.equal(rejectionProfileResponse.status, 200);
  assert.equal(rejectionProfilePayload.data.documents.find((doc) => doc.id === rejectedDocumentId)?.reviewNote, rejectionReason,
    'the specialist can read the reviewer reason beside the rejected evidence');
  const unrelatedProfileResponse = await request('/api/specialists/me', sessionF.token);
  const unrelatedProfilePayload = await unrelatedProfileResponse.json();
  assert.equal(unrelatedProfileResponse.status, 200);
  assert.ok(!unrelatedProfilePayload.data.documents.some((doc) => doc.id === rejectedDocumentId),
    'a different specialist cannot read another owner’s document or rejection reason');

  evidenceResponse = await request(verificationBatchEndpoint, sessionE.token, {
    method: 'POST', body: JSON.stringify({ documents: [{ documentType: 'national_card', fileUrl: await addOwnedVerificationFile() }] }),
  });
  evidencePayload = await evidenceResponse.json();
  assert.equal(evidenceResponse.status, 201,
    `the same document type can be resubmitted after rejection: ${JSON.stringify(evidencePayload)}\n${logs}`);
  assert.notEqual(evidencePayload.data[0].id, rejectedDocumentId);
  assert.equal(evidencePayload.data[0].status, 'pending');
  const duplicatePendingResponse = await request(verificationBatchEndpoint, sessionE.token, {
    method: 'POST', body: JSON.stringify({ documents: [{ documentType: 'national_card', fileUrl: `/api/files/${crypto.randomUUID()}` }] }),
  });
  const duplicatePendingPayload = await duplicatePendingResponse.json();
  assert.equal(duplicatePendingResponse.status, 409,
    `a second copy cannot be submitted while the replacement is pending: ${JSON.stringify(duplicatePendingPayload)}\n${logs}`);
  assert.equal(duplicatePendingPayload.error, 'DOCUMENT_REVIEW_PENDING');
  const resubmittedProfileResponse = await request('/api/specialists/me', sessionE.token);
  const resubmittedProfilePayload = await resubmittedProfileResponse.json();
  assert.equal(resubmittedProfilePayload.data.documents.find((doc) => doc.id === rejectedDocumentId)?.reviewNote, rejectionReason);
  assert.equal(resubmittedProfilePayload.data.documents.find((doc) => doc.id === evidencePayload.data[0].id)?.status, 'pending');
  assert.equal(await resolveSpecialistOnboardingComplete(userE), false,
    'legacy national-card documents and their review states cannot substitute for live onboarding identity or photo approval');
  assert.equal(await resolveSpecialistOnboardingPath(userE), '/specialist/verification');

  // The bank-card API remains closed until activation. The merged identity
  // page's own owner-scoped read surfaces (trust + qualifications) stay
  // readable during onboarding: the page is reachable pre-activation by
  // design and must never blank while the specialist completes identity.
  const lockedCardsResponse = await request('/api/specialists/me/cards', sessionE.token);
  const lockedCardsPayload = await lockedCardsResponse.json();
  assert.equal(lockedCardsResponse.status, 403);
  assert.equal(lockedCardsPayload.error, 'ONBOARDING_REQUIRED');
  const onboardingTrustResponse = await request('/api/specialists/me/trust', sessionE.token);
  const onboardingTrustPayload = await onboardingTrustResponse.json();
  assert.equal(onboardingTrustResponse.status, 200,
    `the onboarding specialist can load their own trust state on the identity page: ${JSON.stringify(onboardingTrustPayload)}\n${logs}`);
  assert.equal(onboardingTrustPayload.success, true);
  assert.equal(onboardingTrustPayload.data.identityDocuments.nationalCard, 'pending',
    'the onboarding specialist sees their own pending identity document state');
  const onboardingQualsResponse = await request('/api/specialists/me/qualifications', sessionE.token);
  const onboardingQualsPayload = await onboardingQualsResponse.json();
  assert.equal(onboardingQualsResponse.status, 200,
    `the onboarding specialist can load their own per-service competency state: ${JSON.stringify(onboardingQualsPayload)}\n${logs}`);
  assert.equal(onboardingQualsPayload.success, true);
  assert.ok(Array.isArray(onboardingQualsPayload.data.services),
    'the identity page competency section receives its service list during onboarding');

  // Profile photos publish immediately for specialists, exactly like
  // clients: folder=avatar uploads PUBLICLY (no review staging), PATCH
  // avatarUrl persists it, and the personnel-photo 'profile' kind
  // auto-approves + promotes users.avatarUrl in one request.
  const avatarForm = new FormData();
  avatarForm.append('folder', 'avatar');
  avatarForm.append('file', new Blob([personnelPhotoBytes], { type: 'image/jpeg' }), 'avatar.jpg');
  const avatarResponse = await fetch(`${baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { cookie: `karixo_session=${sessionF.token}`, origin: baseUrl },
    body: avatarForm,
  });
  const avatarPayload = await avatarResponse.json().catch(() => null);
  assert.equal(avatarResponse.status, 200,
    `completed specialist avatar upload succeeds: ${JSON.stringify({ status: avatarResponse.status, payload: avatarPayload })}\n${logs}`);
  assert.equal(avatarPayload.data.private, false, 'specialist avatar uploads are public, not review-staged');
  assert.equal(avatarPayload.data.bucket, 'avatars');
  assert.ok(typeof avatarPayload.data.url === 'string' && avatarPayload.data.url.length > 0);
  const avatarPatchResponse = await request('/api/users/profile', sessionF.token, {
    method: 'PATCH', body: JSON.stringify({ avatarUrl: avatarPayload.data.url }),
  });
  const avatarPatchPayload = await avatarPatchResponse.json().catch(() => null);
  assert.equal(avatarPatchResponse.status, 200,
    `specialist can publish avatarUrl immediately: ${JSON.stringify({ status: avatarPatchResponse.status, payload: avatarPatchPayload })}\n${logs}`);
  assert.equal(avatarPatchPayload.success, true);
  assert.equal((await admin.query('SELECT avatar_url FROM users WHERE id=$1', [userF])).rows[0].avatar_url,
    avatarPayload.data.url, 'users.avatarUrl persists the published specialist photo');
  const avatarPhotoResponse = await request('/api/specialists/me/personnel-photo', sessionF.token, {
    method: 'POST', body: JSON.stringify({ fileUrl: avatarPayload.data.url, photoKind: 'profile' }),
  });
  const avatarPhotoPayload = await avatarPhotoResponse.json().catch(() => null);
  assert.equal(avatarPhotoResponse.status, 201,
    `profile-kind photo binds approved immediately: ${JSON.stringify({ status: avatarPhotoResponse.status, payload: avatarPhotoPayload })}\n${logs}`);
  assert.equal(avatarPhotoPayload.data.status, 'approved');
  assert.equal(avatarPhotoPayload.data.fileUrl, avatarPayload.data.url);

  // Clients use the same public avatars lane (folder=avatar is an ordinary
  // public avatar folder for every role now).
  const clientAvatarForm = new FormData();
  clientAvatarForm.append('folder', 'avatar');
  clientAvatarForm.append('file', new Blob([personnelPhotoBytes], { type: 'image/jpeg' }), 'avatar.jpg');
  const clientAvatarResponse = await fetch(`${baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { cookie: `karixo_session=${sessionCustomer.token}`, origin: baseUrl },
    body: clientAvatarForm,
  });
  const clientAvatarPayload = await clientAvatarResponse.json().catch(() => null);
  assert.equal(clientAvatarResponse.status, 200,
    `client avatar upload succeeds publicly: ${JSON.stringify({ status: clientAvatarResponse.status, payload: clientAvatarPayload })}\n${logs}`);
  assert.equal(clientAvatarPayload.data.private, false);
  assert.equal(clientAvatarPayload.data.bucket, 'avatars');

  const trustResponse = await request('/api/specialists/me/trust', sessionF.token);
  const trustPayload = await trustResponse.json();
  assert.equal(trustResponse.status, 200,
    `a completed specialist can load private trust state under owner-bound RLS: ${JSON.stringify(trustPayload)}\n${logs}`);
  assert.notEqual(trustPayload.data.identityDocuments.nationalCard, 'pending',
    'another completed specialist cannot see the onboarding applicant’s private verification status');
  const capabilitiesResponse = await request('/api/specialists/me/capabilities', sessionE.token);
  const capabilitiesPayload = await capabilitiesResponse.json();
  assert.equal(capabilitiesResponse.status, 200,
    `the capability dashboard resolves its caller-owned context under RLS: ${JSON.stringify(capabilitiesPayload)}\n${logs}`);
  assert.ok(Array.isArray(capabilitiesPayload.data.capabilities));

  onboardingResponse = await request(endpoint, sessionE.token, {
    method: 'DELETE', body: JSON.stringify({ serviceId: service }),
  });
  onboardingPayload = await onboardingResponse.json();
  assert.equal(onboardingResponse.status, 403,
    'deletion is not part of the onboarding service allowlist and cannot remove the required primary claim');
  assert.equal(onboardingPayload.error, 'ONBOARDING_REQUIRED');
  assert.equal(await resolveSpecialistOnboardingComplete(userE), false,
    'the required service remains selected while identity is pending');
  assert.equal(await resolveSpecialistOnboardingPath(userE), '/specialist/verification');
  assert.deepEqual((await admin.query(`SELECT s.is_active AS claim_active,c.is_active AS config_active,q.status
    FROM public.specialist_services s JOIN public.service_booking_configs c
      ON c.specialist_id=s.specialist_id AND c.service_id=s.service_id
      JOIN public.specialist_service_qualifications q ON q.specialist_id=s.specialist_id AND q.service_id=s.service_id
    WHERE s.specialist_id=$1 AND s.service_id=$2`, [profileE, service])).rows[0],
    { claim_active: true, config_active: true, status: 'review_required' },
    'a rejected delete leaves the primary service, delivery configuration, and qualification history unchanged');

  response = await request(endpoint, sessionA.token, { method: 'POST', body: JSON.stringify(body(true, 1200)) });
  payload = await response.json();
  assert.equal(response.status, 200, `owner HTTP insert failed (${response.status}): ${JSON.stringify(payload)}\n${logs}`);
  assert.equal(payload.success, true);
  assert.equal(payload.data.serviceId, service);
  const firstConfigId = payload.data.id;

  const firstState = await admin.query(`SELECT c.id,c.specialist_id,c.price_override,c.is_active,s.is_active AS claim_active,
      q.status AS qualification_status
    FROM public.service_booking_configs c
    JOIN public.specialist_services s ON s.specialist_id=c.specialist_id AND s.service_id=c.service_id
    JOIN public.specialist_service_qualifications q ON q.specialist_id=c.specialist_id AND q.service_id=c.service_id
    WHERE c.specialist_id=$1 AND c.service_id=$2`, [profileA, service]);
  assert.equal(firstState.rowCount, 1, 'HTTP POST creates exactly one owner configuration');
  assert.equal(firstState.rows[0].price_override, '1200.00');
  assert.equal(firstState.rows[0].claim_active, true);
  assert.equal(firstState.rows[0].qualification_status, 'review_required');

  const secondServiceResponse = await request(endpoint, sessionA.token, {
    method: 'POST', body: JSON.stringify({ ...body(true, 1700), serviceId: backupService }),
  });
  const secondServicePayload = await secondServiceResponse.json();
  assert.equal(secondServiceResponse.status, 200,
    `changing the primary service also saves its delivery settings: ${JSON.stringify(secondServicePayload)}\n${logs}`);
  const secondConfigId = secondServicePayload.data.id;
  assert.notEqual(secondConfigId, firstConfigId);
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.service_booking_configs WHERE specialist_id=$1`,
    [profileA])).rows[0].count, 2, 'the retired configuration row is retained as history');
  const switchedServices = await admin.query(`SELECT ss.service_id,ss.is_active AS claim_active,
      config.is_active AS config_active
    FROM public.specialist_services ss
    LEFT JOIN public.service_booking_configs config
      ON config.specialist_id=ss.specialist_id AND config.service_id=ss.service_id
    WHERE ss.specialist_id=$1`, [profileA]);
  assert.equal(switchedServices.rows.filter(row => row.claim_active).length, 1,
    'a delivery-config write cannot activate multiple primary service claims');
  assert.equal(switchedServices.rows.find(row => row.service_id === service)?.claim_active, false);
  assert.equal(switchedServices.rows.find(row => row.service_id === service)?.config_active, false);
  assert.equal(switchedServices.rows.find(row => row.service_id === backupService)?.claim_active, true);
  assert.equal(switchedServices.rows.find(row => row.service_id === backupService)?.config_active, true);

  // Simultaneous retries must converge on the same unique config and claim.
  const raceResponses = await Promise.all([
    request(endpoint, sessionA.token, { method: 'POST', body: JSON.stringify(body(true, 1200)) }),
    request(endpoint, sessionA.token, { method: 'POST', body: JSON.stringify(body(true, 1200)) }),
  ]);
  const racePayloads = await Promise.all(raceResponses.map((item) => item.json()));
  assert.ok(raceResponses.every((item) => item.status === 200), 'both concurrent owner retries succeed');
  assert.ok(racePayloads.every((item) => item.data.id === firstConfigId),
    'concurrent upserts return one stable config identity');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.service_booking_configs
    WHERE specialist_id=$1 AND service_id=$2`, [profileA, service])).rows[0].count, 1,
  'concurrent retries never duplicate the owner configuration');

  // A separate valid session for the same user sees the persisted owner row.
  response = await request(endpoint, sessionAReauth.token);
  payload = await response.json();
  assert.equal(response.status, 200, `owner HTTP retrieval failed: ${JSON.stringify(payload)}\n${logs}`);
  assert.equal(payload.data.primaryService.serviceId, service);
  assert.equal(payload.data.activeServiceCount, 1);
  assert.equal(payload.data.configs.length, 1,
    'only the current primary service configuration is returned for editing');
  assert.ok(payload.data.configs.some(config => config.id === firstConfigId && config.priceOverride === 1200));
  assert.ok(!payload.data.configs.some(config => config.id === secondConfigId),
    'the retired service configuration is not presented as a second editable offer');
  assert.ok(payload.data.offered.some(item => item.serviceId === service && item.isActive));


  // PUT is the same update contract as POST and must edit in place, not create a
  // duplicate. Disabling the offer retires delivery availability but preserves
  // the one mandatory primary-service selection.
  response = await request(endpoint, sessionA.token, { method: 'PUT', body: JSON.stringify(body(false, 2400)) });
  payload = await response.json();
  assert.equal(response.status, 200, `owner HTTP update failed: ${JSON.stringify(payload)}\n${logs}`);
  assert.equal(payload.data.id, firstConfigId, 'update preserves config identity');
  const updatedState = await admin.query(`SELECT c.price_override,c.is_active,s.is_active AS claim_active
    FROM public.service_booking_configs c JOIN public.specialist_services s
      ON s.specialist_id=c.specialist_id AND s.service_id=c.service_id
    WHERE c.specialist_id=$1 AND c.service_id=$2`, [profileA, service]);
  assert.equal(updatedState.rowCount, 1);
  assert.equal(updatedState.rows[0].price_override, '2400.00');
  assert.equal(updatedState.rows[0].is_active, false);
  assert.equal(updatedState.rows[0].claim_active, true, 'disabling delivery settings does not remove the required primary service');

  response = await request(endpoint, sessionA.token, { method: 'POST', body: JSON.stringify(body(true, 2600)) });
  payload = await response.json();
  assert.equal(response.status, 200, `owner HTTP reactivation failed: ${JSON.stringify(payload)}\n${logs}`);
  const reactivated = await admin.query(`SELECT c.is_active,s.is_active AS claim_active
    FROM public.service_booking_configs c JOIN public.specialist_services s
      ON s.specialist_id=c.specialist_id AND s.service_id=c.service_id
    WHERE c.specialist_id=$1 AND c.service_id=$2`, [profileA, service]);
  assert.equal(reactivated.rows[0].is_active, true);
  assert.equal(reactivated.rows[0].claim_active, true, 'reactivating the service restores its claim');

  // A second real authenticated caller cannot read or mutate the first owner's
  // row. A forged specialistId is ignored; any accepted write belongs to the
  // session-bound second specialist.
  response = await request(endpoint, sessionB.token);
  payload = await response.json();
  assert.equal(response.status, 200, `second specialist retrieval failed: ${JSON.stringify(payload)}\n${logs}`);
  assert.ok(!payload.data.configs.some(config => config.id === firstConfigId));
  response = await request(endpoint, sessionB.token, {
    method: 'POST', body: JSON.stringify({ ...body(true, 1800), specialistId: profileA }),
  });
  payload = await response.json();
  assert.equal(response.status, 200, `second specialist HTTP insert failed: ${JSON.stringify(payload)}\n${logs}`);
  assert.notEqual(payload.data.id, firstConfigId);
  assert.equal((await admin.query(`SELECT specialist_id FROM public.service_booking_configs WHERE id=$1`, [firstConfigId])).rows[0].specialist_id, profileA);
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.service_booking_configs WHERE specialist_id=$1 AND service_id=$2`, [profileB, service])).rows[0].count, 1);

  response = await request(endpoint, sessionB.token, {
    method: 'DELETE', body: JSON.stringify({ serviceId: service, specialistId: profileA }),
  });
  payload = await response.json();
  assert.equal(response.status, 403,
    'primary-service deletion is not in the onboarding allowlist before photo approval');
  assert.equal(payload.error, 'ONBOARDING_REQUIRED');
  const unchangedOwnerRows = await admin.query(`SELECT c.is_active AS config_active,s.is_active AS claim_active
    FROM public.service_booking_configs c JOIN public.specialist_services s
      ON s.specialist_id=c.specialist_id AND s.service_id=c.service_id
    WHERE c.specialist_id=ANY($1::text[]) AND c.service_id=$2 ORDER BY c.specialist_id`, [[profileA, profileB], service]);
  assert.deepEqual(unchangedOwnerRows.rows, [
    { config_active: true, claim_active: true },
    { config_active: true, claim_active: true },
  ], 'a rejected delete changes neither the caller’s service nor another specialist’s service');
  response = await request(endpoint, sessionB.token);
  payload = await response.json();
  assert.equal(payload.data.configs.find(config => config.serviceId === service)?.isActive, true,
    'the current primary service remains configured after a rejected delete');

  assert.equal(await resolveSpecialistOnboardingComplete(userA), false,
    'active service settings and live identity still require an administrator-approved photo');
  assert.equal(await resolveSpecialistOnboardingPath(userA), '/specialist/verification');
  const completedPhotoA = await completePersonnelPhotoOnboarding(sessionA, userA, profileA, 'http-service-owner', phones[0]);
  assert.equal(await resolveSpecialistOnboardingComplete(userA), true);
  assert.equal(await resolveSpecialistOnboardingPath(userA), '/specialist/dashboard');

  const qualificationResponse = await request(qualificationEndpoint, sessionA.token);
  const qualificationPayload = await qualificationResponse.json();
  assert.equal(qualificationResponse.status, 200,
    `qualification data unlocks only after canonical onboarding facts complete: ${JSON.stringify(qualificationPayload)}\n${logs}`);
  const registeredQualification = qualificationPayload.data.services.find(item => item.serviceId === service);
  assert.equal(registeredQualification.serviceRegistration.configured, true);
  assert.deepEqual(registeredQualification.serviceRegistration.deliveryModes, ['online']);
  assert.equal(registeredQualification.eligibilityCode, 'QUALIFICATION_REQUIRED',
    'valid delivery registration opens qualification evaluation, not approval');

  await completePersonnelPhotoOnboarding(sessionB, userB, profileB, 'http-service-other', phones[1]);
  assert.equal(await resolveSpecialistOnboardingComplete(userB), true,
    'the second specialist completes their own service, live identity, and photo-review facts');
  assert.equal(await resolveSpecialistOnboardingPath(userB), '/specialist/dashboard');

  const deletionAfterOnboarding = await request(endpoint, sessionB.token, {
    method: 'DELETE', body: JSON.stringify({ serviceId: service, specialistId: profileA }),
  });
  const deletionPayload = await deletionAfterOnboarding.json();
  assert.equal(deletionAfterOnboarding.status, 409,
    `the service handler still prevents removing a required primary after onboarding: ${JSON.stringify(deletionPayload)}\n${logs}`);
  assert.equal(deletionPayload.error, 'PRIMARY_SERVICE_REQUIRED');

  privateCardFixtureId = crypto.randomUUID();
  await admin.query(`INSERT INTO public.specialist_bank_cards
    (id,specialist_id,bank_name,card_holder_name,masked_pan,pan_hash,iban,verification_status,is_default)
    VALUES ($1,$2,'HTTP fixture bank','Fixture specialist','**** **** **** 1234',$3,'IR000000000000000000000000','pending',true)`,
  [privateCardFixtureId, profileA, randomBytes(32).toString('hex')]);
  const ownCardsResponse = await request('/api/specialists/me/cards', sessionA.token);
  const ownCardsPayload = await ownCardsResponse.json();
  assert.equal(ownCardsResponse.status, 200);
  assert.equal(ownCardsPayload.data.length, 1);
  assert.equal(ownCardsPayload.data[0].id, privateCardFixtureId,
    'the private card reader binds the runtime query to the completed specialist owner');
  const unrelatedCardsResponse = await request('/api/specialists/me/cards', sessionB.token);
  const unrelatedCardsPayload = await unrelatedCardsResponse.json();
  assert.equal(unrelatedCardsResponse.status, 200);
  assert.ok(!unrelatedCardsPayload.data.some((card) => card.id === privateCardFixtureId),
    'a different completed specialist cannot read the fixture IBAN or card metadata');

  const ownerPhotoFile = await request(completedPhotoA.fileUrl, sessionA.token);
  assert.equal(ownerPhotoFile.status, 200, 'the photo owner can retrieve their private stored image');
  const unrelatedPhotoFile = await request(completedPhotoA.fileUrl, sessionB.token);
  assert.equal(unrelatedPhotoFile.status, 403, 'another completed specialist cannot retrieve the private photo');

  const unrelatedMarketplaceInvoice = await request('/api/specialists/me/commission-invoices', sessionB.token, {
    method: 'POST', body: JSON.stringify({ contractId: marketplaceCommissionContractId }),
  });
  assert.equal(unrelatedMarketplaceInvoice.status, 404,
    'an unrelated but fully onboarded specialist still cannot claim another participant contract');

  // Real authenticated HTTP coverage for amount proposal and bilateral
  // decisions. In particular, GET/participant preflight uses direct `db`
  // queries inside withCallerUser; under this least-privilege runtime role it
  // succeeds only when the ambient verified session is bound by the pool's
  // transaction-scoped RLS adapter.
  const amountPath = `/api/contracts/${encodeURIComponent(amountApiContractId)}/amount-versions`;
  const decisionPath = (versionId) => `${amountPath}/${encodeURIComponent(versionId)}/decision`;
  let amountResponse = await request(amountPath, sessionCustomer.token);
  let amountPayload = await amountResponse.json();
  assert.equal(amountResponse.status, 200,
    `customer can read their amount history through the RLS-bound direct-query preflight: ${JSON.stringify(amountPayload)}\n${logs}`);
  const amountCacheControl = amountResponse.headers.get('cache-control')?.toLowerCase() ?? '';
  assert.ok(amountCacheControl.includes('private') && amountCacheControl.includes('no-store'),
    `amount history must remain private and uncached (got: ${amountCacheControl})`);
  assert.equal(amountPayload.data.length, 1);
  assert.equal(amountPayload.data[0].revision, 1);
  assert.equal(amountPayload.data[0].status, 'pending');

  amountResponse = await request(amountPath, sessionA.token);
  amountPayload = await amountResponse.json();
  assert.equal(amountResponse.status, 200, 'the linked specialist can read the same amount history');
  assert.equal(amountPayload.data[0].contractId, amountApiContractId);
  amountResponse = await request(amountPath, sessionB.token);
  assert.equal(amountResponse.status, 404, 'an unrelated specialist cannot read or enumerate a contract amount history');
  amountResponse = await fetch(`${baseUrl}${amountPath}`);
  assert.equal(amountResponse.status, 401, 'amount history requires the signed-in session');

  const estimateProposal = {
    pricingModel: 'estimate', amountKind: 'estimate', amountMinor: '110000', budgetCapMinor: '120000',
    currency: 'TOMAN', serviceOutcome: 'planned', visitFeeMinor: '0',
    visitFeeTreatment: 'included', pricingDetails: { source: 'authenticated-http-regression' },
  };
  amountResponse = await request(amountPath, sessionB.token, {
    method: 'POST', body: JSON.stringify(estimateProposal),
  });
  assert.equal(amountResponse.status, 404, 'an unrelated specialist cannot propose an amount for another contract');

  const finalProposal = {
    pricingModel: 'fixed', amountKind: 'final', amountMinor: '75000', currency: 'TOMAN',
    serviceOutcome: 'completed', visitFeeMinor: '0', visitFeeTreatment: 'included', pricingDetails: {},
  };
  amountResponse = await request(amountPath, sessionCustomer.token, {
    method: 'POST', body: JSON.stringify(finalProposal),
  });
  amountPayload = await amountResponse.json();
  assert.equal(amountResponse.status, 409, 'a final amount is refused until the booking workflow records completion');
  assert.equal(amountPayload.error, 'SERVICE_NOT_COMPLETED');
  amountResponse = await request(amountPath, sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ ...estimateProposal, amountMinor: '1.5' }),
  });
  assert.equal(amountResponse.status, 400, 'fractional Toman values are rejected before persistence');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.contract_amount_versions WHERE contract_id=$1`,
    [amountApiContractId])).rows[0].count, 1, 'invalid and premature requests do not mutate amount history');

  amountResponse = await request(amountPath, sessionCustomer.token, {
    method: 'POST', body: JSON.stringify(estimateProposal),
  });
  amountPayload = await amountResponse.json();
  assert.equal(amountResponse.status, 201, `valid amount estimate is created: ${JSON.stringify(amountPayload)}\n${logs}`);
  assert.equal(amountPayload.data.revision, 2);
  const supersededEstimate = await admin.query(`SELECT status,superseded_by_revision FROM public.contract_amount_versions
    WHERE contract_id=$1 AND revision=1`, [amountApiContractId]);
  assert.deepEqual(supersededEstimate.rows[0], { status: 'superseded', superseded_by_revision: 2 },
    'the HTTP proposal supersedes the prior pending estimate atomically');

  await admin.query(`UPDATE public.bookings SET status='completed',completed_at=now(),updated_at=now() WHERE id=$1`,
    [amountApiBookingId]);
  amountResponse = await request(amountPath, sessionCustomer.token, {
    method: 'POST', body: JSON.stringify(finalProposal),
  });
  amountPayload = await amountResponse.json();
  assert.equal(amountResponse.status, 201,
    `final amount is accepted only after workflow completion: ${JSON.stringify(amountPayload)}\n${logs}`);
  const finalVersionId = amountPayload.data.id;
  assert.equal(amountPayload.data.revision, 3);
  assert.equal(amountPayload.data.amountMinor, '75000');

  amountResponse = await request(decisionPath(finalVersionId), sessionB.token, {
    method: 'POST', body: JSON.stringify({ decision: 'approve' }),
  });
  assert.equal(amountResponse.status, 404, 'an unrelated specialist cannot approve a participant amount');
  amountResponse = await request(decisionPath(finalVersionId), sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ decision: 'not-a-decision' }),
  });
  assert.equal(amountResponse.status, 400, 'unsupported decisions fail validation without changing the amount');

  // Two retries by the customer serialize on the contract lock: exactly one
  // writes the first approval and the replay is explicitly identified as
  // idempotent. The specialist's repeated approval after finalization must also
  // report idempotency, not merely return another nominal success.
  const customerApprovals = await Promise.all([sessionCustomer, sessionCustomer].map(async (session) => {
    const res = await request(decisionPath(finalVersionId), session.token, {
      method: 'POST', body: JSON.stringify({ decision: 'approve' }),
    });
    return { status: res.status, payload: await res.json() };
  }));
  assert.ok(customerApprovals.every((item) => item.status === 200));
  assert.deepEqual(customerApprovals.map((item) => item.payload.idempotent).sort(), [false, true],
    'duplicate first-party approvals are serialized and idempotent');
  let finalDecisionResponse = await request(decisionPath(finalVersionId), sessionA.token, {
    method: 'POST', body: JSON.stringify({ decision: 'approve' }),
  });
  let finalDecisionPayload = await finalDecisionResponse.json();
  assert.equal(finalDecisionResponse.status, 200);
  assert.equal(finalDecisionPayload.data.status, 'approved');
  assert.equal(finalDecisionPayload.idempotent, false);
  finalDecisionResponse = await request(decisionPath(finalVersionId), sessionA.token, {
    method: 'POST', body: JSON.stringify({ decision: 'approve' }),
  });
  finalDecisionPayload = await finalDecisionResponse.json();
  assert.equal(finalDecisionResponse.status, 200);
  assert.equal(finalDecisionPayload.idempotent, true,
    'replaying an approval of an already-approved version is reported as idempotent');
  const approvedVersion = await admin.query(`SELECT status,customer_approved_at IS NOT NULL AS customer_approved,
      specialist_approved_at IS NOT NULL AS specialist_approved
    FROM public.contract_amount_versions WHERE id=$1`, [finalVersionId]);
  assert.deepEqual(approvedVersion.rows[0], {
    status: 'approved', customer_approved: true, specialist_approved: true,
  }, 'only the two authenticated participants can create the approved state');

  // Rejection and dispute remain terminal for that proposal, require an
  // auditable reason, and block subsequent proposals while the dispute is open.
  amountResponse = await request(amountPath, sessionA.token, {
    method: 'POST', body: JSON.stringify({ ...estimateProposal, amountMinor: '30000', pricingDetails: { source: 'specialist-revision' } }),
  });
  amountPayload = await amountResponse.json();
  assert.equal(amountResponse.status, 201);
  const rejectedVersionId = amountPayload.data.id;
  let decisionResponse = await request(decisionPath(rejectedVersionId), sessionA.token, {
    method: 'POST', body: JSON.stringify({ decision: 'reject', reason: 'Specialist does not accept this proposed estimate' }),
  });
  let decisionPayload = await decisionResponse.json();
  assert.equal(decisionResponse.status, 200);
  assert.equal(decisionPayload.data.status, 'rejected');
  assert.equal(decisionPayload.data.decisionReason, 'Specialist does not accept this proposed estimate');

  amountResponse = await request(amountPath, sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ ...estimateProposal, amountMinor: '35000', pricingDetails: { source: 'customer-revision' } }),
  });
  amountPayload = await amountResponse.json();
  assert.equal(amountResponse.status, 201);
  const disputedVersionId = amountPayload.data.id;
  decisionResponse = await request(decisionPath(disputedVersionId), sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ decision: 'dispute', reason: 'The final scope and price remain disputed' }),
  });
  decisionPayload = await decisionResponse.json();
  assert.equal(decisionResponse.status, 200);
  assert.equal(decisionPayload.data.status, 'disputed');
  amountResponse = await request(amountPath, sessionA.token, {
    method: 'POST', body: JSON.stringify(estimateProposal),
  });
  amountPayload = await amountResponse.json();
  assert.equal(amountResponse.status, 409);
  assert.equal(amountPayload.error, 'DISPUTE_REVIEW_REQUIRED');
  const httpAmountHistory = await admin.query(`SELECT revision,status,decision_by,decision_reason,superseded_by_revision
    FROM public.contract_amount_versions WHERE contract_id=$1 ORDER BY revision`, [amountApiContractId]);
  assert.deepEqual(httpAmountHistory.rows.map(({ revision, status }) => [revision, status]), [
    [1, 'superseded'], [2, 'superseded'], [3, 'approved'], [4, 'rejected'], [5, 'disputed'],
  ], 'HTTP proposal/approval/reject/dispute operations persist the expected immutable revision history');
  assert.equal(httpAmountHistory.rows[3].decision_by, userA);
  assert.equal(httpAmountHistory.rows[4].decision_by, customerUser);

  // A separate direct booking proves the full completion/confirmation path
  // over HTTP before a final amount can be agreed and invoiced. Use the staff
  // override permitted by the booking state machine for service execution; the
  // customer confirmation and both amount decisions still use their own signed
  // participant sessions.
  const commissionBookingPath = `/api/bookings/${encodeURIComponent(commissionBookingId)}`;
  let commissionBookingResponse = await request(commissionBookingPath, sessionAdmin.token, {
    method: 'PATCH', body: JSON.stringify({ action: 'start_service' }),
  });
  let commissionBookingPayload = await commissionBookingResponse.json();
  assert.equal(commissionBookingResponse.status, 200,
    `direct booking service start is persisted by the real booking route: ${JSON.stringify(commissionBookingPayload)}\n${logs}`);
  assert.equal(commissionBookingPayload.data.status, 'in_progress');
  commissionBookingResponse = await request(commissionBookingPath, sessionAdmin.token, {
    method: 'PATCH', body: JSON.stringify({ action: 'complete_service' }),
  });
  commissionBookingPayload = await commissionBookingResponse.json();
  assert.equal(commissionBookingResponse.status, 200,
    `direct booking completion is persisted by the real booking route: ${JSON.stringify(commissionBookingPayload)}\n${logs}`);
  assert.equal(commissionBookingPayload.data.status, 'waiting_confirmation');
  assert.ok((await admin.query(`SELECT completed_at FROM public.bookings WHERE id=$1`, [commissionBookingId])).rows[0].completed_at,
    'the HTTP completion records a server completion timestamp');
  commissionBookingResponse = await request(commissionBookingPath, sessionCustomer.token, {
    method: 'PATCH', body: JSON.stringify({ action: 'customer_confirm' }),
  });
  commissionBookingPayload = await commissionBookingResponse.json();
  assert.equal(commissionBookingResponse.status, 200,
    `direct booking customer confirmation uses the real owner route: ${JSON.stringify(commissionBookingPayload)}\n${logs}`);
  assert.equal(commissionBookingPayload.data.status, 'customer_confirmed');

  const commissionAmountPath = `/api/contracts/${encodeURIComponent(commissionContractId)}/amount-versions`;
  const commissionDecisionPath = (versionId) => `${commissionAmountPath}/${encodeURIComponent(versionId)}/decision`;
  let commissionAmountResponse = await request(commissionAmountPath, sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({
      pricingModel: 'fixed', amountKind: 'final', amountMinor: '42000', currency: 'TOMAN',
      serviceOutcome: 'completed', visitFeeMinor: '0', visitFeeTreatment: 'included',
      pricingDetails: { source: 'http-direct-booking-lifecycle' },
    }),
  });
  let commissionAmountPayload = await commissionAmountResponse.json();
  assert.equal(commissionAmountResponse.status, 201,
    `direct-booking final price follows HTTP completion/confirmation: ${JSON.stringify(commissionAmountPayload)}\n${logs}`);
  const directFinalVersionId = commissionAmountPayload.data.id;
  assert.equal(commissionAmountPayload.data.revision, 2, 'the final amount supersedes the original estimate revision');
  commissionAmountResponse = await request(commissionDecisionPath(directFinalVersionId), sessionCustomer.token, {
    method: 'POST', body: JSON.stringify({ decision: 'approve' }),
  });
  assert.equal(commissionAmountResponse.status, 200, 'customer approves through the authenticated decision endpoint');
  commissionAmountResponse = await request(commissionDecisionPath(directFinalVersionId), sessionA.token, {
    method: 'POST', body: JSON.stringify({ decision: 'approve' }),
  });
  commissionAmountPayload = await commissionAmountResponse.json();
  assert.equal(commissionAmountResponse.status, 200, 'the linked specialist supplies the second approval through HTTP');
  assert.equal(commissionAmountPayload.data.status, 'approved');

  let commissionInvoiceResponse = await request('/api/specialists/me/commission-invoices', sessionB.token, {
    method: 'POST', body: JSON.stringify({ contractId: commissionContractId }),
  });
  assert.equal(commissionInvoiceResponse.status, 404, 'an unrelated specialist cannot issue this contract invoice');
  commissionInvoiceResponse = await request('/api/specialists/me/commission-invoices', sessionA.token, {
    method: 'POST', body: JSON.stringify({ contractId: commissionContractId }),
  });
  let commissionInvoicePayload = await commissionInvoiceResponse.json();
  assert.equal(commissionInvoiceResponse.status, 201,
    `the specialist can issue the invoice only after the agreed completed amount: ${JSON.stringify(commissionInvoicePayload)}\n${logs}`);
  assert.equal(commissionInvoicePayload.data.contractId, commissionContractId);
  assert.equal(commissionInvoicePayload.data.serviceAmountMinor, '42000');
  assert.equal(commissionInvoicePayload.data.amountMinor, '2100', 'the invoice uses the frozen 5% specialist commission snapshot');
  assert.equal(commissionInvoicePayload.data.status, 'issued');
  commissionInvoiceResponse = await request('/api/specialists/me/commission-invoices', sessionA.token);
  commissionInvoicePayload = await commissionInvoiceResponse.json();
  assert.equal(commissionInvoiceResponse.status, 200);
  assert.ok(commissionInvoicePayload.data.some((invoice) => invoice.contractId === commissionContractId),
    'the issued invoice is visible to its specialist over HTTP');
  commissionInvoiceResponse = await request('/api/specialists/me/commission-invoices', sessionB.token);
  commissionInvoicePayload = await commissionInvoiceResponse.json();
  assert.equal(commissionInvoiceResponse.status, 200);
  assert.ok(!commissionInvoicePayload.data.some((invoice) => invoice.contractId === commissionContractId),
    'another specialist cannot enumerate the invoice');
  commissionInvoiceResponse = await request('/api/specialists/me/commission-invoices', sessionCustomer.token);
  assert.equal(commissionInvoiceResponse.status, 403, 'invoice lists are not exposed to customers');
  commissionInvoiceResponse = await request('/api/specialists/me/commission-invoices', sessionA.token, {
    method: 'POST', body: JSON.stringify({ contractId: commissionContractId }),
  });
  commissionInvoicePayload = await commissionInvoiceResponse.json();
  assert.equal(commissionInvoiceResponse.status, 200);
  assert.equal(commissionInvoicePayload.idempotent, true, 'invoice POST retries return the existing invoice without duplication');


  const benefitPolicyPath = '/api/admin/finance/first-contract-benefit';
  let benefitPolicyResponse = await request(benefitPolicyPath, sessionCustomer.token);
  assert.equal(benefitPolicyResponse.status, 403, 'customers cannot read Super Admin campaign administration');
  benefitPolicyResponse = await request(benefitPolicyPath, sessionAdminNoStepUp.token);
  const policyHistoryPayload = await benefitPolicyResponse.json();
  assert.equal(benefitPolicyResponse.status, 200, 'authorized finance staff can read the append-only policy history');
  assert.ok(policyHistoryPayload.data.some((row) => row.version === 1));
  const policyWithoutStepUp = await request(benefitPolicyPath, sessionAdminNoStepUp.token, {
    method: 'POST', body: JSON.stringify({
      name: 'Must not publish without fresh step-up', enabled: false,
      reason: 'HTTP regression for missing server-side step-up',
      effectiveFrom: new Date(Date.now() + 30 * 60_000).toISOString(),
    }),
  });
  assert.equal(policyWithoutStepUp.status, 403, 'policy publication refuses a session without fresh server-recorded step-up');
  assert.equal((await policyWithoutStepUp.json()).error, 'STEP_UP_REQUIRED');

  const policyName = `HTTP disposable policy ${suffix}`;
  const policyReason = 'HTTP regression verifies future append-only policy publication';
  const policyEffectiveFrom = new Date(Date.now() + 30 * 60_000);
  const freshStepUpBeforePublish = await runWithRlsUserIdentity({ kind: 'user', subject: userAdmin }, () =>
    freshSessionStepUp(userAdmin, hashToken(sessionAdmin.token)));
  assert.equal(freshStepUpBeforePublish?.method, 'totp',
    'the campaign mutation uses the exact same session with recent server-recorded step-up');
  benefitPolicyResponse = await request(benefitPolicyPath, sessionAdmin.token, {
    method: 'POST', body: JSON.stringify({
      name: policyName, enabled: false, reason: policyReason, effectiveFrom: policyEffectiveFrom.toISOString(),
    }),
  });
  const publishedPolicyPayload = await benefitPolicyResponse.json();
  assert.equal(benefitPolicyResponse.status, 201,
    `freshly stepped-up Super Admin publishes through the real route: ${JSON.stringify(publishedPolicyPayload)}\n${logs}`);
  assert.equal(publishedPolicyPayload.data.version, 3, 'publication appends to the existing policy history');
  const publishedPolicy = await admin.query(`SELECT version,name,enabled,effective_from,change_reason,created_by
    FROM public.first_contract_commission_policies WHERE version=$1`, [publishedPolicyPayload.data.version]);
  assert.equal(publishedPolicy.rowCount, 1);
  assert.deepEqual(publishedPolicy.rows[0], {
    version: 3, name: policyName, enabled: false, effective_from: policyEffectiveFrom,
    change_reason: policyReason, created_by: userAdmin,
  }, 'the API stores the exact auditable future version and verified actor');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.financial_audit_logs
    WHERE action='first_contract_commission_policy_published' AND entity_id='3' AND actor_id=$1`, [userAdmin])).rows[0].count,
    1, 'policy publication appends its financial audit record');

  reconciliationInvoiceId = invoiceA.invoice.id;
  await admin.query(`UPDATE public.commission_invoices
    SET issued_at=issued_at-interval '30 days',due_at=due_at-interval '30 days',
      grace_until=CASE WHEN grace_until IS NULL THEN NULL ELSE grace_until-interval '30 days' END
    WHERE id=$1`, [reconciliationInvoiceId]);
  const reconciliationResponse = await request('/api/admin/reconciliation', sessionAdmin.token, { method: 'POST' });
  const reconciliationPayload = await reconciliationResponse.json();
  assert.equal(reconciliationResponse.status, 200,
    `step-up-protected reconciliation runs under the staff RLS identity: ${JSON.stringify(reconciliationPayload)}\n${logs}`);
  assert.equal(reconciliationPayload.data.totalChecks, 10, 'reconciliation includes the commission-invoice due-date check');
  const invoiceFinding = reconciliationPayload.data.discrepancies.find((item) =>
    item.type === 'commission_invoice_past_due_review' && item.entityId === reconciliationInvoiceId);
  assert.ok(invoiceFinding, 'past-due issued commission invoice is visible to cross-user finance reconciliation');
  assert.equal(invoiceFinding.severity, 'high');
  assert.equal(invoiceFinding.metadata.amountMinor, '5000');
  assert.equal(invoiceFinding.metadata.status, 'issued');
  const recordedInvoiceFinding = await admin.query(`SELECT match_status FROM public.reconciliation_records WHERE karixo_ref=$1`,
    [`commission_invoice:${reconciliationInvoiceId}`]);
  assert.equal(recordedInvoiceFinding.rowCount, 1, 'the invoice finding is appended to the human-review audit trail');
  assert.equal(recordedInvoiceFinding.rows[0].match_status, 'commission_invoice_past_due_review');

  await assert.rejects(
    withRlsUserTransaction(db, { kind: 'user', subject: userA }, (tx) => tx.execute(sql`
      INSERT INTO public.specialist_services(specialist_id,service_id,is_active,subcategory_ids)
      VALUES (${profileD},${repairService},false,ARRAY[]::text[])
    `)),
    (error) => (error?.cause?.code ?? error?.code) === '42501',
    'the database must reject non-admin cross-specialist claim writes despite the admin mapping policy',
  );

  const legacyMappingResponse = await request(`/api/admin/catalog/unmapped/${unmappedSkillId}`, sessionAdmin.token, {
    method: 'PATCH', body: JSON.stringify({ action: 'map', serviceId: backupService, note: 'Keep legacy mapping secondary' }),
  });
  const legacyMappingPayload = await legacyMappingResponse.json();
  assert.equal(legacyMappingResponse.status, 200,
    `admin legacy mapping must preserve the one active primary: ${JSON.stringify(legacyMappingPayload)}\n${logs}`);
  assert.deepEqual(legacyMappingPayload.data, { isPrimary: false, isSelectable: true, hasActivePrimary: true });
  let mappedClaims = await admin.query(`SELECT service_id,is_active FROM public.specialist_services
    WHERE specialist_id=$1`, [profileD]);
  let claimState = new Map(mappedClaims.rows.map((row) => [row.service_id, row.is_active]));
  assert.equal(claimState.get(service), true);
  assert.equal(claimState.get(backupService), false);
  assert.equal([...claimState.values()].filter(Boolean).length, 1,
    'mapping another legacy skill never creates a second active primary');
  assert.equal((await admin.query(`SELECT is_active FROM public.service_booking_configs
    WHERE specialist_id=$1 AND service_id=$2`, [profileD, backupService])).rows[0].is_active, false,
    'a secondary legacy mapping cannot retain active delivery configuration');
  assert.equal((await admin.query(`SELECT count(*)::int AS count FROM public.specialist_service_qualifications
    WHERE specialist_id=$1 AND service_id=$2`, [profileD, backupService])).rows[0].count, 1,
    'legacy mapping and its derived qualification commit together');
  assert.equal((await admin.query(`SELECT status,mapped_service_id FROM public.specialist_skills_unmapped WHERE id=$1`,
    [unmappedSkillId])).rows[0].status, 'mapped');

  const inactiveMappingResponse = await request(`/api/admin/catalog/unmapped/${unmappedInactiveSkillId}`, sessionAdmin.token, {
    method: 'PATCH', body: JSON.stringify({ action: 'map', serviceId: inactiveService }),
  });
  const inactiveMappingPayload = await inactiveMappingResponse.json();
  assert.equal(inactiveMappingResponse.status, 200,
    `an active service under an inactive ancestor stays historical, not primary: ${JSON.stringify(inactiveMappingPayload)}\n${logs}`);
  assert.deepEqual(inactiveMappingPayload.data, { isPrimary: false, isSelectable: false, hasActivePrimary: true });
  mappedClaims = await admin.query(`SELECT service_id,is_active FROM public.specialist_services WHERE specialist_id=$1`, [profileD]);
  claimState = new Map(mappedClaims.rows.map((row) => [row.service_id, row.is_active]));
  assert.equal(claimState.get(service), true);
  assert.equal(claimState.get(inactiveService), false,
    'catalog ancestry, not only services.is_active, controls primary eligibility');
  assert.equal([...claimState.values()].filter(Boolean).length, 1);
  assert.equal((await admin.query(`SELECT is_active FROM public.service_booking_configs
    WHERE specialist_id=$1 AND service_id=$2`, [profileD, inactiveService])).rows[0].is_active, false);

  // These are isolated server-side session lifecycles, not a claim of a live SMS login.
  // Persisted onboarding facts survive revocation and a fresh authenticated session.
  const staleCompleteToken = sessionF.token;
  const completeLogout = await request('/api/auth/logout', staleCompleteToken, { method: 'POST' });
  assert.equal(completeLogout.status, 200, 'completed specialist can revoke the current session');
  assert.equal((await request('/api/auth/session', staleCompleteToken)).status, 401,
    'the revoked specialist session cannot be reused');
  sessionF = await createSession({ userId: userF, ip: '127.0.0.1', userAgent: 'completed-onboarding-reauth-test' });
  const completeSession = await request('/api/auth/session', sessionF.token);
  assert.equal(completeSession.status, 200);
  assert.equal((await completeSession.json()).data.user.id, userF);
  const completeAfterReauthResponse = await request('/api/specialists/me/onboarding', sessionF.token);
  const completeAfterReauth = await completeAfterReauthResponse.json();
  assert.equal(completeAfterReauthResponse.status, 200);
  assert.equal(completeAfterReauth.data.step, 'complete');
  assert.deepEqual(completeAfterReauth.data.completedSteps, ['services', 'identity', 'photo', 'complete']);
  const reauthenticatedFacts = await admin.query(`SELECT i.status AS identity_status,
      i.provider_source,i.shahkar_status,i.person_info_status,p.status AS photo_status
    FROM public.specialist_onboarding_identity i
    JOIN LATERAL (SELECT status FROM public.specialist_personnel_photos
      WHERE specialist_id=i.specialist_id ORDER BY submitted_at DESC,created_at DESC,id DESC LIMIT 1) p ON true
    WHERE i.specialist_id=$1`, [profileF]);
  assert.deepEqual(reauthenticatedFacts.rows[0], {
    identity_status: 'verified', provider_source: 'apiir-live', shahkar_status: 'verified',
    person_info_status: 'verified', photo_status: 'approved',
  }, 'verified identity and reviewer-approved photo remain persisted after logout');
  assert.equal(await resolveSpecialistOnboardingComplete(userF), true,
    'the fresh session resolves the same persisted activation facts in the authenticated DB context');
  assert.equal((await request('/api/specialists/me/cards', sessionF.token)).status, 200,
    'completed specialist retains protected-panel access after session renewal');
  const completeDashboard = await fetch(`${baseUrl}/specialist/dashboard`, {
    headers: { cookie: `karixo_session=${sessionF.token}`, accept: 'text/html' },
    redirect: 'manual',
  });
  assert.equal(completeDashboard.status, 200,
    `completed specialist can load the private dashboard after session renewal; location=${completeDashboard.headers.get('location')}\n${logs}`);
  assert.match(completeDashboard.url, /\/specialist\/dashboard$/);

  const staleIncompleteToken = sessionE.token;
  const incompleteLogout = await request('/api/auth/logout', staleIncompleteToken, { method: 'POST' });
  assert.equal(incompleteLogout.status, 200);
  assert.equal((await request('/api/auth/session', staleIncompleteToken)).status, 401);
  sessionE = await createSession({ userId: userE, ip: '127.0.0.1', userAgent: 'incomplete-onboarding-reauth-test' });
  const incompleteAfterReauthResponse = await request('/api/specialists/me/onboarding', sessionE.token);
  const incompleteAfterReauth = await incompleteAfterReauthResponse.json();
  assert.equal(incompleteAfterReauthResponse.status, 200);
  assert.equal(incompleteAfterReauth.data.step, 'identity');
  assert.deepEqual(incompleteAfterReauth.data.completedSteps, ['services']);
  assert.equal(await resolveSpecialistOnboardingPath(userE), '/specialist/verification');
  const lockedAfterReauthResponse = await request('/api/specialists/me/cards', sessionE.token);
  const lockedAfterReauth = await lockedAfterReauthResponse.json();
  assert.equal(lockedAfterReauthResponse.status, 403,
    'logout/re-auth does not bypass the incomplete specialist gate');
  assert.equal(lockedAfterReauth.error, 'ONBOARDING_REQUIRED');
  assert.equal(lockedAfterReauth.nextAction, '/specialist/verification');
  assert.equal((await request('/api/specialists/me/service-booking-configs', sessionE.token)).status, 200,
    'the onboarding repair surface remains available after re-authentication');

  // Simulate catalog retirement after an earlier valid claim. A valid admin
  // mapping retires the stale claim/config and safely becomes the new primary.
  await admin.query(`UPDATE public.categories SET is_active=false WHERE id=$1`, [subcategory]);
  const repairMappingResponse = await request(`/api/admin/catalog/unmapped/${unmappedRepairSkillId}`, sessionAdmin.token, {
    method: 'PATCH', body: JSON.stringify({ action: 'map', serviceId: repairService }),
  });
  const repairMappingPayload = await repairMappingResponse.json();
  assert.equal(repairMappingResponse.status, 200,
    `a valid mapping can replace a stale primary: ${JSON.stringify(repairMappingPayload)}\n${logs}`);
  assert.deepEqual(repairMappingPayload.data, { isPrimary: true, isSelectable: true, hasActivePrimary: true });
  mappedClaims = await admin.query(`SELECT service_id,is_active FROM public.specialist_services WHERE specialist_id=$1`, [profileD]);
  claimState = new Map(mappedClaims.rows.map((row) => [row.service_id, row.is_active]));
  assert.equal(claimState.get(service), false, 'a claim under a deactivated category is retired atomically');
  assert.equal(claimState.get(backupService), false);
  assert.equal(claimState.get(inactiveService), false);
  assert.equal(claimState.get(repairService), true);
  assert.equal([...claimState.values()].filter(Boolean).length, 1);
  assert.equal((await admin.query(`SELECT is_active FROM public.service_booking_configs
    WHERE specialist_id=$1 AND service_id=$2`, [profileD, backupService])).rows[0].is_active, false);
  assert.deepEqual((await admin.query(`SELECT skills FROM public.specialist_profiles WHERE id=$1`, [profileD])).rows[0].skills,
    [repairServiceName], 'the display cache is derived from the one active service claim after replacement');
  for (const mappedId of [unmappedSkillId, unmappedInactiveSkillId, unmappedRepairSkillId]) {
    assert.equal((await admin.query(`SELECT status FROM public.specialist_skills_unmapped WHERE id=$1`, [mappedId])).rows[0].status,
      'mapped', 'all admin resolutions retain their audit status');
  }

  console.log('Disposable PostgreSQL/RLS HTTP coverage: required single-primary selection with optional subcategories; private verification upload, full personnel-photo upload/preview/reject/resubmit/approve lifecycle, admin and owner private-file boundaries; onboarding state and access gate survive logout plus fresh isolated server sessions; legacy admin mapping preserving the primary, rejecting inactive ancestry, and replacing stale claims/configs; qualification boundaries; direct-booking and Marketplace completion/confirmation over HTTP; authenticated amount proposal and bilateral approval; first-contract redemption/exemption and commission-invoice issuance/list/idempotency with participant isolation; mock-only Marketplace capture; request-transition and booking PATCH boundaries (server-owned actions, pending-payment and cancellation races, atomic request/escrow completion, CAS race); staff TOTP step-up and RLS-bound reconciliation.');
} finally {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => server.once('exit', resolve)),
      delay(10000).then(() => { if (server.exitCode === null) server.kill('SIGKILL'); }),
    ]);
  }
  if (appPool) await appPool.end().catch(() => {});
  if (reconciliationInvoiceId) {
    await admin.query('DELETE FROM public.reconciliation_records WHERE karixo_ref=$1', [`commission_invoice:${reconciliationInvoiceId}`]).catch(() => {});
    await admin.query('DELETE FROM public.commission_invoices WHERE id=$1', [reconciliationInvoiceId]).catch(() => {});
  }
  await admin.query('DELETE FROM public.commission_invoices WHERE contract_id IN (SELECT id FROM public.service_contracts WHERE booking_id=$1)', [directBookingId]).catch(() => {});
  await admin.query(`DELETE FROM public.contract_amount_versions WHERE contract_id IN
    (SELECT id FROM public.service_contracts WHERE booking_id=$1)`, [directBookingId]).catch(() => {});
  await admin.query('DELETE FROM public.service_contracts WHERE booking_id=$1', [directBookingId]).catch(() => {});
  await admin.query('DELETE FROM public.bookings WHERE id=$1', [directBookingId]).catch(() => {});
  if (privateCardFixtureId) await admin.query('DELETE FROM public.specialist_bank_cards WHERE id=$1', [privateCardFixtureId]).catch(() => {});
  await admin.query('DELETE FROM public.specialist_personnel_photos WHERE specialist_id=ANY($1::text[])',
    [[profileA, profileB, profileF]]).catch(() => {});
  await admin.query(`DELETE FROM public.stored_files WHERE owner_user_id=ANY($1::text[]) AND lower(folder)='personnel-photo'`,
    [[userA, userB, userF]]).catch(() => {});
  await admin.query('DELETE FROM public.users WHERE id=ANY($1::text[])', [[userA, userB, userC, userD, userE, userF, userAdmin, customerUser]]).catch(() => {});
  await admin.query('DELETE FROM public.categories WHERE id=$1', [deepCategory]).catch(() => {});
  await admin.query('DELETE FROM public.categories WHERE id=$1', [serviceGroup]).catch(() => {});
  await admin.query('DELETE FROM public.categories WHERE id=$1', [inactiveGroup]).catch(() => {});
  await admin.query('DELETE FROM public.categories WHERE id=$1', [subcategory]).catch(() => {});
  await admin.query('DELETE FROM public.categories WHERE id=$1', [repairSubcategory]).catch(() => {});
  await admin.query('DELETE FROM public.categories WHERE id=$1', [repairCategory]).catch(() => {});
  await admin.query('DELETE FROM public.categories WHERE id=$1', [category]).catch(() => {});
  await admin.end();
  if (storageRoot) await rm(storageRoot, { recursive: true, force: true });
}
