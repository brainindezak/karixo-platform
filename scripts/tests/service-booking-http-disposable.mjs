#!/usr/bin/env node
// End-to-end service configuration test against a real Next HTTP server and the
// least-privilege karixo_runtime PostgreSQL role. The caller/session is created
// through the production signed-session path; only fixture setup/inspection uses
// the isolated test admin connection.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';

const adminUrl = process.env.KARIXO_RLS_TEST_ADMIN_DATABASE_URL;
const runtimeUrl = process.env.KARIXO_RLS_TEST_RUNTIME_DATABASE_URL;
const secret = process.env.KARIXO_RLS_TEST_SECRET;
assert.ok(adminUrl && runtimeUrl && /^[a-f0-9]{64}$/i.test(secret ?? ''), 'isolated RLS fixture inputs required');

const admin = new pg.Client({ connectionString: adminUrl });
await admin.connect();
const suffix = crypto.randomUUID();
const userA = `http-service-owner-${suffix}`;
  const userB = `http-service-other-${suffix}`;
  const userC = `http-marketplace-specialist-${suffix}`;
  const userD = `http-nonqualifying-specialist-${suffix}`;
  const userAdmin = `http-benefit-admin-${suffix}`;
  const customerUser = `http-booking-client-${suffix}`;
const clientProfile = `http-booking-client-profile-${suffix}`;
  const directBookingId = `bk_direct_${suffix.replaceAll('-', '')}`;
  const secondDirectBookingId = `bk_direct_second_${suffix.replaceAll('-', '')}`;
  const raceBookingA = `bk_race_a_${suffix.replaceAll('-', '')}`;
  const raceBookingB = `bk_race_b_${suffix.replaceAll('-', '')}`;
  const cancelledBooking = `bk_cancel_${suffix.replaceAll('-', '')}`;
  const pendingApprovalBooking = `bk_pending_approval_${suffix.replaceAll('-', '')}`;
  const rejectedBooking = `bk_rejected_${suffix.replaceAll('-', '')}`;
  const lockRaceBooking = `bk_lock_race_${suffix.replaceAll('-', '')}`;
