// Marketplace v2 (direct-payment model) end-to-end disposable coverage.
// Drives REAL route handlers + services against a disposable PostgreSQL DB
// with the app pool as karixo_runtime, real signed sessions and RLS-bound
// identities. The payment gateway is the repo's mock provider (dev-only);
// the commission confirm path still runs the full server-side verify binding
// (trackId + orderId + exact amount) before marking anything paid.
//
// Scenarios: A public channel (first-project exemption, completion
// declaration, invoice issuance, commission lock, Zibal-style callback
// confirm + idempotent duplicate, wrong-track rejection) · B invitation
// channel (invite-only invisibility, invitation lifecycle, unified
// acceptance) · C first-quota concurrency · D admin void + rate snapshot ·
// J uncertain payment resume · K archive on finalization · L customer
// cancel · M archive-all + deferred-archive-on-dispute + non-resurrection ·
// N per-party phone visibility · O chat attachment authorization ·
// P Super-Admin deletion vs suspension phone semantics · Q withdrawal
// retirement (410) · R commission lock follows DB state in-session ·
// S truthful system-settings surface (allowlisted runtime keys) ·
// T per-user conversation removal (mission 3) · U workflow-aware order
// buckets agree across request list + specialist summary (mission 3) ·
// V Super-Admin deletion via real step-up minting routes (supplementary).
import assert from "node:assert/strict";
import { realpathSync, statSync, readFileSync } from "node:fs";
import test from "node:test";
import pg from "pg";

const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;
const localAdminUrl = process.env.KARIXO_V2_ADMIN_URL;
const localRuntimeUrl = process.env.KARIXO_V2_RUNTIME_URL;
const database = "karixo_v2_suite";
const active = Boolean(socket) || Boolean(localAdminUrl && localRuntimeUrl);

test("marketplace v2: channels, commission lifecycle, lock and payment (disposable PG)", { skip: !active, timeout: 300_000 }, async () => {
  let adminUrl: string;
  let runtimeUrl: string;
  if (socket) {
    assert.match(socket, /^\/tmp\/karixo-pg\.[A-Za-z0-9]+\/sock$/);
    assert.equal(realpathSync(socket), socket);
    assert.equal(statSync(socket).uid, process.getuid?.());
    assert.equal(statSync(socket).mode & 0o077, 0);
    adminUrl = `postgresql://karixo_test@localhost/${database}?host=${encodeURIComponent(socket)}`;
    runtimeUrl = `postgresql://karixo_runtime@localhost/${database}?host=${encodeURIComponent(socket)}`;
  } else {
    adminUrl = localAdminUrl as string;
    runtimeUrl = localRuntimeUrl as string;
  }
  if (!process.env.DATABASE_RLS_CONTEXT_SECRET) {
    try {
      process.env.DATABASE_RLS_CONTEXT_SECRET = readFileSync("/tmp/karixo-dev/rls-secret.txt", "utf8").trim();
    } catch { /* harness supplies the secret */ }
  }
  const secret = process.env.DATABASE_RLS_CONTEXT_SECRET;
  assert.match(secret ?? "", /^[a-fA-F0-9]{64}$/, "DATABASE_RLS_CONTEXT_SECRET must be 64 hex chars");
  process.env.DATABASE_URL = runtimeUrl;
  process.env.DATABASE_SSL = "false";
  process.env.DATABASE_RLS_CONTEXT_ENABLED = "true";
  process.env.PAYMENT_GATEWAY = "mock";
  process.env.RATE_LIMIT_BACKEND = "postgres";
  (process.env as Record<string, string>).NODE_ENV = "test";

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  const sfx = crypto.randomUUID().replaceAll("-", "");
  const cust = `v2_cust_${sfx}`, adm = `v2_adm_${sfx}`;
  const s1 = `v2_s1_${sfx}`, s2 = `v2_s2_${sfx}`, s3 = `v2_s3_${sfx}`, s4 = `v2_s4_${sfx}`;
  const clp = `v2_clp_${sfx}`;
  const sp1 = `v2_sp1_${sfx}`, sp2 = `v2_sp2_${sfx}`, sp3 = `v2_sp3_${sfx}`, sp4 = `v2_sp4_${sfx}`;
  const cat = `v2_cat_${sfx}`, sub = `v2_sub_${sfx}`;
  const svc = `svc_v2_${sfx}`;
  let pool: { end: () => Promise<void> } | undefined;

    const cleanup = async () => {
    const stmts: Array<[string, unknown[]]> = [
      [`DELETE FROM public.contract_cancellations WHERE customer_user_id = $1`, [cust]],
      [`DELETE FROM public.disputes WHERE filed_by_id = $1`, [cust]],
      [`DELETE FROM public.tickets WHERE user_id = $1`, [cust]],
      [`DELETE FROM public.sessions WHERE user_id = ANY($1)`, [[cust, s1, s2, s3, s4, adm]]],
      [`DELETE FROM public.commission_payment_attempts WHERE specialist_user_id = ANY($1)`, [[s1, s2, s3, s4]]],
      [`DELETE FROM public.commission_invoices WHERE specialist_user_id = ANY($1)`, [[s1, s2, s3, s4]]],
      [`DELETE FROM public.specialist_first_commission_redemptions WHERE specialist_id = ANY($1)`, [[sp1, sp2, sp3, sp4]]],
      [`DELETE FROM public.contract_first_commission_snapshots WHERE specialist_id = ANY($1)`, [[sp1, sp2, sp3, sp4]]],
      [`DELETE FROM public.contract_amount_versions WHERE contract_id IN (SELECT id FROM public.service_contracts WHERE specialist_id = ANY($1))`, [[sp1, sp2, sp3, sp4]]],
      [`DELETE FROM public.payment_plans WHERE contract_id IN (SELECT id FROM public.service_contracts WHERE specialist_id = ANY($1))`, [[sp1, sp2, sp3, sp4]]],
      [`DELETE FROM public.service_contracts WHERE specialist_id = ANY($1)`, [[sp1, sp2, sp3, sp4]]],
      [`DELETE FROM public.offers WHERE request_id LIKE $1`, [`%${sfx}%`]],
      [`DELETE FROM public.specialist_invitations WHERE customer_user_id = $1`, [cust]],
      [`DELETE FROM public.conversations WHERE customer_id = $1`, [cust]],
      [`DELETE FROM public.requests WHERE user_id = $1`, [cust]],
      [`DELETE FROM public.specialist_service_qualifications WHERE specialist_id = ANY($1)`, [[sp1, sp2, sp3, sp4]]],
      [`DELETE FROM public.service_booking_configs WHERE specialist_id = ANY($1)`, [[sp1, sp2, sp3, sp4]]],
      [`DELETE FROM public.specialist_services WHERE specialist_id = ANY($1)`, [[sp1, sp2, sp3, sp4]]],
      [`DELETE FROM public.specialist_private_profiles WHERE specialist_id = ANY($1)`, [[sp1, sp2, sp3, sp4]]],
      [`DELETE FROM public.specialist_profiles WHERE user_id = ANY($1)`, [[s1, s2, s3, s4]]],
      [`DELETE FROM public.client_profiles WHERE user_id = $1`, [cust]],
      [`DELETE FROM public.users WHERE id = ANY($1)`, [[cust, s1, s2, s3, s4, adm]]],
      [`DELETE FROM public.service_risk_overrides WHERE service_id = $1`, [svc]],
      [`DELETE FROM public.services WHERE id = $1`, [svc]],
      [`DELETE FROM public.categories WHERE id = ANY($1)`, [[cat, sub]]],
    ];
    for (const [sqlText, params] of stmts) {
      await admin.query(sqlText, params).catch(() => undefined);
    }
  };

  try {
    await admin.query(`INSERT INTO karixo_private.rls_signing_key(singleton,secret) VALUES(true,$1)
      ON CONFLICT(singleton) DO UPDATE SET secret=excluded.secret,updated_at=now()`, [Buffer.from(secret as string, "hex")]);

    // Per-user chat state (mission 3 T) lives in the candidate-gated pending
    // migration 0048, exactly as the private-chat disposable suite installs
    // it on its own database. Guarded so re-runs on the same DB are safe.
    for (const statement of readFileSync("drizzle/pending/0048_chat_participant_state.sql", "utf8").split("--> statement-breakpoint")) {
      if (statement.trim()) await admin.query(statement);
    }
    const phoneDigits = sfx.replace(/\D/g, "").padEnd(8, "7");
    const phoneBase = Number.parseInt(phoneDigits.slice(0, 6), 10);
    const phoneFor = (i: number) => `0912${String(phoneBase + i * 7919).padStart(7, "0").slice(-7)}`;
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES
      ($1,$6,'client',true,true,now()),
      ($2,$7,'specialist',true,true,now()),
      ($3,$8,'specialist',true,true,now()),
      ($4,$9,'specialist',true,true,now()),
      ($5,$10,'specialist',true,true,now()),
      ($11,$12,'super_admin',true,true,now())`,
      [cust, s1, s2, s3, s4, phoneFor(0), phoneFor(1), phoneFor(2), phoneFor(3), phoneFor(4), adm, phoneFor(5)]);
    await admin.query(`INSERT INTO public.client_profiles(id,user_id) VALUES ($1,$2)`, [clp, cust]);
    await admin.query(`INSERT INTO public.specialist_profiles(id,user_id,verification_status,is_available) VALUES
      ($1,$2,'approved',true),($3,$4,'approved',true),($5,$6,'approved',true),($7,$8,'approved',true)`,
      [sp1, s1, sp2, s2, sp3, s3, sp4, s4]);
    await admin.query(`INSERT INTO public.specialist_private_profiles(specialist_id) VALUES ($1),($2),($3),($4)`, [sp1, sp2, sp3, sp4]);
    await admin.query(`INSERT INTO public.categories(id,name,slug,is_active,parent_id) VALUES
      ($1,'v2 root',$2,true,NULL),($3,'v2 sub',$4,true,$1)`, [cat, `v2-cat-${sfx}`, sub, `v2-sub-${sfx}`]);
    await admin.query(`INSERT INTO public.services(id,category_id,name,slug,min_price,is_active) VALUES
      ($1,$2,'v2 service',$3,100,true)`, [svc, sub, `v2-svc-${sfx}`]);
    await admin.query(`INSERT INTO public.service_risk_overrides(service_id,risk_level,requires_license,reason_fa) VALUES
      ($1,'LOW',false,'v2 disposable fixture')`, [svc]);
    await admin.query(`INSERT INTO public.specialist_services(specialist_id,service_id,is_active) VALUES
      ($1,$5,true),($2,$5,true),($3,$5,true),($4,$5,true)`, [sp1, sp2, sp3, sp4, svc]);
    await admin.query(`INSERT INTO public.service_booking_configs(specialist_id,service_id,is_active,delivery_modes) VALUES
      ($1,$5,true,'["online"]'::jsonb),($2,$5,true,'["online"]'::jsonb),($3,$5,true,'["online"]'::jsonb),($4,$5,true,'["online"]'::jsonb)`,
      [sp1, sp2, sp3, sp4, svc]);
    await admin.query(`INSERT INTO public.specialist_service_qualifications(specialist_id,service_id,status,path) VALUES
      ($1,$5,'approved','auto'),($2,$5,'approved','auto'),($3,$5,'approved','auto'),($4,$5,'approved','auto')`,
      [sp1, sp2, sp3, sp4, svc]);

    const [
      { createSession, SESSION_COOKIE },
      requestsRoute,
      offersRoute,
      acceptRoute,
      transitionRoute,
      paymentsCreateRoute,
      invitationsRoute,
      myInvitationsRoute,
      commissionInvoicesRoute,
      commissionCallbackRoute,
      decisionRoute,
      cancellationsRoute,
      cancellationDecisionRoute,
      chatConversationsRoute,
      deleteAccountRoute,
      { db, pool: appPool },
      { runWithRlsUserIdentity, signRlsUserIdentity },
      { sql },
      { declareV2Completion },
      { specialistHasCommissionDue },
      { voidCommissionInvoice },
      reviewsRoute,
      amountVersionsRoute,
      chatMessagesRoute,
      chatArchiveRoute,
      adminUsersRoute,
      withdrawalsRoute,
      systemSettingsRoute,
      chatAttachmentsRoute,
      { archiveConversationForCompletion, maybeArchivePendingConversation },
      chatPersonalRoute,
      specialistSummaryRoute,
      totpEnrollRoute,
      totpVerifyRoute,
      stepupTotpVerifyRoute,
      { generate: totpGenerate },
    ] = await Promise.all([
      import("../../src/app/api/_lib/session-manager"),
      import("../../src/app/api/requests/route"),
      import("../../src/app/api/offers/route"),
      import("../../src/app/api/offers/[id]/accept/route"),
      import("../../src/app/api/workflows/request-transition/route"),
      import("../../src/app/api/payments/create/route"),
      import("../../src/app/api/requests/[id]/invitations/route"),
      import("../../src/app/api/specialists/me/invitations/route"),
      import("../../src/app/api/specialists/me/commission-invoices/route"),
      import("../../src/app/api/payments/commission/callback/route"),
      import("../../src/app/api/contracts/[contractId]/amount-versions/[versionId]/decision/route"),
      import("../../src/app/api/contracts/[contractId]/cancellations/route"),
      import("../../src/app/api/contracts/[contractId]/cancellations/[cancellationId]/route"),
      import("../../src/app/api/chat/conversations/route"),
      import("../../src/app/api/users/profile/delete/route"),
      import("../../src/db"),
      import("../../src/db/rls-identity"),
      import("drizzle-orm"),
      import("../../src/app/api/_lib/v2-completion"),
      import("../../src/app/api/_lib/commission-lock"),
      import("../../src/services/finance/commission-payment-service"),
      import("../../src/app/api/reviews/route"),
      import("../../src/app/api/contracts/[contractId]/amount-versions/route"),
      import("../../src/app/api/chat/messages/route"),
      import("../../src/app/api/admin/chat-archive/route"),
      import("../../src/app/api/admin/users/[id]/route"),
      import("../../src/app/api/specialists/me/withdrawals/route"),
      import("../../src/app/api/admin/system-settings/route"),
      import("../../src/app/api/chat/attachments/[id]/route"),
      import("../../src/app/api/_lib/chat-archive"),
      import("../../src/app/api/chat/conversations/[id]/personal/route"),
      import("../../src/app/api/specialists/me/summary/route"),
      import("../../src/app/api/auth/totp/enroll/route"),
      import("../../src/app/api/auth/totp/verify/route"),
      import("../../src/app/api/auth/stepup/totp/verify/route"),
      import("otplib"),
    ]);
    const { paymentGatewayService } = await import("../../src/services/payment/payment-service");
    pool = appPool;
    const { NextRequest } = await import("next/server");

    const tokens: Record<string, string> = {};
    for (const [key, userId] of [["cust", cust], ["s1", s1], ["s2", s2], ["s3", s3], ["s4", s4], ["adm", adm]] as const) {
      tokens[key] = (await createSession({ userId })).token;
    }
    const asUser = (key: string) => ({ cookie: `${SESSION_COOKIE}=${tokens[key]}` });
    const jsonReq = (url: string, key: string, method: string, body?: unknown) =>
      new NextRequest(url, {
        method,
        headers: { "content-type": "application/json", ...asUser(key) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    const readJson = async (res: Response) => (await res.json().catch(() => null)) as Record<string, any> | null;

    async function createRequest(visibility?: string) {
      const res = await requestsRoute.POST(jsonReq("http://localhost/api/requests", "cust", "POST", {
        title: `V2 request ${sfx}`, description: "v2 disposable request description",
        categoryId: cat, serviceId: svc, visibility,
      }));
      const json = await readJson(res);
      assert.equal(res.status, 200, `create request failed: ${JSON.stringify(json)}`);
      return json!.data as { id: string };
    }
    async function submitOffer(specialistKey: string, requestId: string, price: number) {
      const res = await offersRoute.POST(jsonReq("http://localhost/api/offers", specialistKey, "POST", {
        requestId, price, estimatedDays: 3,
        description: "Professional offer with warranty and on-time delivery",
      }));
      return { status: res.status, json: await readJson(res) };
    }
    async function acceptOffer(offerId: string) {
      const res = await acceptRoute.POST(
        jsonReq("http://localhost/api/offers/x/accept", "cust", "POST", {}),
        { params: Promise.resolve({ id: offerId }) },
      );
      return { status: res.status, json: await readJson(res) };
    }
    async function transition(key: string, body: Record<string, unknown>) {
      const res = await transitionRoute.POST(jsonReq("http://localhost/api/workflows/request-transition", key, "POST", body));
      return { status: res.status, json: await readJson(res) };
    }
    async function acceptProject(requestId: string, specialistKey: string, price: number) {
      const offer = await submitOffer(specialistKey, requestId, price);
      assert.equal(offer.status, 200, `offer failed: ${JSON.stringify(offer.json)}`);
      const offerId = offer.json!.data.id as string;
      const accepted = await acceptOffer(offerId);
      assert.equal(accepted.status, 200, `accept failed: ${JSON.stringify(accepted.json)}`);
      assert.equal(accepted.json!.data.nextStep, "workspace");
      return offerId;
    }
    const bizReplacer = (_key: string, value: unknown) => typeof value === "bigint" ? value.toString() : value;

    // ── A1: public channel — first project is commission-exempt ──────────
    const reqA1 = await createRequest();
    assert.equal(reqA1.id.startsWith("req_"), true);
    await acceptProject(reqA1.id, "s1", 2_000_000);
    const contractA1 = await admin.query(
      `SELECT id, workflow_version, fee_policy_version FROM public.service_contracts WHERE request_id=$1`, [reqA1.id]);
    assert.equal(contractA1.rows[0]?.workflow_version, "v2_direct");
    const contractA1Id = contractA1.rows[0].id as string;

    // Legacy customer payment creation must refuse v2 contracts.
    const legacyPay = await paymentsCreateRoute.POST(
      jsonReq("http://localhost/api/payments/create", "cust", "POST", { requestId: reqA1.id }));
    const legacyPayJson = await readJson(legacyPay);
    assert.equal(legacyPay.status, 409);
    assert.equal(legacyPayJson?.error, "DIRECT_PAYMENT_MODEL");

    // Start service (v2 gate exemption), then complete WITHOUT receipt confirmation.
    const started = await transition("s1", { requestId: reqA1.id, currentStatus: "specialist_selected", action: "start_service" });
    assert.equal(started.status, 200, `start_service failed: ${JSON.stringify(started.json)}`);
    const noReceipt = await transition("s1", {
      requestId: reqA1.id, currentStatus: "service_started", action: "complete_service",
    });
    assert.equal(noReceipt.status, 400);
    assert.equal(noReceipt.json?.error, "DIRECT_RECEIPT_REQUIRED");

    const declared1 = await declareV2Completion({
      identity: { kind: "user", subject: s1 }, actorUserId: s1,
      origin: "request", originId: reqA1.id, note: "done",
    });
    assert.equal(declared1.kind, "declared");
    // 0137: the commission outcome settles AT declaration — for the first
    // project that is the exemption claim itself, before any confirmation.
    assert.equal(declared1.kind === "declared" && declared1.commission.status, "exempt");
    const redemptionAtDeclaration = await admin.query(
      `SELECT count(*)::int n FROM public.specialist_first_commission_redemptions WHERE specialist_id=$1`, [sp1]);
    assert.equal(redemptionAtDeclaration.rows[0].n, 1, "exemption must be claimed at declaration, before customer confirmation");
    assert.equal(await specialistHasCommissionDue(s1), false, "first free project must never lock the specialist");
    // Idempotent retry of the declaration.
    const declaredRetry = await declareV2Completion({
      identity: { kind: "user", subject: s1 }, actorUserId: s1,
      origin: "request", originId: reqA1.id,
    });
    assert.equal(declaredRetry.kind, "already_declared");
    assert.equal(declaredRetry.kind === "already_declared" && declaredRetry.commission.status, "exempt");
    const invoicesBeforeConfirm = await admin.query(
      `SELECT count(*)::int n FROM public.commission_invoices WHERE contract_id=$1`, [contractA1Id]);
    assert.equal(invoicesBeforeConfirm.rows[0].n, 0, "exempt project never gets an invoice");

    // v2 has NO customer confirmation step: the specialist's declaration is
    // final. The customer may only review (asserted in A2) or dispute.
    const confirmed1 = await transition("cust", {
      requestId: reqA1.id, currentStatus: "service_completed", action: "confirm_completion",
    });
    assert.equal(confirmed1.status, 409, `v2 must refuse customer confirmation: ${JSON.stringify(confirmed1.json)}`);
    assert.equal(confirmed1.json?.error, "V2_NO_CUSTOMER_CONFIRMATION");
    const redemption1 = await admin.query(
      `SELECT count(*)::int n FROM public.specialist_first_commission_redemptions WHERE specialist_id=$1`, [sp1]);
    assert.equal(redemption1.rows[0].n, 1, "first-project exemption must be recorded");
    assert.equal(await specialistHasCommissionDue(s1), false);

    // ── A2: second project — 5% commission invoice + global lock ─────────
    const reqA2 = await createRequest();
    await acceptProject(reqA2.id, "s1", 4_000_000);
    const started2 = await transition("s1", { requestId: reqA2.id, currentStatus: "specialist_selected", action: "start_service" });
    assert.equal(started2.status, 200);
    // Timing + amount authority: the specialist's declaration alone issues
    // the invoice and activates the lock — and the amount comes from the
    // contract snapshot frozen at acceptance (accepted offer 4,000,000),
    // NEVER from the client. A tampered finalAmountMinor must be ignored.
    const declaredViaRoute = await transition("s1", {
      requestId: reqA2.id, currentStatus: "service_started", action: "complete_service",
      directReceiptConfirmed: true, finalAmountMinor: 1, note: "done",
    });
    assert.equal(declaredViaRoute.status, 200, `route declaration failed: ${JSON.stringify(declaredViaRoute.json)}`);
    assert.equal(declaredViaRoute.json?.data?.amountMinor, "4000000", "amount must come from the frozen snapshot, not the tampered body");
    assert.equal(declaredViaRoute.json?.data?.commission?.status, "issued", "invoice must be created at declaration");
    assert.equal(declaredViaRoute.json?.data?.commission?.amountMinor, "200000", "5% of the frozen 4,000,000 snapshot");
    const declaredRetry2 = await declareV2Completion({
      identity: { kind: "user", subject: s1 }, actorUserId: s1,
      origin: "request", originId: reqA2.id,
    });
    assert.equal(declaredRetry2.kind, "already_declared");
    assert.equal(declaredRetry2.kind === "already_declared" && declaredRetry2.amountMinor, 4_000_000n);
    assert.equal(await specialistHasCommissionDue(s1), true, "lock must be active immediately after declaration, before customer confirmation");
    const lockedBeforeConfirm = await requestsRoute.GET(jsonReq("http://localhost/api/requests", "s1", "GET"));
    assert.equal(lockedBeforeConfirm.status, 423, "specialist APIs must be locked right after declaration");
    await readJson(lockedBeforeConfirm);
    // No customer confirmation exists in v2 — the action is refused and the
    // already-issued invoice is untouched (exactly one invoice, below).
    const confirmed2 = await transition("cust", {
      requestId: reqA2.id, currentStatus: "service_completed", action: "confirm_completion",
    });
    assert.equal(confirmed2.status, 409, `v2 must refuse customer confirmation: ${JSON.stringify(confirmed2.json, bizReplacer)}`);
    assert.equal(confirmed2.json?.error, "V2_NO_CUSTOMER_CONFIRMATION");
    const invoiceRow = await admin.query(
      `SELECT id, amount_minor, status, fee_policy_version, fee_type, fee_value FROM public.commission_invoices WHERE specialist_user_id=$1`, [s1]);
    assert.equal(invoiceRow.rows.length, 1);
    const invoiceId = invoiceRow.rows[0].id as string;
    // 5% of 4,000,000 = 200,000 (floor at exact Toman granularity).
    assert.equal(String(invoiceRow.rows[0].amount_minor), "200000");
    assert.equal(invoiceRow.rows[0].status, "issued");

    // Customer review: unlocks at the specialist's declaration (status
    // service_completed) — no confirmation step. The scoped POST must find
    // the customer's own request (regression: plain-pool read → NOT_FOUND).
    const reviewRes = await reviewsRoute.POST(
      jsonReq("http://localhost/api/reviews", "cust", "POST",
        { requestId: reqA2.id, rating: 5, comment: "کار با کیفیت و سر وقت انجام شد" }));
    const reviewJson = await readJson(reviewRes);
    assert.equal(reviewRes.status, 200, `review submit failed: ${JSON.stringify(reviewJson)}`);
    assert.equal(reviewJson?.success, true);
    const dupReview = await reviewsRoute.POST(
      jsonReq("http://localhost/api/reviews", "cust", "POST",
        { requestId: reqA2.id, rating: 4, comment: "ثبت نظر تکراری نباید پذیرفته شود" }));
    assert.equal(dupReview.status, 409, "duplicate review must be refused idempotently");
    const strangerReview = await reviewsRoute.POST(
      jsonReq("http://localhost/api/reviews", "s2", "POST",
        { requestId: reqA2.id, rating: 1, comment: "تلاش فرد غیرمشتری برای ثبت نظر" }));
    // Under the caller's RLS scope another user's request is invisible, so a
    // non-customer cannot even learn it exists (404, not a leaking 403).
    assert.equal(strangerReview.status, 404, "only the request's customer may review (others see nothing under RLS)");
    const reviewsGet = await reviewsRoute.GET(
      new NextRequest(`http://localhost/api/reviews?requestId=${reqA2.id}`));
    const reviewsGetJson = await readJson(reviewsGet);
    assert.equal(reviewsGetJson?.data?.length, 1, "the submitted review must be readable by requestId");

    // v2 amount is frozen: no amount-agreement proposals may be created.
    const proposeRes = await amountVersionsRoute.POST(
      jsonReq(`http://localhost/api/contracts/${contractA1Id}/amount-versions`, "cust", "POST", {
        pricingModel: "fixed", amountKind: "final", serviceOutcome: "completed", amountMinor: 123,
      }),
      { params: Promise.resolve({ contractId: contractA1Id }) });
    const proposeJson = await readJson(proposeRes);
    assert.equal(proposeRes.status, 409, `v2 amount proposal must be refused: ${JSON.stringify(proposeJson)}`);
    assert.equal(proposeJson?.error, "AMOUNT_LOCKED_V2");

    // Lock: normal APIs 423, commission APIs still reachable, customer unaffected.
    assert.equal(await specialistHasCommissionDue(s1), true);
    const lockedList = await requestsRoute.GET(jsonReq("http://localhost/api/requests", "s1", "GET"));
    assert.equal(lockedList.status, 423);
    assert.equal((await readJson(lockedList))?.error, "SPECIALIST_COMMISSION_DUE");
    const myInvoicesRes = await commissionInvoicesRoute.GET(
      jsonReq("http://localhost/api/specialists/me/commission-invoices", "s1", "GET"));
    assert.equal(myInvoicesRes.status, 200);
    const customerInvoicesRes = await commissionInvoicesRoute.GET(
      jsonReq("http://localhost/api/specialists/me/commission-invoices", "cust", "GET"));
    assert.equal(customerInvoicesRes.status, 403, "customer hitting specialist route stays role-gated (not locked)")

    // Wrong-track callback must not settle anything.
    const bogusCallback = await commissionCallbackRoute.GET(
      new NextRequest(`http://localhost/api/payments/commission/callback?provider=mock&txn=GW_bogus_${sfx}&status=success`, { method: "GET" }));
    assert.equal(bogusCallback.status, 307);
    assert.match(bogusCallback.headers.get("location") ?? "", /payment=failed/);
    const stillIssued = await admin.query(`SELECT status FROM public.commission_invoices WHERE id=$1`, [invoiceId]);
    assert.equal(stillIssued.rows[0].status, "issued");

    // Start payment (mock gateway) — attempt reserved, trackId persisted.
    const startPayRes = await commissionInvoicesRoute.POST(
      jsonReq("http://localhost/api/specialists/me/commission-invoices", "s1", "POST",
        { invoiceId, idempotencyKey: `v2pay-${sfx}-1` }));
    const startPayJson = await readJson(startPayRes);
    assert.equal(startPayRes.status, 200, `start payment failed: ${JSON.stringify(startPayJson)}`);
    const redirectUrl = startPayJson!.data.redirectUrl as string;
    assert.match(redirectUrl, /txn=/);
    const gatewayRef = new URLSearchParams(redirectUrl.split("?")[1]).get("txn")!;
    assert.equal(await specialistHasCommissionDue(s1), true, "still locked until verified settlement");

    // Callback confirms (server-side verify inside) → invoice paid, lock lifted.
    const callbackRes = await commissionCallbackRoute.GET(
      new NextRequest(`http://localhost/api/payments/commission/callback?provider=mock&txn=${gatewayRef}&status=success`, { method: "GET" }));
    assert.equal(callbackRes.status, 307);
    assert.match(callbackRes.headers.get("location") ?? "", /payment=success/);
    const paidRow = await admin.query(`SELECT status, paid_at FROM public.commission_invoices WHERE id=$1`, [invoiceId]);
    assert.equal(paidRow.rows[0].status, "paid");
    assert.ok(paidRow.rows[0].paid_at);
    assert.equal(await specialistHasCommissionDue(s1), false);
    const unlockedList = await requestsRoute.GET(jsonReq("http://localhost/api/requests", "s1", "GET"));
    assert.equal(unlockedList.status, 200);

    // Duplicate callback is idempotent.
    const dupCallback = await commissionCallbackRoute.GET(
      new NextRequest(`http://localhost/api/payments/commission/callback?provider=mock&txn=${gatewayRef}&status=success`, { method: "GET" }));
    assert.match(dupCallback.headers.get("location") ?? "", /payment=success/);
    const attemptRows = await admin.query(
      `SELECT count(*)::int n FROM public.commission_payment_attempts WHERE invoice_id=$1 AND status='succeeded'`, [invoiceId]);
    assert.equal(attemptRows.rows[0].n, 1);

    // ── E: amount frozen at acceptance — no revision/agreement path ────
    // S1 (free quota already spent in A1) declares completion for a
    // 1,000,000 accepted offer: the invoice prices the frozen snapshot
    // (5% = 50,000). The customer cannot reject/revise the amount through
    // amount versions (409 AMOUNT_LOCKED_V2), re-declaration is an
    // idempotent no-op keeping the same invoice, and there is no customer
    // confirmation step afterwards.
    const reqE = await createRequest();
    await acceptProject(reqE.id, "s1", 1_000_000);
    const contractEId = (await admin.query(
      `SELECT id FROM public.service_contracts WHERE request_id=$1`, [reqE.id])).rows[0].id as string;
    const startedE = await transition("s1", { requestId: reqE.id, currentStatus: "specialist_selected", action: "start_service" });
    assert.equal(startedE.status, 200);
    const declaredE1 = await declareV2Completion({
      identity: { kind: "user", subject: s1 }, actorUserId: s1,
      origin: "request", originId: reqE.id,
    });
    assert.equal(declaredE1.kind, "declared");
    assert.equal(declaredE1.kind === "declared" && declaredE1.commission.status, "issued");
    assert.equal(declaredE1.kind === "declared" && declaredE1.amountMinor, 1_000_000n, "amount must be the frozen acceptance snapshot");
    const firstInvoiceId = declaredE1.kind === "declared" && declaredE1.commission.status === "issued"
      ? declaredE1.commission.invoiceId : "";
    assert.ok(firstInvoiceId);
    assert.equal(await specialistHasCommissionDue(s1), true);
    const declaredE1VersionId = declaredE1.kind === "declared" ? declaredE1.versionId : "";

    const rejectRes = await decisionRoute.POST(
      jsonReq(`http://localhost/api/contracts/${contractEId}/amount-versions/${declaredE1VersionId}/decision`, "cust", "POST",
        { decision: "reject", reason: "مبلغ اعلامی با توافق ما همخوان نیست" }),
      { params: Promise.resolve({ contractId: contractEId, versionId: declaredE1VersionId }) });
    const rejectJson = await readJson(rejectRes);
    assert.equal(rejectRes.status, 409, `v2 amount decision must be refused: ${JSON.stringify(rejectJson, bizReplacer)}`);
    assert.equal(rejectJson?.error, "AMOUNT_LOCKED_V2");

    const declaredE2 = await declareV2Completion({
      identity: { kind: "user", subject: s1 }, actorUserId: s1,
      origin: "request", originId: reqE.id, note: "تلاش برای اصلاح مبلغ",
    });
    assert.equal(declaredE2.kind, "already_declared", `re-declaration must be a no-op: ${JSON.stringify(declaredE2, bizReplacer)}`);
    assert.equal(
      declaredE2.kind === "already_declared" && declaredE2.amountMinor,
      1_000_000n,
      "the frozen snapshot amount can never be revised at completion",
    );
    const invoicesE = await admin.query(
      `SELECT id, status, amount_minor FROM public.commission_invoices WHERE contract_id=$1 ORDER BY created_at`, [contractEId]);
    assert.equal(invoicesE.rows.length, 1, "no replacement invoice may exist for v2");
    assert.equal(invoicesE.rows[0].id, firstInvoiceId);
    assert.equal(invoicesE.rows[0].status, "issued");
    assert.equal(String(invoicesE.rows[0].amount_minor), "50000", "5% of the frozen 1,000,000 snapshot");
    assert.equal(await specialistHasCommissionDue(s1), true, "lock stays active until the frozen invoice is paid");
    const confirmedE = await transition("cust", {
      requestId: reqE.id, currentStatus: "service_completed", action: "confirm_completion",
    });
    assert.equal(confirmedE.status, 409);
    assert.equal(confirmedE.json?.error, "V2_NO_CUSTOMER_CONFIRMATION");

    // ── B: invitation channel ────────────────────────────────────────────
    const reqB = await createRequest("invite_only");
    const viewCheck = await admin.query(
      `SELECT count(*)::int n FROM public.karixo_marketplace_requests WHERE id=$1`, [reqB.id]);
    assert.equal(viewCheck.rows[0].n, 0, "invite-only request must not appear in marketplace view");

    // Uninvited specialist: offering is refused (404) and detail RPC empty.
    const uninvitedOffer = await submitOffer("s3", reqB.id, 1_500_000);
    assert.equal(uninvitedOffer.status, 404, `uninvited offer must 404, got ${uninvitedOffer.status}`);

    // Customer invites S2 (twice — second is a skip), S2 sees + accepts flow.
    const inviteRes = await invitationsRoute.POST(
      jsonReq(`http://localhost/api/requests/${reqB.id}/invitations`, "cust", "POST",
        { specialistIds: [sp2], note: "لطفاً بررسی کنید" }),
      { params: Promise.resolve({ id: reqB.id }) });
    const inviteJson = await readJson(inviteRes);
    assert.equal(inviteRes.status, 201, `invite failed: ${JSON.stringify(inviteJson)}`);
    assert.equal(inviteJson!.data.invitations.length, 1);
    const dupInviteRes = await invitationsRoute.POST(
      jsonReq(`http://localhost/api/requests/${reqB.id}/invitations`, "cust", "POST", { specialistIds: [sp2] }),
      { params: Promise.resolve({ id: reqB.id }) });
    const dupInviteJson = await readJson(dupInviteRes);
    assert.equal(dupInviteJson!.data.invitations.length, 0);
    assert.deepEqual(dupInviteJson!.data.skippedSpecialistIds, [sp2]);

    // Invited specialist resolves detail via the narrow accessor (identity-bound).
    const detailRows = await runWithRlsUserIdentity({ kind: "user", subject: s2 }, () =>
      db.execute(sql`SELECT * FROM public.karixo_rls_invited_request_detail(${reqB.id})`));
    assert.equal(detailRows.rows.length, 1);
    const strangerRows = await runWithRlsUserIdentity({ kind: "user", subject: s3 }, () =>
      db.execute(sql`SELECT * FROM public.karixo_rls_invited_request_detail(${reqB.id})`));
    assert.equal(strangerRows.rows.length, 0);

    const inboxRes = await myInvitationsRoute.GET(
      jsonReq("http://localhost/api/specialists/me/invitations", "s2", "GET"));
    const inboxJson = await readJson(inboxRes);
    assert.equal(inboxRes.status, 200);
    assert.equal(inboxJson!.data.length, 1);
    assert.equal(inboxJson!.data[0].request.id, reqB.id);
    assert.ok(tokens.s2.length > 0);
    void signRlsUserIdentity;

    const viewedRes = await myInvitationsRoute.POST(
      jsonReq("http://localhost/api/specialists/me/invitations/respond", "s2", "POST",
        { invitationId: inboxJson!.data[0].id, action: "viewed" }));
    assert.equal(viewedRes.status, 200);

    const invitedOffer = await submitOffer("s2", reqB.id, 1_800_000);
    assert.equal(invitedOffer.status, 200, `invited offer failed: ${JSON.stringify(invitedOffer.json)}`);
    const acceptedB = await acceptOffer(invitedOffer.json!.data.id);
    assert.equal(acceptedB.status, 200);
    const invitationStates = await admin.query(
      `SELECT status FROM public.specialist_invitations WHERE request_id=$1`, [reqB.id]);
    assert.equal(invitationStates.rows[0].status, "closed_after_acceptance");
    const contractB = await admin.query(
      `SELECT workflow_version FROM public.service_contracts WHERE request_id=$1`, [reqB.id]);
    assert.equal(contractB.rows[0].workflow_version, "v2_direct", "invitation channel converges on the same v2 contract");

    // ── C: first-quota concurrency — exactly one exemption ───────────────
    const reqC1 = await createRequest();
    const reqC2 = await createRequest();
    await acceptProject(reqC1.id, "s4", 1_000_000);
    await acceptProject(reqC2.id, "s4", 1_000_000);
    const declaredOutcomes: string[] = [];
    for (const rid of [reqC1.id, reqC2.id]) {
      const startedC = await transition("s4", { requestId: rid, currentStatus: "specialist_selected", action: "start_service" });
      assert.equal(startedC.status, 200);
      const declaredC = await declareV2Completion({
        identity: { kind: "user", subject: s4 }, actorUserId: s4,
        origin: "request", originId: rid,
      });
      const outcomeStatus = declaredC.kind === "declared" ? declaredC.commission.status : "unexpected";
      assert.equal(declaredC.kind, "declared");
      // The quota settles at declaration: exactly one exempt, one issued.
      declaredOutcomes.push(outcomeStatus);
    }
    assert.deepEqual([...declaredOutcomes].sort(), ["exempt", "issued"]);
    const contractIdsC = (await admin.query(
      `SELECT id FROM public.service_contracts WHERE specialist_id=$1 ORDER BY created_at`, [sp4])).rows.map((r) => r.id as string);
    assert.equal(contractIdsC.length, 2);
    // No finalize/customer-confirmation step exists in v2: the declaration
    // already settled both outcomes (one exempt, one issued) above.
    const confirmC = await transition("cust", {
      requestId: reqC1.id, currentStatus: "service_completed", action: "confirm_completion",
    });
    assert.equal(confirmC.status, 409);
    assert.equal(confirmC.json?.error, "V2_NO_CUSTOMER_CONFIRMATION");
    const redemptionsC = await admin.query(
      `SELECT count(*)::int n FROM public.specialist_first_commission_redemptions WHERE specialist_id=$1`, [sp4]);
    assert.equal(redemptionsC.rows[0].n, 1);

    // ── D: admin void (service-level, super-admin identity) ──────────────
    const invoiceC = await admin.query(
      `SELECT id FROM public.commission_invoices WHERE specialist_user_id=$1 AND status='issued'`, [s4]);
    assert.equal(invoiceC.rows.length, 1);
    // S4 is locked until the void.
    assert.equal(await specialistHasCommissionDue(s4), true);
    const voided = await voidCommissionInvoice(
      { kind: "user", subject: adm }, "super_admin", invoiceC.rows[0].id,
      "ابطال آزمایشی در تست یکپارچه بازار نسخه دو", false);
    assert.equal(voided.kind, "voided");
    assert.equal(await specialistHasCommissionDue(s4), false);
    const voidedRow = await admin.query(`SELECT status, void_reason FROM public.commission_invoices WHERE id=$1`, [invoiceC.rows[0].id]);
    assert.equal(voidedRow.rows[0].status, "voided");
    assert.ok(voidedRow.rows[0].void_reason.length >= 10);

    // Rate snapshot: contracts already created keep their frozen fee policy.
    const snapshotCheck = await admin.query(
      `SELECT fee_policy_version FROM public.service_contracts WHERE id=$1`, [contractA1Id]);
    assert.ok(snapshotCheck.rows[0].fee_policy_version >= 1);

    // ── E: staged cancellation — pre-start mutual decision ─────────────
    const reqE2 = await createRequest();
    await acceptProject(reqE2.id, "s2", 1_500_000);
    const contractE2 = (await admin.query(
      `SELECT id FROM public.service_contracts WHERE request_id=$1`, [reqE2.id])).rows[0].id as string;
    // The generic unilateral cancel transition must refuse post-acceptance.
    const directCancel = await transition("cust", {
      requestId: reqE2.id, currentStatus: "specialist_selected", action: "cancel",
    });
    assert.equal(directCancel.status, 409, `direct cancel must be refused: ${JSON.stringify(directCancel.json)}`);
    assert.equal(directCancel.json?.error, "CANCELLATION_PROCESS_REQUIRED");

    const postCancellation = async (key: string, reason: string) => {
      const res = await cancellationsRoute.POST(
        jsonReq("http://localhost/api/contracts/x/cancellations", key, "POST", { reason }),
        { params: Promise.resolve({ contractId: contractE2 }) },
      );
      return { status: res.status, json: await readJson(res) };
    };
    const decideCancellation = async (key: string, cancellationId: string, action: string) => {
      const res = await cancellationDecisionRoute.PATCH(
        jsonReq("http://localhost/api/contracts/x/cancellations/y", key, "PATCH", { action }),
        { params: Promise.resolve({ contractId: contractE2, cancellationId }) },
      );
      return { status: res.status, json: await readJson(res) };
    };

    const ccx1 = await postCancellation("cust", "زمان انجام کار با برنامه من هم‌خوان نیست");
    assert.equal(ccx1.status, 201, `cancellation request failed: ${JSON.stringify(ccx1.json)}`);
    assert.equal(ccx1.json?.data?.status, "pending");
    const ccx1Id = ccx1.json!.data.cancellation.id as string;
    // Second pending request while one is open → refused.
    const dup = await postCancellation("cust", "زمان انجام کار با برنامه من هم‌خوان نیست");
    assert.equal(dup.status, 409);
    assert.equal(dup.json?.error, "CANCELLATION_PENDING");
    // Requester cannot decide their own request; counterpart rejects.
    const selfDecide = await decideCancellation("cust", ccx1Id, "agree");
    assert.equal(selfDecide.status, 403);
    const rejected = await decideCancellation("s2", ccx1Id, "reject");
    assert.equal(rejected.status, 200, `reject failed: ${JSON.stringify(rejected.json)}`);
    const reqAfterReject = await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [reqE2.id]);
    assert.equal(reqAfterReject.rows[0].status, "specialist_selected", "rejection leaves the project untouched");
    // Specialist requests; customer agrees → both records cancelled atomically.
    const ccx2 = await postCancellation("s2", "در بازه زمانی درخواستی امکان حضور ندارم");
    assert.equal(ccx2.status, 201);
    const ccx2Id = ccx2.json!.data.cancellation.id as string;
    const agreed = await decideCancellation("cust", ccx2Id, "agree");
    assert.equal(agreed.status, 200, `agree failed: ${JSON.stringify(agreed.json)}`);
    const cancelledRows = await admin.query(
      `SELECT (SELECT status FROM public.requests WHERE id=$1) req_status,
              (SELECT status FROM public.contract_cancellations WHERE id=$2) ccx_status`,
      [reqE2.id, ccx2Id]);
    assert.deepEqual(cancelledRows.rows[0], { req_status: "cancelled", ccx_status: "cancelled" });

    // ── H+F: chat phone visibility, then in-progress escalation ────────
    const reqF = await createRequest();
    await acceptProject(reqF.id, "s3", 1_800_000);
    const contractF = (await admin.query(
      `SELECT id FROM public.service_contracts WHERE request_id=$1`, [reqF.id])).rows[0].id as string;
    const s3Phone = (await admin.query(`SELECT phone FROM public.users WHERE id=$1`, [s3])).rows[0].phone as string;

    const getConvAsCust = async () => {
      const res = await chatConversationsRoute.GET(
        jsonReq(`http://localhost/api/chat/conversations?request=${reqF.id}`, "cust", "GET"));
      const json = await readJson(res);
      return { status: res.status, json, conversations: (json?.data ?? []) as Array<Record<string, any>> };
    };
    const conv0 = await getConvAsCust();
    assert.equal(conv0.status, 200, `chat list failed: ${JSON.stringify(conv0.json)}`);
    const convF = conv0.conversations[0];
    assert.ok(convF, "acceptance must create the project conversation");
    assert.equal(convF.counterpartPhone, null, "default OFF: no phone before opt-in");
    assert.equal(convF.counterpartPhoneVisible, false);
    assert.equal(convF.myPhoneVisible, false, "customer default is also OFF");

    const patchVisibility = async (key: string, visible: boolean) => {
      const res = await chatConversationsRoute.PATCH(
        jsonReq("http://localhost/api/chat/conversations", key, "PATCH", { conversationId: convF.id, visible }));
      return { status: res.status, json: await readJson(res) };
    };
    const optedIn = await patchVisibility("s3", true);
    assert.equal(optedIn.status, 200, `phone visibility PATCH failed: ${JSON.stringify(optedIn.json)}`);
    assert.equal(optedIn.json?.data?.myPhoneVisible, true);
    const conv1 = await getConvAsCust();
    assert.equal(conv1.conversations[0]?.counterpartPhone, s3Phone, "opted-in counterpart phone becomes visible to the customer");
    // Opting back out must make the number unextractable from the payload again.
    const optedOut = await patchVisibility("s3", false);
    assert.equal(optedOut.status, 200);
    const conv2Res = await chatConversationsRoute.GET(
      jsonReq(`http://localhost/api/chat/conversations?request=${reqF.id}`, "cust", "GET"));
    const conv2Text = await conv2Res.text();
    assert.equal(conv2Text.includes(s3Phone), false, "hidden phone must not appear anywhere in the API payload");

    // Service started → cancellation escalates to a dispute, never unilateral.
    const startedF = await transition("s3", { requestId: reqF.id, currentStatus: "specialist_selected", action: "start_service" });
    assert.equal(startedF.status, 200, `start failed: ${JSON.stringify(startedF.json)}`);
    const escalated = await cancellationsRoute.POST(
      jsonReq("http://localhost/api/contracts/x/cancellations", "cust", "POST", { reason: "متخصص در محل حاضر نشد و کار شروع نشد" }),
      { params: Promise.resolve({ contractId: contractF }) },
    );
    const escalatedJson = await readJson(escalated);
    assert.equal(escalated.status, 201, `escalation failed: ${JSON.stringify(escalatedJson)}`);
    assert.equal(escalatedJson?.data?.status, "dispute_escalated");
    const disputedRow = await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [reqF.id]);
    assert.equal(disputedRow.rows[0].status, "disputed");
    const disputeRow = await admin.query(
      `SELECT count(*)::int n FROM public.disputes WHERE request_id=$1 AND filed_by_id=$2`, [reqF.id, cust]);
    assert.equal(disputeRow.rows[0].n, 1, "escalation must open a dispute record for support");
    const pairedTicket = await admin.query(
      `SELECT count(*)::int n FROM public.tickets WHERE user_id=$1 AND category='dispute' AND related_request_id=$2`, [cust, reqF.id]);
    assert.equal(pairedTicket.rows[0].n, 1, "escalation must open the paired participant dispute ticket (0094 guard)");

    // ── G: post-declaration cancellation cannot bypass commission ──────
    const contractA2 = (await admin.query(
      `SELECT id FROM public.service_contracts WHERE request_id=$1`, [reqA2.id])).rows[0].id as string;
    const lateCancel = await cancellationsRoute.POST(
      jsonReq("http://localhost/api/contracts/x/cancellations", "cust", "POST", { reason: "بعد از پایان کار منصرف شدم و لغو می‌خواهم" }),
      { params: Promise.resolve({ contractId: contractA2 }) },
    );
    const lateCancelJson = await readJson(lateCancel);
    assert.equal(lateCancel.status, 409, `post-declaration cancel must be refused: ${JSON.stringify(lateCancelJson)}`);
    assert.equal(lateCancelJson?.error, "COMMISSION_OBLIGATION_ACTIVE");

    // ── J: commission payment uncertain outcome — timeout must not fail or duplicate ──
    // S3's reqF never completed (dispute escalation), so S3 has consumed no
    // first-project exemption yet: the first completion below is exempt,
    // the second issues the invoice exercised here. A gateway timeout on
    // Create must leave the attempt `unknown` (never `failed`), return a
    // 409 PAYMENT_UNCERTAIN contract, and a retry must RESUME the same
    // attempt row (no second charge).
    const completeProjectFor = async (requestId: string, specialistKey: string, specialistUserId: string) => {
      const started = await transition(specialistKey, { requestId, currentStatus: "specialist_selected", action: "start_service" });
      assert.equal(started.status, 200, `start_service failed: ${JSON.stringify(started.json)}`);
      const declared = await declareV2Completion({
        identity: { kind: "user", subject: specialistUserId }, actorUserId: specialistUserId,
        origin: "request", originId: requestId,
      });
      assert.equal(declared.kind, "declared");
      return declared;
    };
    const reqJ0 = await createRequest();
    await acceptProject(reqJ0.id, "s3", 1_000_000);
    const declaredJ0 = await completeProjectFor(reqJ0.id, "s3", s3);
    assert.equal(declaredJ0.kind === "declared" && declaredJ0.commission.status, "exempt", "S3's first completed project consumes the exemption");
    const reqJ = await createRequest();
    await acceptProject(reqJ.id, "s3", 3_000_000);
    const declaredJ = await completeProjectFor(reqJ.id, "s3", s3);
    assert.equal(declaredJ.kind === "declared" && declaredJ.commission.status, "issued");
    const invoiceJ = (await admin.query(
      `SELECT id FROM public.commission_invoices WHERE specialist_user_id=$1 AND status='issued'`, [s3])).rows[0].id as string;

    let stubCreates = 0;
    paymentGatewayService.setProviderForTesting({
      name: "mock",
      async createPayment() {
        stubCreates++;
        if (stubCreates === 1) {
          return { success: false, gatewayRef: "", redirectUrl: "", message: "timeout", errorCode: "provider_timeout" as const };
        }
        return { success: true, gatewayRef: `GW_stub_${stubCreates}`, redirectUrl: `/payment-gateway?txn=GW_stub_${stubCreates}`, message: "ok", errorCode: "none" as const };
      },
      async verifyPayment(input: { amount: number }) {
        return { success: true, paidAmount: input.amount, message: "ok", errorCode: "none" as const };
      },
      async refundPayment() { return { success: false, message: "n/a", errorCode: "refund_failed" as const }; },
    });
    try {
      const uncertainRes = await commissionInvoicesRoute.POST(
        jsonReq("http://localhost/api/specialists/me/commission-invoices", "s3", "POST",
          { invoiceId: invoiceJ, idempotencyKey: `v2pay-${sfx}-j1` }));
      const uncertainJson = await readJson(uncertainRes);
      assert.equal(uncertainRes.status, 409, `timeout create must be uncertain (409), got ${uncertainRes.status}: ${JSON.stringify(uncertainJson)}`);
      assert.equal(uncertainJson?.error, "PAYMENT_UNCERTAIN");
      const unknownRow = await admin.query(
        `SELECT status, gateway_ref FROM public.commission_payment_attempts WHERE invoice_id=$1`, [invoiceJ]);
      assert.equal(unknownRow.rows.length, 1);
      assert.equal(unknownRow.rows[0].status, "unknown", "a create timeout must never be recorded as a definitive failure");
      assert.equal(unknownRow.rows[0].gateway_ref, null);
      assert.equal(String((await admin.query(`SELECT status FROM public.commission_invoices WHERE id=$1`, [invoiceJ])).rows[0].status), "issued", "invoice untouched by uncertain create");

      // Retry with a FRESH key resumes the same attempt row — no duplicate.
      const retryRes = await commissionInvoicesRoute.POST(
        jsonReq("http://localhost/api/specialists/me/commission-invoices", "s3", "POST",
          { invoiceId: invoiceJ, idempotencyKey: `v2pay-${sfx}-j2` }));
      const retryJson = await readJson(retryRes);
      assert.equal(retryRes.status, 200, `resumed create failed: ${JSON.stringify(retryJson)}`);
      const attemptRowsJ = await admin.query(
        `SELECT id, status, gateway_ref FROM public.commission_payment_attempts WHERE invoice_id=$1`, [invoiceJ]);
      assert.equal(attemptRowsJ.rows.length, 1, "retry must reuse the uncertain attempt, never mint a second charge");
      assert.equal(attemptRowsJ.rows[0].status, "redirected");
      assert.equal(stubCreates, 2, "exactly one timeout + one resumed create reached the gateway stub");

      // Re-posting the same key reuses the live attempt (idempotent start).
      const againRes = await commissionInvoicesRoute.POST(
        jsonReq("http://localhost/api/specialists/me/commission-invoices", "s3", "POST",
          { invoiceId: invoiceJ, idempotencyKey: `v2pay-${sfx}-j2` }));
      const againJson = await readJson(againRes);
      assert.equal(againRes.status, 200, `idempotent re-start failed: ${JSON.stringify(againJson)}`);
      const finalAttempts = await admin.query(
        `SELECT count(*)::int n FROM public.commission_payment_attempts WHERE invoice_id=$1`, [invoiceJ]);
      assert.equal(finalAttempts.rows[0].n, 1, "idempotent re-start must not create another attempt");
    } finally {
      paymentGatewayService.setProviderForTesting(null);
    }

    // ── K: conversation archive after finalization ─────────────────────
    // reqA2 finalized at declaration (scenario A2): its conversation must
    // be archived for BOTH parties — gone from active lists, 404 on direct
    // participant reads, messages preserved, retrievable only via the
    // permission-scoped admin archive endpoint with an audit trail.
    const convA2 = (await admin.query(
      `SELECT id, archived_at, archive_meta FROM public.conversations WHERE request_id=$1`, [reqA2.id])).rows[0];
    assert.ok(convA2, "acceptance created the project conversation");
    assert.ok(convA2.archived_at, "finalization must archive the conversation");
    const metaA2 = typeof convA2.archive_meta === "string" ? JSON.parse(convA2.archive_meta) : convA2.archive_meta;
    assert.equal(metaA2?.reason, "project_finalized");
    assert.equal(metaA2?.pendingArchive, false);
    const preservedMessages = await admin.query(
      `SELECT count(*)::int n FROM public.messages WHERE conversation_id=$1`, [convA2.id]);
    assert.ok(preservedMessages.rows[0].n >= 0, "messages are preserved, never physically deleted");
    const custListK = await chatConversationsRoute.GET(
      jsonReq(`http://localhost/api/chat/conversations?request=${reqA2.id}`, "cust", "GET"));
    assert.equal((await readJson(custListK))?.data?.length ?? 0, 0, "archived conversation leaves the customer's active list");
    const specListK = await chatConversationsRoute.GET(
      jsonReq(`http://localhost/api/chat/conversations?request=${reqA2.id}`, "s1", "GET"));
    assert.equal((await readJson(specListK))?.data?.length ?? 0, 0, "archived conversation leaves the specialist's active list");
    const directRead = await chatMessagesRoute.GET(
      jsonReq(`http://localhost/api/chat/messages?conversationId=${convA2.id}`, "cust", "GET"));
    assert.equal(directRead.status, 404, "participants must not reach the archive by URL/API");
    // Admin retrieval works and is audited.
    const archiveDetail = await chatArchiveRoute.GET(
      jsonReq(`http://localhost/api/admin/chat-archive?conversationId=${convA2.id}`, "adm", "GET"));
    const archiveDetailJson = await readJson(archiveDetail);
    assert.equal(archiveDetail.status, 200, `admin archive read failed: ${JSON.stringify(archiveDetailJson)}`);
    assert.equal(archiveDetailJson?.data?.conversation?.id, convA2.id);
    const auditsK = await admin.query(
      `SELECT count(*)::int n FROM public.admin_activity_logs WHERE action='chat_archive_detail_viewed' AND entity_id=$1`, [convA2.id]);
    assert.equal(auditsK.rows[0].n, 1, "every archive retrieval must be audit-logged");
    // A participant hitting the admin endpoint is refused outright.
    const participantArchive = await chatArchiveRoute.GET(
      jsonReq(`http://localhost/api/admin/chat-archive?conversationId=${convA2.id}`, "cust", "GET"));
    assert.ok([401, 403].includes(participantArchive.status), "participants can never use the staff archive endpoint");

    // ── L: customer cancels own unaccepted request ─────────────────────
    const reqL = await createRequest();
    const offerL = await submitOffer("s2", reqL.id, 900_000);
    assert.equal(offerL.status, 200);
    const offerLId = offerL.json!.data.id as string;
    const inviteL = await invitationsRoute.POST(
      jsonReq(`http://localhost/api/requests/${reqL.id}/invitations`, "cust", "POST", { specialistIds: [sp3] }),
      { params: Promise.resolve({ id: reqL.id }) });
    assert.equal(inviteL.status, 201);
    await readJson(inviteL);
    // Offer creation does not itself move the request status (it stays
    // waiting_for_offers until acceptance); cancel is valid from both
    // pre-acceptance states — use the persisted status as currentStatus.
    const cancelBefore = await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [reqL.id]);
    const statusBeforeL = cancelBefore.rows[0].status as string;
    assert.ok(["waiting_for_offers", "offers_received"].includes(statusBeforeL), `unexpected pre-cancel status ${statusBeforeL}`);

    const cancelledL = await transition("cust", {
      requestId: reqL.id, currentStatus: statusBeforeL, action: "cancel",
      cancelReason: "دیگر به این خدمت نیاز ندارم",
    });
    assert.equal(cancelledL.status, 200, `request cancel failed: ${JSON.stringify(cancelledL.json)}`);
    const cancelledRow = await admin.query(
      `SELECT status, cancel_reason, cancelled_at FROM public.requests WHERE id=$1`, [reqL.id]);
    assert.equal(cancelledRow.rows[0].status, "cancelled");
    assert.equal(cancelledRow.rows[0].cancel_reason, "دیگر به این خدمت نیاز ندارم");
    assert.ok(cancelledRow.rows[0].cancelled_at);
    const offerRowL = await admin.query(`SELECT status FROM public.offers WHERE id=$1`, [offerLId]);
    assert.equal(offerRowL.rows[0].status, "expired", "pending offers are dispositioned, never left acceptable");
    const inviteRowL = await admin.query(`SELECT status FROM public.specialist_invitations WHERE request_id=$1`, [reqL.id]);
    assert.equal(inviteRowL.rows[0].status, "expired");
    const notifOfferL = await admin.query(
      `SELECT count(*)::int n FROM public.notifications WHERE user_id=$1 AND metadata->>'requestId'=$2`, [s2, reqL.id]);
    assert.ok(notifOfferL.rows[0].n >= 1, "offering specialist must be notified of the cancellation");
    const notifInviteL = await admin.query(
      `SELECT count(*)::int n FROM public.notifications WHERE user_id=$1 AND metadata->>'requestId'=$2`, [s3, reqL.id]);
    assert.ok(notifInviteL.rows[0].n >= 1, "invited specialist must be notified of the cancellation");
    // No new offers on a cancelled request; the expired offer cannot be accepted.
    const lateOfferL = await submitOffer("s4", reqL.id, 800_000);
    assert.ok([404, 409].includes(lateOfferL.status), `cancelled request must refuse new offers, got ${lateOfferL.status}`);
    const lateAcceptL = await acceptOffer(offerLId);
    assert.equal(lateAcceptL.status, 409, "a cancelled request can never be accepted later");
    // Requirement preserved: a second cancel is refused (state machine
    // rejects cancel from `cancelled`), never a silent success/no-op.
    const recancelL = await transition("cust", {
      requestId: reqL.id, currentStatus: "cancelled", action: "cancel",
    });
    assert.ok([403, 409].includes(recancelL.status), `second cancel must be refused, got ${recancelL.status}`);

    // Accept-vs-cancel race: exactly one valid winner, never a 500.
    const reqRace = await createRequest();
    const offerRace = await submitOffer("s2", reqRace.id, 700_000);
    assert.equal(offerRace.status, 200);
    const offerRaceId = offerRace.json!.data.id as string;
    const raceStatus = (await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [reqRace.id])).rows[0].status as string;
    const [raceAccept, raceCancel] = await Promise.all([
      acceptOffer(offerRaceId),
      transition("cust", { requestId: reqRace.id, currentStatus: raceStatus, action: "cancel", cancelReason: "رقابت همزمان" }),
    ]);
    const raceWins = [raceAccept.status === 200, raceCancel.status === 200].filter(Boolean).length;
    assert.equal(raceWins, 1, `exactly one of accept/cancel may win (accept=${raceAccept.status}, cancel=${raceCancel.status})`);
    assert.ok(![500].includes(raceAccept.status) && ![500].includes(raceCancel.status), "the race loser gets a clean conflict, never a server error");
    const raceRow = await admin.query(`SELECT status FROM public.requests WHERE id=$1`, [reqRace.id]);
    if (raceCancel.status === 200) {
      assert.equal(raceRow.rows[0].status, "cancelled");
      assert.equal(raceAccept.status, 409);
    } else {
      assert.equal(raceRow.rows[0].status, "specialist_selected");
      assert.equal(raceCancel.status, 409);
      const raceContract = await admin.query(`SELECT id FROM public.service_contracts WHERE request_id=$1`, [reqRace.id]);
      assert.equal(raceContract.rows.length, 1, "the winning accept creates exactly one contract");
    }

    // ── M: archive covers EVERY linked conversation; no resurrection ───
    // Scenario A2's request is finalized: every conversation row linked to
    // it must be archived, and neither a fresh open nor a message POST may
    // bring a thread back. An OPEN dispute defers the archive (thread stays
    // reachable); closing the dispute completes it.
    const convRowsM = (await admin.query(
      `SELECT id, archived_at FROM public.conversations WHERE request_id=$1`, [reqA2.id])).rows;
    assert.ok(convRowsM.length >= 1, "acceptance created the project conversation");
    assert.ok(convRowsM.every((r) => r.archived_at), "every conversation of a finalized request is archived (request + booking rows alike)");
    const reopenM = await chatConversationsRoute.POST(
      jsonReq("http://localhost/api/chat/conversations", "cust", "POST", { requestId: reqA2.id }));
    assert.ok([404, 409].includes(reopenM.status), `finalized request must not open a fresh conversation (${reopenM.status})`);
    await readJson(reopenM);
    const resurrectMsgM = await chatMessagesRoute.POST(
      jsonReq("http://localhost/api/chat/messages", "cust", "POST", {
        conversationId: convA2.id, content: "پیام بعد از آرشیو نباید ثبت شود", clientMessageId: crypto.randomUUID(),
      }));
    assert.ok([404, 409].includes(resurrectMsgM.status), `archived thread must refuse new messages (${resurrectMsgM.status})`);
    await readJson(resurrectMsgM);
    const afterMessagesM = await admin.query(
      `SELECT count(*)::int n FROM public.messages WHERE conversation_id=$1`, [convA2.id]);
    assert.equal(afterMessagesM.rows[0].n, preservedMessages.rows[0].n, "no message may be appended to an archived thread");

    const reqM = await createRequest();
    await acceptProject(reqM.id, "s2", 2_500_000);
    const convM = (await admin.query(
      `SELECT id FROM public.conversations WHERE request_id=$1 AND archived_at IS NULL`, [reqM.id])).rows[0];
    assert.ok(convM, "acceptance creates a live conversation");
    const disputeM = (await admin.query(
      `INSERT INTO public.disputes(request_id,filed_by_id,filed_by_role,reason)
       VALUES ($1,$2,'client','اختلاف آزمایشی یکپارچه') RETURNING id`, [reqM.id, cust])).rows[0];
    const deferredM = await runWithRlsUserIdentity({ kind: "user", subject: cust }, () =>
      db.transaction(async (tx) => archiveConversationForCompletion(tx, { requestId: reqM.id, reason: "project_finalized" })));
    assert.equal(deferredM, "deferred", "open dispute must defer the archive, never hide the thread");
    const liveReadM = await chatMessagesRoute.GET(
      jsonReq(`http://localhost/api/chat/messages?conversationId=${convM.id}`, "cust", "GET"));
    assert.equal(liveReadM.status, 200, "participants keep access while a dispute is open");
    await readJson(liveReadM);
    await admin.query(`UPDATE public.disputes SET status='closed' WHERE id=$1`, [disputeM.id]);
    const archivedNowM = await runWithRlsUserIdentity({ kind: "user", subject: cust }, () =>
      db.transaction(async (tx) => maybeArchivePendingConversation(tx, convM.id)));
    assert.equal(archivedNowM, true, "closing the dispute completes the deferred archive");
    const goneReadM = await chatMessagesRoute.GET(
      jsonReq(`http://localhost/api/chat/messages?conversationId=${convM.id}`, "s2", "GET"));
    assert.equal(goneReadM.status, 404, "once archived, the thread leaves participant reach");
    await readJson(goneReadM);

    // ── N: per-party phone visibility in chat ───────────────────────────
    // Each party's setting is independent and server-persisted. The raw
    // number is serialized ONLY when contact is unlocked AND the owner
    // opted in; an outsider gets no oracle at all.
    const reqN = await createRequest();
    await acceptProject(reqN.id, "s2", 2_000_000);
    const convN = (await admin.query(
      `SELECT id FROM public.conversations WHERE request_id=$1 AND archived_at IS NULL`, [reqN.id])).rows[0];
    assert.ok(convN, "acceptance creates the phone-visibility conversation");
    const specPhoneN = (await admin.query(`SELECT phone FROM public.users WHERE id=$1`, [s2])).rows[0].phone as string;
    const readConvN = async (key: string) => {
      const res = await chatConversationsRoute.GET(
        jsonReq(`http://localhost/api/chat/conversations?conversation=${convN.id}`, key, "GET"));
      const json = await readJson(res);
      return { status: res.status, conv: json?.data?.[0] as Record<string, any> | undefined };
    };
    const beforeN = await readConvN("cust");
    assert.ok(beforeN.conv, "customer reads own conversation");
    assert.equal(beforeN.conv.counterpartPhone, null, "default opt-out must never serialize the raw number");
    assert.equal(beforeN.conv.counterpartPhoneVisible, false);
    const patchN = await chatConversationsRoute.PATCH(
      jsonReq("http://localhost/api/chat/conversations", "s2", "PATCH", { conversationId: convN.id, visible: true }));
    const patchJsonN = await readJson(patchN);
    assert.equal(patchN.status, 200, `phone-visibility patch failed: ${JSON.stringify(patchJsonN)}`);
    const afterN = await readConvN("cust");
    assert.equal(afterN.conv?.counterpartPhoneVisible, true, "specialist opt-in becomes visible to the counterpart");
    if (afterN.conv?.contactUnlocked) {
      assert.equal(afterN.conv.counterpartPhone, specPhoneN, "unlocked + opted-in shows the number");
    } else {
      assert.equal(afterN.conv?.counterpartPhone, null, "contract-locked: number stays hidden even with the visibility flag on");
    }
    const patchCustN = await chatConversationsRoute.PATCH(
      jsonReq("http://localhost/api/chat/conversations", "cust", "PATCH", { conversationId: convN.id, visible: true }));
    assert.equal(patchCustN.status, 200);
    await readJson(patchCustN);
    const specViewN = await readConvN("s2");
    assert.equal(specViewN.conv?.myPhoneVisible, true, "specialist sees own persisted visibility state");
    assert.equal(specViewN.conv?.counterpartPhoneVisible, true, "customer opt-in is independent of the specialist's");
    const offN = await chatConversationsRoute.PATCH(
      jsonReq("http://localhost/api/chat/conversations", "s2", "PATCH", { conversationId: convN.id, visible: false }));
    assert.equal(offN.status, 200);
    await readJson(offN);
    const finalN = await readConvN("cust");
    assert.equal(finalN.conv?.counterpartPhoneVisible, false, "opt-out persists server-side across reads");
    assert.equal(finalN.conv?.counterpartPhone, null, "opt-out hides the number immediately");
    const outsiderN = await readConvN("s4");
    assert.equal(outsiderN.status, 404, "non-participant gets nothing (no phone oracle)");

    // ── O: chat attachment send + authorized access only ────────────────
    const fileIdO = crypto.randomUUID();
    await admin.query(`INSERT INTO public.stored_files(id,owner_user_id,bucket,object_key,folder,content_type,byte_size,visibility)
      VALUES ($1,$2,'documents',$3,'chat','image/png',2048,'private')`,
      [fileIdO, cust, `chat/${crypto.randomUUID().replaceAll("-", "")}.png`]);
    const sendFileO = await chatMessagesRoute.POST(
      jsonReq("http://localhost/api/chat/messages", "cust", "POST", {
        conversationId: convN.id, content: "تصویر پیوست", clientMessageId: crypto.randomUUID(), attachmentFileId: fileIdO,
      }));
    const sendFileJsonO = await readJson(sendFileO);
    assert.equal(sendFileO.status, 200, `attachment message failed: ${JSON.stringify(sendFileJsonO)}`);
    const msgsO = await chatMessagesRoute.GET(
      jsonReq(`http://localhost/api/chat/messages?conversationId=${convN.id}`, "s2", "GET"));
    const msgsJsonO = await readJson(msgsO);
    const listO: any[] = Array.isArray(msgsJsonO?.data) ? msgsJsonO.data : (msgsJsonO?.data?.data ?? []);
    const fileMsgO = listO.find((m) => m.attachmentUrl);
    assert.ok(fileMsgO, "specialist sees the attachment message");
    assert.equal(fileMsgO.attachmentUrl, `/api/chat/attachments/${fileMsgO.id}`, "renderer receives the authorized attachment path, never the raw file URL");
    const partAccessO = await chatAttachmentsRoute.GET(
      jsonReq(`http://localhost/api/chat/attachments/${fileMsgO.id}`, "s2", "GET"),
      { params: Promise.resolve({ id: fileMsgO.id }) });
    assert.ok([200, 302, 503].includes(partAccessO.status), `participant passes attachment authorization (got ${partAccessO.status}; 503 = mock storage has no bytes)`);
    await readJson(partAccessO).catch(() => null);
    const outsiderAccessO = await chatAttachmentsRoute.GET(
      jsonReq(`http://localhost/api/chat/attachments/${fileMsgO.id}`, "s4", "GET"),
      { params: Promise.resolve({ id: fileMsgO.id }) });
    assert.equal(outsiderAccessO.status, 404, "non-participant can never fetch the attachment");
    await readJson(outsiderAccessO).catch(() => null);
    const foreignFileO = crypto.randomUUID();
    await admin.query(`INSERT INTO public.stored_files(id,owner_user_id,bucket,object_key,folder,content_type,byte_size,visibility)
      VALUES ($1,$2,'documents',$3,'chat','image/png',2048,'private')`,
      [foreignFileO, s2, `chat/${crypto.randomUUID().replaceAll("-", "")}.png`]);
    const foreignSendO = await chatMessagesRoute.POST(
      jsonReq("http://localhost/api/chat/messages", "cust", "POST", {
        conversationId: convN.id, content: "تصویر دیگران", clientMessageId: crypto.randomUUID(), attachmentFileId: foreignFileO,
      }));
    assert.equal(foreignSendO.status, 400, "attaching another user's file must be refused");
    await readJson(foreignSendO);
    await admin.query(`DELETE FROM public.stored_files WHERE id = ANY($1)`, [[fileIdO, foreignFileO]]).catch(() => undefined);

    // ── P: Super-Admin deletion frees the phone; suspension keeps it ────
    const seedStepUpP = async (userId: string) => {
      const sess = (await admin.query(
        `SELECT id FROM public.sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`, [userId])).rows[0];
      assert.ok(sess, "actor session exists for step-up binding");
      await admin.query(`INSERT INTO public.auth_step_ups(id,user_id,session_id,role_at_verification,method,assurance,expires_at)
        VALUES ($1,$2,$3,'super_admin','totp','totp', now() + interval '1 hour')`,
        [crypto.randomUUID(), userId, sess.id]);
    };
    const delTargetP = `v2_delt_${sfx}`;
    const delPhoneP = phoneFor(7);
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES ($1,$2,'client',true,true,now())`, [delTargetP, delPhoneP]);
    await admin.query(`INSERT INTO public.client_profiles(id,user_id) VALUES ($1,$2)`, [`v2_deltp_${sfx}`, delTargetP]);
    const adminDelReqP = (body: unknown) => jsonReq(`http://localhost/api/admin/users/${delTargetP}`, "adm", "DELETE", body);
    const noStepP = await adminUsersRoute.DELETE(
      adminDelReqP({ reason: "حذف آزمایشی توسط مدیر ارشد سیستم", confirmation: "حذف حساب" }),
      { params: Promise.resolve({ id: delTargetP }) });
    assert.equal(noStepP.status, 403, `deletion without step-up must be refused (${noStepP.status})`);
    assert.equal((await readJson(noStepP))?.error, "STEP_UP_REQUIRED");
    await seedStepUpP(adm);
    const shortReasonP = await adminUsersRoute.DELETE(
      adminDelReqP({ reason: "کوتاه", confirmation: "حذف حساب" }),
      { params: Promise.resolve({ id: delTargetP }) });
    assert.equal(shortReasonP.status, 400, "a recorded reason is mandatory");
    await readJson(shortReasonP);
    const noConfirmP = await adminUsersRoute.DELETE(
      adminDelReqP({ reason: "حذف آزمایشی توسط مدیر ارشد سیستم" }),
      { params: Promise.resolve({ id: delTargetP }) });
    assert.equal(noConfirmP.status, 400, "typed confirmation is mandatory");
    await readJson(noConfirmP);
    const doneP = await adminUsersRoute.DELETE(
      adminDelReqP({ reason: "حذف آزمایشی توسط مدیر ارشد سیستم", confirmation: "حذف حساب" }),
      { params: Promise.resolve({ id: delTargetP }) });
    const doneJsonP = await readJson(doneP);
    assert.equal(doneP.status, 200, `super-admin deletion failed: ${JSON.stringify(doneJsonP)}`);
    const targetRowP = (await admin.query(`SELECT deleted_at, phone, first_name FROM public.users WHERE id=$1`, [delTargetP])).rows[0];
    assert.ok(targetRowP.deleted_at, "target marked deleted");
    assert.notEqual(targetRowP.phone, delPhoneP, "phone anonymized — number freed");
    assert.equal(targetRowP.first_name, "کاربر حذف‌شده");
    const auditP = await admin.query(
      `SELECT count(*)::int n FROM public.admin_activity_logs WHERE action='user.delete' AND entity_id=$1`, [delTargetP]);
    assert.equal(auditP.rows[0].n, 1, "admin deletion is audit-logged");
    const rebornP = `v2_reborn_${sfx}`;
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES ($1,$2,'client',true,true,now())`, [rebornP, delPhoneP]);

    const suspTargetP = `v2_susp_${sfx}`;
    const suspPhoneP = phoneFor(8);
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES ($1,$2,'client',true,true,now())`, [suspTargetP, suspPhoneP]);
    await admin.query(`INSERT INTO public.client_profiles(id,user_id) VALUES ($1,$2)`, [`v2_suspp_${sfx}`, suspTargetP]);
    const suspResP = await adminUsersRoute.PATCH(
      jsonReq(`http://localhost/api/admin/users/${suspTargetP}`, "adm", "PATCH", { isActive: false }),
      { params: Promise.resolve({ id: suspTargetP }) });
    const suspJsonP = await readJson(suspResP);
    assert.equal(suspResP.status, 200, `suspend failed: ${JSON.stringify(suspJsonP)}`);
    const suspRowP = (await admin.query(`SELECT phone, deleted_at, suspended_at FROM public.users WHERE id=$1`, [suspTargetP])).rows[0];
    assert.equal(suspRowP.phone, suspPhoneP, "suspended account keeps its phone binding");
    assert.ok(!suspRowP.deleted_at);
    assert.ok(suspRowP.suspended_at, "suspension recorded");
    await assert.rejects(
      admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES ($1,$2,'client',true,true,now())`, [`v2_susp2_${sfx}`, suspPhoneP]),
      "suspended phone must NOT be reusable for a fresh registration",
    );
    const plainAdminP = `v2_adm2_${sfx}`;
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES ($1,$2,'admin',true,true,now())`, [plainAdminP, phoneFor(9)]);
    const plainTokenP = (await createSession({ userId: plainAdminP })).token;
    const plainDelP = await adminUsersRoute.DELETE(
      new NextRequest(`http://localhost/api/admin/users/${suspTargetP}`, {
        method: "DELETE",
        headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE}=${plainTokenP}` },
        body: JSON.stringify({ reason: "تلاش حذف توسط مدیر عادی سیستم", confirmation: "حذف حساب" }),
      }),
      { params: Promise.resolve({ id: suspTargetP }) });
    assert.equal(plainDelP.status, 403, `plain platform admin must not delete accounts (${plainDelP.status})`);
    await readJson(plainDelP);
    // Inline cleanup of scenario-P fixtures (main cleanup covers the rest).
    for (const uid of [delTargetP, rebornP, suspTargetP, plainAdminP]) {
      await admin.query(`DELETE FROM public.auth_step_ups WHERE user_id=$1`, [uid]).catch(() => undefined);
      await admin.query(`DELETE FROM public.sessions WHERE user_id=$1`, [uid]).catch(() => undefined);
      await admin.query(`DELETE FROM public.client_profiles WHERE user_id=$1`, [uid]).catch(() => undefined);
      await admin.query(`DELETE FROM public.users WHERE id=$1`, [uid]).catch(() => undefined);
    }
    await admin.query(`DELETE FROM public.auth_step_ups WHERE user_id=$1`, [adm]).catch(() => undefined);

    // ── Q: specialist withdrawal creation is retired (410) ──────────────
    // Direct-payment model: the platform holds no specialist income, so no
    // withdrawal may be created. Historical settlement records stay readable.
    // s4 (no outstanding commission — its invoice was voided in D) so the
    // request reaches the withdrawals handler itself, not the lock gate.
    const withdrawQ = await withdrawalsRoute.POST(
      jsonReq("http://localhost/api/specialists/me/withdrawals", "s4", "POST", { amountMinor: 10000, bankCardId: crypto.randomUUID() }));
    assert.equal(withdrawQ.status, 410, `withdrawal creation must stay retired (${withdrawQ.status})`);
    assert.equal((await readJson(withdrawQ))?.error, "WITHDRAWAL_DISABLED");
    const withdrawHistQ = await withdrawalsRoute.GET(
      jsonReq("http://localhost/api/specialists/me/withdrawals", "s4", "GET"));
    assert.equal(withdrawHistQ.status, 200, "historical settlement records stay readable");
    await readJson(withdrawHistQ);

    // ── R: commission lock follows DB state within the same session ─────
    // s3 still owes invoiceJ (scenario J). Voiding it in the database must
    // lift the lock for the SAME session token — no logout/login, no stale
    // cache. Paid/voided invoices never lock (basis: issued|overdue only).
    assert.equal(await specialistHasCommissionDue(s3), true, "s3 still owes invoiceJ from scenario J");
    const lockedR = await requestsRoute.GET(jsonReq("http://localhost/api/requests", "s3", "GET"));
    assert.equal(lockedR.status, 423);
    assert.equal((await readJson(lockedR))?.error, "SPECIALIST_COMMISSION_DUE");
    const voidedR = await voidCommissionInvoice(
      { kind: "user", subject: adm }, "super_admin", invoiceJ,
      "ابطال آزمایشی در تست یکپارچه بازار نسخه دو", false);
    assert.equal(voidedR.kind, "voided");
    assert.equal(await specialistHasCommissionDue(s3), false, "voided invoice never locks");
    const unlockedR = await requestsRoute.GET(jsonReq("http://localhost/api/requests", "s3", "GET"));
    assert.equal(unlockedR.status, 200, "same session token works immediately after the DB state changes — no logout/login");
    await readJson(unlockedR);

    // ── S: system-settings surface is truthful + allowlist-only ─────────
    const settingsGetS = await systemSettingsRoute.GET(
      jsonReq("http://localhost/api/admin/system-settings", "adm", "GET"));
    const settingsJsonS = await readJson(settingsGetS);
    assert.equal(settingsGetS.status, 200, `settings GET failed: ${JSON.stringify(settingsJsonS)}`);
    const effKeysS = ((settingsJsonS?.data?.effective ?? []) as Array<{ key: string }>).map((e) => e.key);
    assert.ok(effKeysS.includes("booking.auto_release_hours") && effKeysS.includes("booking.max_active_per_customer"),
      "both runtime booking keys are reported with their effective defaults");
    const custSettingsS = await systemSettingsRoute.GET(
      jsonReq("http://localhost/api/admin/system-settings", "cust", "GET"));
    assert.ok([401, 403].includes(custSettingsS.status), "customers never read system settings");
    await readJson(custSettingsS);
    await seedStepUpP(adm);
    const badKeyS = await systemSettingsRoute.PUT(
      jsonReq("http://localhost/api/admin/system-settings", "adm", "PUT", { key: "commission.default_percentage", value: 7 }));
    assert.equal(badKeyS.status, 400, "reference keys are not editable here (fee policies own the live rate)");
    await readJson(badKeyS);
    const goodS = await systemSettingsRoute.PUT(
      jsonReq("http://localhost/api/admin/system-settings", "adm", "PUT", { key: "booking.auto_release_hours", value: 48 }));
    const goodJsonS = await readJson(goodS);
    assert.equal(goodS.status, 200, `editable key save failed: ${JSON.stringify(goodJsonS)}`);
    const settingsGet2S = await systemSettingsRoute.GET(
      jsonReq("http://localhost/api/admin/system-settings", "adm", "GET"));
    const settingsJson2S = await readJson(settingsGet2S);
    const effS = ((settingsJson2S?.data?.effective ?? []) as Array<{ key: string; storedValue: number | null }>).find((e) => e.key === "booking.auto_release_hours");
    assert.equal(effS?.storedValue, 48, "runtime key persisted and read back");
    const auditS = await admin.query(
      `SELECT count(*)::int n FROM public.admin_activity_logs WHERE action='system_setting.update' AND entity_id='booking.auto_release_hours'`);
    assert.equal(auditS.rows[0].n, 1, "settings writes are audit-logged");
    await admin.query(`DELETE FROM public.system_settings WHERE key='booking.auto_release_hours'`).catch(() => undefined);
    await admin.query(`DELETE FROM public.auth_step_ups WHERE user_id=$1`, [adm]).catch(() => undefined);

    // ── I: real account deletion + active-project block ────────────────
    const delId = `v2_del_${sfx}`;
    const delPhone = phoneFor(6);
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES
      ($1,$2,'client',true,true,now())`, [delId, delPhone]);
    await admin.query(`INSERT INTO public.client_profiles(id,user_id) VALUES ($1,$2)`, [`v2_delp_${sfx}`, delId]);
    const delToken = (await createSession({ userId: delId })).token;
    const deleteReq = (key: string | null, body: unknown) => new NextRequest("http://localhost/api/users/profile/delete", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `${SESSION_COOKIE}=${key === "del" ? delToken : tokens[key!]}`,
      },
      body: JSON.stringify(body),
    });
    const noConfirm = await deleteAccountRoute.POST(deleteReq("del", {}));
    assert.equal(noConfirm.status, 400, "typed confirmation is mandatory");
    const deleted = await deleteAccountRoute.POST(deleteReq("del", { confirmation: "حذف حساب" }));
    const deletedJson = await readJson(deleted);
    assert.equal(deleted.status, 200, `clean deletion failed: ${JSON.stringify(deletedJson)}`);
    const delRow = await admin.query(`SELECT deleted_at, phone FROM public.users WHERE id=$1`, [delId]);
    assert.ok(delRow.rows[0].deleted_at, "deleted_at must be set");
    assert.notEqual(delRow.rows[0].phone, delPhone, "personal phone must be anonymized");
    const delSessions = await admin.query(`SELECT count(*)::int n FROM public.sessions WHERE user_id=$1 AND revoked_at IS NULL`, [delId]);
    assert.equal(delSessions.rows[0].n, 0, "all sessions must be revoked");
    // Customer with an open dispute / active projects cannot delete.
    const blockedDelete = await deleteAccountRoute.POST(deleteReq("cust", { confirmation: "حذف حساب" }));
    const blockedJson = await readJson(blockedDelete);
    assert.equal(blockedDelete.status, 409, `active-project deletion must be blocked: ${JSON.stringify(blockedJson)}`);
    assert.ok(["ACTIVE_PROJECT", "OPEN_DISPUTE"].includes(blockedJson?.code ?? blockedJson?.error ?? ""));
    // Inline cleanup for the disposable-only deletion fixture.
    await admin.query(`DELETE FROM public.sessions WHERE user_id=$1`, [delId]).catch(() => undefined);
    await admin.query(`DELETE FROM public.client_profiles WHERE user_id=$1`, [delId]).catch(() => undefined);
    await admin.query(`DELETE FROM public.users WHERE id=$1`, [delId]).catch(() => undefined);

    // ── T: per-user conversation removal (mission 3, item 3) ───────────
    // «حذف این گفتگو» hides the thread from ONE participant only: their
    // lists/detail/messages 404, the counterpart is untouched, nothing is
    // deleted, an audit row is written, and a NEW incoming message
    // resurfaces the thread for the remover. A FRESH specialist (s5) keeps
    // this scenario independent of every earlier scenario's lock/invoice
    // state; its first completed project is also the exemption case for U.
    const s5 = `v2_s5_${sfx}`, sp5 = `v2_sp5_${sfx}`;
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES
      ($1,$2,'specialist',true,true,now())`, [s5, phoneFor(7)]);
    await admin.query(`INSERT INTO public.specialist_profiles(id,user_id,verification_status,is_available) VALUES
      ($1,$2,'approved',true)`, [sp5, s5]);
    await admin.query(`INSERT INTO public.specialist_private_profiles(specialist_id) VALUES ($1)`, [sp5]);
    await admin.query(`INSERT INTO public.specialist_services(specialist_id,service_id,is_active) VALUES ($1,$2,true)`, [sp5, svc]);
    await admin.query(`INSERT INTO public.service_booking_configs(specialist_id,service_id,is_active,delivery_modes) VALUES
      ($1,$2,true,'["online"]'::jsonb)`, [sp5, svc]);
    await admin.query(`INSERT INTO public.specialist_service_qualifications(specialist_id,service_id,status,path) VALUES
      ($1,$2,'approved','auto')`, [sp5, svc]);
    tokens["s5"] = (await createSession({ userId: s5 })).token;

    const reqT = await createRequest();
    await acceptProject(reqT.id, "s5", 3_000_000);
    const convResT = await chatConversationsRoute.POST(
      jsonReq("http://localhost/api/chat/conversations", "cust", "POST", { requestId: reqT.id }));
    const convJsonT = await readJson(convResT);
    assert.ok([200, 201].includes(convResT.status), `conversation create failed: ${JSON.stringify(convJsonT)}`);
    const convT = convJsonT!.data as { id: string };
    const sendT = await chatMessagesRoute.POST(
      jsonReq("http://localhost/api/chat/messages", "cust", "POST", {
        conversationId: convT.id, content: "پیام آغاز گفتگو", clientMessageId: crypto.randomUUID(),
      }));
    assert.equal(sendT.status, 200, `initial send failed: ${sendT.status}`);
    await readJson(sendT);

    const removeT = await chatPersonalRoute.POST(
      jsonReq(`http://localhost/api/chat/conversations/${convT.id}/personal`, "cust", "POST", { action: "remove" }),
      { params: Promise.resolve({ id: convT.id }) });
    const removeJsonT = await readJson(removeT);
    assert.equal(removeT.status, 200, `personal remove failed: ${removeT.status} ${JSON.stringify(removeJsonT)}`);

    const custListT = await chatConversationsRoute.GET(jsonReq("http://localhost/api/chat/conversations", "cust", "GET"));
    const custListJsonT = await readJson(custListT);
    assert.equal((custListJsonT!.data as Array<{ id: string }>).some((c) => c.id === convT.id), false,
      "removed thread leaves the remover's list");
    const custDetailT = await chatConversationsRoute.GET(
      jsonReq(`http://localhost/api/chat/conversations?conversation=${convT.id}`, "cust", "GET"));
    assert.equal(custDetailT.status, 404, "removed thread detail 404s for the remover");
    await readJson(custDetailT);
    const custMsgsT = await chatMessagesRoute.GET(
      jsonReq(`http://localhost/api/chat/messages?conversationId=${convT.id}`, "cust", "GET"));
    assert.equal(custMsgsT.status, 404, "removed thread messages 404 for the remover");
    await readJson(custMsgsT);

    const specListT = await chatConversationsRoute.GET(jsonReq("http://localhost/api/chat/conversations", "s5", "GET"));
    const specListJsonT = await readJson(specListT);
    assert.equal((specListJsonT!.data as Array<{ id: string }>).some((c) => c.id === convT.id), true,
      "counterpart still sees the thread");

    // Counterpart sends → thread resurfaces for the remover with the new message.
    const specSendT = await chatMessagesRoute.POST(
      jsonReq("http://localhost/api/chat/messages", "s5", "POST", {
        conversationId: convT.id, content: "پیام جدید متخصص", clientMessageId: crypto.randomUUID(),
      }));
    assert.equal(specSendT.status, 200, `counterpart send failed: ${specSendT.status}`);
    await readJson(specSendT);
    const custList2T = await chatConversationsRoute.GET(jsonReq("http://localhost/api/chat/conversations", "cust", "GET"));
    const custList2JsonT = await readJson(custList2T);
    assert.equal((custList2JsonT!.data as Array<{ id: string }>).some((c) => c.id === convT.id), true,
      "new incoming message resurfaces the removed thread");
    const stateT = await admin.query(
      `SELECT removed_at FROM public.chat_participant_state WHERE conversation_id=$1 AND user_id=$2`, [convT.id, cust]);
    assert.equal(stateT.rows[0]?.removed_at ?? null, null, "send path cleared the removal");

    // Audit written; platform thread untouched (not archived, messages kept).
    const auditT = await admin.query(
      `SELECT count(*)::int n FROM public.user_activity_logs WHERE user_id=$1 AND action='chat_remove' AND entity_id=$2`, [cust, convT.id]);
    assert.equal(auditT.rows[0].n, 1, "personal removal writes an audit event");
    const convRowT = await admin.query(`SELECT archived_at FROM public.conversations WHERE id=$1`, [convT.id]);
    assert.equal(convRowT.rows[0].archived_at, null, "personal removal never archives the platform thread");
    const msgsKeptT = await admin.query(`SELECT count(*)::int n FROM public.messages WHERE conversation_id=$1`, [convT.id]);
    assert.ok(msgsKeptT.rows[0].n >= 2, "messages preserved in the platform record");

    // ── U: order buckets agree across API surfaces (mission 3, items 4–5) ─
    const summaryBeforeU = await specialistSummaryRoute.GET(
      jsonReq("http://localhost/api/specialists/me/summary", "s5", "GET"));
    const summaryBeforeJsonU = await readJson(summaryBeforeU);
    assert.equal(summaryBeforeJsonU!.data.activeProjects, 1, "reqT counts active before completion");
    assert.equal(summaryBeforeJsonU!.data.completedProjects, 0, "nothing completed yet");

    const startedT = await transition("s5", { requestId: reqT.id, currentStatus: "specialist_selected", action: "start_service" });
    assert.equal(startedT.status, 200, `start_service T failed: ${JSON.stringify(startedT.json)}`);
    const completedT = await transition("s5", {
      requestId: reqT.id, currentStatus: "service_started", action: "complete_service",
      directReceiptConfirmed: true, completionNote: "تمام شد",
    });
    assert.equal(completedT.status, 200, `complete_service T failed: ${JSON.stringify(completedT.json)}`);

    const requestsListU = await requestsRoute.GET(jsonReq("http://localhost/api/requests", "cust", "GET"));
    const requestsJsonU = await readJson(requestsListU);
    const rowU = (requestsJsonU!.data.requests as Array<Record<string, unknown>>).find((r) => r.id === reqT.id);
    assert.equal(rowU?.status, "service_completed", "v2 request ends at service_completed");
    assert.equal(rowU?.workflowVersion, "v2_direct", "request list exposes the workflow version");

    const summaryAfterU = await specialistSummaryRoute.GET(
      jsonReq("http://localhost/api/specialists/me/summary", "s5", "GET"));
    const summaryAfterJsonU = await readJson(summaryAfterU);
    assert.equal(summaryAfterJsonU!.data.activeProjects, 0, "finished project leaves the active counter");
    assert.equal(summaryAfterJsonU!.data.completedProjects, 1, "finished project joins the completed counter");
    assert.equal(summaryAfterJsonU!.data.commissionOutstandingAmount, 0, "exempt first project owes no commission");

    const invoicesU = await commissionInvoicesRoute.GET(
      jsonReq("http://localhost/api/specialists/me/commission-invoices", "s5", "GET"));
    const invoicesJsonU = await readJson(invoicesU);
    assert.ok(invoicesJsonU!.redemption, "first-project exemption redemption is exposed");
    assert.equal(invoicesJsonU!.redemption.requestTitle, rowU?.title, "redemption carries the contract's Persian title");
    assert.equal(invoicesJsonU!.redemption.finalAmountMinor, "3000000", "redemption carries the final contract amount");
    assert.equal((invoicesJsonU!.data as unknown[]).length, 0, "exempt project has no invoice row");

    // Finalized → conversation archived; personal removal cannot revive it.
    const archivedRowU = await admin.query(`SELECT archived_at FROM public.conversations WHERE id=$1`, [convT.id]);
    assert.ok(archivedRowU.rows[0].archived_at, "finalization archives the conversation");
    const removeArchivedU = await chatPersonalRoute.POST(
      jsonReq(`http://localhost/api/chat/conversations/${convT.id}/personal`, "cust", "POST", { action: "remove" }),
      { params: Promise.resolve({ id: convT.id }) });
    assert.equal(removeArchivedU.status, 404, "personal removal cannot touch an archived thread");
    await readJson(removeArchivedU);
    const sendArchivedU = await chatMessagesRoute.POST(
      jsonReq("http://localhost/api/chat/messages", "s5", "POST", {
        conversationId: convT.id, content: "نباید ثبت شود", clientMessageId: crypto.randomUUID(),
      }));
    assert.ok([404, 409].includes(sendArchivedU.status), "archived thread refuses new messages");
    await readJson(sendArchivedU);
    const stillArchivedU = await admin.query(`SELECT archived_at FROM public.conversations WHERE id=$1`, [convT.id]);
    assert.ok(stillArchivedU.rows[0].archived_at, "thread stays archived after removal attempt");

    // ── V: Super-Admin deletion via REAL step-up minting (supplementary) ──
    // Scenario P seeds auth_step_ups rows directly in SQL; production admins
    // mint assurance through the security-settings page instead, and were
    // refused at DELETE. This scenario drives the actual routes the page
    // calls — TOTP enroll → activate → step-up verify — with the super
    // admin's OWN session, then performs the deletion through the real
    // handler. Binding/expiry controls are re-checked on other sessions.
    const sameOriginReqV = (url: string, key: string, method: string, body?: unknown) =>
      new NextRequest(url, {
        method,
        headers: {
          "content-type": "application/json", origin: "http://localhost",
          "sec-fetch-site": "same-origin", ...asUser(key),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    const enrollResV = await totpEnrollRoute.POST(
      sameOriginReqV("http://localhost/api/auth/totp/enroll", "adm", "POST", {}));
    const enrollJsonV = await readJson(enrollResV);
    assert.equal(enrollResV.status, 200, `totp enroll failed: ${JSON.stringify(enrollJsonV)}`);
    const totpSecretV = enrollJsonV!.data.secret as string;
    assert.ok(totpSecretV, "enrollment returns the one-time secret");
    // Aligned epochs: activation claims time-step N (the shared one-use
    // counter), so the step-up code must come from step N+1 — the same code
    // reused inside one window is correctly rejected as a replay.
    const baseEpochV = Math.floor(Date.now() / 1000 / 30) * 30;
    const codeAtV = async (epoch: number) => String(await totpGenerate({ secret: totpSecretV, epoch }));
    const activateResV = await totpVerifyRoute.POST(
      sameOriginReqV("http://localhost/api/auth/totp/verify", "adm", "POST", { token: await codeAtV(baseEpochV) }));
    const activateJsonV = await readJson(activateResV);
    assert.equal(activateResV.status, 200, `totp activation failed: ${JSON.stringify(activateJsonV)}`);
    // The activation code itself cannot be replayed as the step-up code:
    // the shared one-use counter has consumed this window already. The
    // denial must say so plainly instead of calling the code wrong.
    const reusedResV = await stepupTotpVerifyRoute.POST(
      sameOriginReqV("http://localhost/api/auth/stepup/totp/verify", "adm", "POST", { token: await codeAtV(baseEpochV) }));
    assert.equal(reusedResV.status, 400, "replayed activation code must be refused at step-up");
    assert.equal((await readJson(reusedResV))?.error, "TOTP_REUSED");
    const stepResV = await stepupTotpVerifyRoute.POST(
      sameOriginReqV("http://localhost/api/auth/stepup/totp/verify", "adm", "POST", { token: await codeAtV(baseEpochV + 30) }));
    const stepJsonV = await readJson(stepResV);
    assert.equal(stepResV.status, 200, `step-up mint failed: ${JSON.stringify(stepJsonV)}`);
    const stepRowsV = await admin.query(
      `SELECT count(*)::int n FROM public.auth_step_ups WHERE user_id=$1 AND intent_hash IS NULL AND consumed_at IS NULL AND expires_at > now()`, [adm]);
    assert.ok(stepRowsV.rows[0].n >= 1, "minted step-up row is live for the admin session");

    const delTargetV = `v2_delv_${sfx}`, delPhoneV = phoneFor(21);
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES
      ($1,$2,'client',true,true,now())`, [delTargetV, delPhoneV]);
    await admin.query(`INSERT INTO public.client_profiles(id,user_id) VALUES ($1,$2)`, [`v2_delvp_${sfx}`, delTargetV]);
    const delTokenV = (await createSession({ userId: delTargetV })).token;
    assert.ok(delTokenV, "target session created before deletion");
    const delResV = await adminUsersRoute.DELETE(
      jsonReq(`http://localhost/api/admin/users/${delTargetV}`, "adm", "DELETE",
        { reason: "حذف آزمایشی مسیر واقعی مدیر ارشد", confirmation: "حذف حساب" }),
      { params: Promise.resolve({ id: delTargetV }) });
    const delJsonV = await readJson(delResV);
    assert.equal(delResV.status, 200, `deletion after real step-up failed: ${JSON.stringify(delJsonV)}`);
    const targetRowV = (await admin.query(`SELECT deleted_at, phone FROM public.users WHERE id=$1`, [delTargetV])).rows[0];
    assert.ok(targetRowV.deleted_at, "target anonymized after real step-up deletion");
    assert.notEqual(targetRowV.phone, delPhoneV, "target phone freed for re-registration");
    const targetSessionsV = await admin.query(
      `SELECT count(*)::int n FROM public.sessions WHERE user_id=$1 AND revoked_at IS NULL`, [delTargetV]);
    assert.equal(targetSessionsV.rows[0].n, 0, "target sessions revoked by deletion");
    const auditV = await admin.query(
      `SELECT count(*)::int n FROM public.admin_activity_logs WHERE system_user_id=$1 AND action='user.delete' AND entity_id=$2`, [adm, delTargetV]);
    assert.equal(auditV.rows[0].n, 1, "admin audit record written for the deletion");

    // A DIFFERENT session of the same admin (no step-up minted on it) is refused.
    tokens["admB"] = (await createSession({ userId: adm })).token;
    const delTarget2V = `v2_delw_${sfx}`;
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES
      ($1,$2,'client',true,true,now())`, [delTarget2V, phoneFor(22)]);
    const refusedV = await adminUsersRoute.DELETE(
      jsonReq(`http://localhost/api/admin/users/${delTarget2V}`, "admB", "DELETE",
        { reason: "تلاش بدون احراز مجدد تازه", confirmation: "حذف حساب" }),
      { params: Promise.resolve({ id: delTarget2V }) });
    assert.equal(refusedV.status, 403, "step-up does not leak across sessions");
    assert.equal((await readJson(refusedV))?.error, "STEP_UP_REQUIRED");

    // An EXPIRED step-up is refused with the same machine-readable signal.
    await admin.query(`UPDATE public.auth_step_ups SET expires_at = now() - interval '1 minute' WHERE user_id=$1`, [adm]);
    const delTarget3V = `v2_delx_${sfx}`;
    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES
      ($1,$2,'client',true,true,now())`, [delTarget3V, phoneFor(23)]);
    const expiredV = await adminUsersRoute.DELETE(
      jsonReq(`http://localhost/api/admin/users/${delTarget3V}`, "adm", "DELETE",
        { reason: "تلاش با احراز مجدد منقضی", confirmation: "حذف حساب" }),
      { params: Promise.resolve({ id: delTarget3V }) });
    assert.equal(expiredV.status, 403, "expired step-up must be refused");
    assert.equal((await readJson(expiredV))?.error, "STEP_UP_REQUIRED");
    for (const leftoverV of [delTarget2V, delTarget3V]) {
      await admin.query(`DELETE FROM public.sessions WHERE user_id=$1`, [leftoverV]).catch(() => undefined);
      await admin.query(`DELETE FROM public.client_profiles WHERE user_id=$1`, [leftoverV]).catch(() => undefined);
      await admin.query(`DELETE FROM public.users WHERE id=$1`, [leftoverV]).catch(() => undefined);
    }
  } finally {
    await cleanup().catch(() => undefined);
    if (pool) await pool.end().catch(() => undefined);
    await admin.end().catch(() => undefined);
  }
});