const profileA = `http-service-profile-${suffix}`;
const profileB = `http-service-profile-${suffix}-b`;
const profileC = `http-marketplace-profile-${suffix}`;
const profileD = `http-nonqualifying-profile-${suffix}`;
const marketplaceRequestId = `req_market_${suffix.replaceAll('-', '')}`;
const marketplaceOfferId = `offer_market_${suffix.replaceAll('-', '')}`;
const category = `http-service-category-${suffix}`;
const service = `svc_http_${suffix.replaceAll('-', '')}`;
const slug = `http-service-${suffix}`;
const backupService = `svc_http_keep_${suffix.replaceAll('-', '')}`;
const backupSlug = `http-service-keep-${suffix}`;
const phones = [`09${String(Date.now()).slice(-9)}`, `08${String(Date.now() + 1).slice(-9)}`, `07${String(Date.now() + 2).slice(-9)}`, `06${String(Date.now() + 3).slice(-9)}`, `09${String(Date.now() + 4).slice(-9)}`, `09${String(Date.now() + 5).slice(-9)}`];
let server;
let sessionA;
let sessionAReauth;
let sessionB;
let appPool;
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
  await admin.query(`INSERT INTO public.client_profiles(id,user_id) VALUES ($1,$2)`, [clientProfile, customerUser]);
  await admin.query(`INSERT INTO public.specialist_profiles(id,user_id,verification_status,is_available)
    VALUES ($1,$2,'approved',true),($3,$4,'approved',true),($5,$6,'approved',true),($7,$8,'approved',true)`, [profileA, userA, profileB, userB, profileC, userC, profileD, userD]);
  await admin.query(`INSERT INTO public.categories(id,name,slug,is_active)
    VALUES ($1,'HTTP service fixture',$2,true)`, [category, category]);
  await admin.query(`INSERT INTO public.services(id,category_id,name,slug,min_price,is_active)
    VALUES ($1,$2,'HTTP service fixture',$3,100,true),
      ($4,$2,'HTTP service continuity fixture',$5,100,true)`, [service, category, slug, backupService, backupSlug]);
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
  // Keep a second active service so disabling this fixture's booking config
  // does not turn the account back into an onboarding-only specialist mid-test.
  await admin.query(`INSERT INTO public.specialist_services(specialist_id,service_id,is_active)
    VALUES ($1,$2,true),($1,$3,true),($4,$3,true)`, [profileA, service, backupService, profileB]);

  process.env.DATABASE_URL = runtimeUrl;
  process.env.DATABASE_SSL = 'disable';
  process.env.DATABASE_RLS_CONTEXT_ENABLED = 'true';
  process.env.DATABASE_RLS_CONTEXT_SECRET = secret;
  process.env.NODE_ENV = 'test';
  const [{ createSession }, { pool, db }, { withRlsUserTransaction }, { createContractFromAcceptance, createContractForDirectBooking },
    { issueCommissionInvoice }, { commissionInvoices, contractAmountVersions, contractFirstCommissionSnapshots, firstContractCommissionPolicies, specialistFirstCommissionRedemptions }, { eq, sql }] = await Promise.all([
    import('../../src/app/api/_lib/session-manager.ts'),
    import('../../src/db/index.ts'),
    import('../../src/db/rls-identity.ts'),
    import('../../src/services/finance/contract-service.ts'),
    import('../../src/services/finance/commission-invoice-service.ts'),
    import('../../src/db/schema.ts'),
    import('drizzle-orm'),
  ]);
  appPool = pool;
  sessionA = await createSession({ userId: userA, ip: '127.0.0.1', userAgent: 'service-config-http-test' });
  sessionAReauth = await createSession({ userId: userA, ip: '127.0.0.1', userAgent: 'service-config-reauth-test' });
  sessionB = await createSession({ userId: userB, ip: '127.0.0.1', userAgent: 'service-config-http-test' });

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

  await appPool.end();
  appPool = undefined;

  const portProbe = createServer();
  await new Promise((resolve, reject) => {
    portProbe.once('error', reject);
    portProbe.listen(0, '127.0.0.1', resolve);
  });
  port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));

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
  const endpoint = '/api/specialists/me/service-booking-configs';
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

  let response = await request(qualificationEndpoint, sessionA.token);
  let payload = await response.json();
  assert.equal(response.status, 200, `qualification retrieval failed: ${JSON.stringify(payload)}\n${logs}`);
  const beforeRegistration = payload.data.services.find(item => item.serviceId === service);
  assert.ok(beforeRegistration, 'the pre-existing claim remains visible to its owner');
  assert.equal(beforeRegistration.serviceRegistration.configured, false);
  assert.equal(beforeRegistration.qualified, false);
  assert.equal(beforeRegistration.eligibilityCode, 'SERVICE_CONFIGURATION_REQUIRED');

  const body = (active, priceOverride) => ({
    serviceId: service,
    deliveryModes: ['online'],
    requiresScheduling: true,
    isActive: active,
    priceOverride,
  });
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
  assert.ok(payload.data.configs.some(config => config.id === firstConfigId && config.priceOverride === 1200));
  assert.ok(payload.data.offered.some(item => item.serviceId === service));
  response = await request(qualificationEndpoint, sessionA.token);
  payload = await response.json();
  const registeredQualification = payload.data.services.find(item => item.serviceId === service);
  assert.equal(registeredQualification.serviceRegistration.configured, true);
  assert.deepEqual(registeredQualification.serviceRegistration.deliveryModes, ['online']);
  assert.equal(registeredQualification.eligibilityCode, 'QUALIFICATION_REQUIRED',
    'valid delivery registration opens qualification evaluation, not approval');

  // PUT is the same update contract as POST and must edit in place, not create a
  // duplicate. Turning the service off must also retire the claim used by other
  // eligibility and marketplace reads (the previously missed synchronization).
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
  assert.equal(updatedState.rows[0].claim_active, false, 'disabled config deactivates the service claim');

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

  console.log('Disposable PostgreSQL/RLS incentive coverage: direct-booking and accepted Marketplace snapshots; partial agreed amount; no consumption for cancellation, one-sided approval, rejection, or open dispute; claim after dispute closure retry; competing-eligible-contract race with exactly one redemption; no invoice/debt for exempt winners; 5% invoice for the next contract; idempotent retries; immutable snapshots/policies; scheduled non-retroactive policy version; participant isolation; and specialist-vs-Super-Admin RLS passed using karixo_runtime.');
} finally {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => server.once('exit', resolve)),
      delay(10000).then(() => { if (server.exitCode === null) server.kill('SIGKILL'); }),
    ]);
  }
  if (appPool) await appPool.end().catch(() => {});
  await admin.query('DELETE FROM public.commission_invoices WHERE contract_id IN (SELECT id FROM public.service_contracts WHERE booking_id=$1)', [directBookingId]).catch(() => {});
  await admin.query(`DELETE FROM public.contract_amount_versions WHERE contract_id IN
    (SELECT id FROM public.service_contracts WHERE booking_id=$1)`, [directBookingId]).catch(() => {});
  await admin.query('DELETE FROM public.service_contracts WHERE booking_id=$1', [directBookingId]).catch(() => {});
  await admin.query('DELETE FROM public.bookings WHERE id=$1', [directBookingId]).catch(() => {});
  await admin.query('DELETE FROM public.users WHERE id=ANY($1::text[])', [[userA, userB, userC, userD, userAdmin, customerUser]]).catch(() => {});
  await admin.query('DELETE FROM public.categories WHERE id=$1', [category]).catch(() => {});
  await admin.end();
}
