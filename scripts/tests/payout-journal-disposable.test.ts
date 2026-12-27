import { activeMigrationCount } from "./active-migration-count.mjs";
import assert from "node:assert/strict";
import { readFileSync, realpathSync, statSync } from "node:fs";
import test from "node:test";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { seedCompletedSpecialistOnboardingFixture } from "./specialist-onboarding-fixture";
import { parseManualTransferReference } from "../../src/services/finance/payout-shadow-journal";

const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;
const database = "karixo_payout_shadow_suite";

test("manual reference accepts a bounded literal and never truncates or coerces", () => {
  assert.equal(parseManualTransferReference("  test-111 "), "test-111");
  for (const ref of [12345, null, "abc", "x".repeat(256), "abc\u0000xyz", "abc\nxyz"]) assert.equal(parseManualTransferReference(ref), null);
});

test("withdrawals reserve once, require distinct staff, and book manual evidence to suspense", { skip: !socket, timeout: 30_000 }, async (t) => {
  assert.ok(socket && /^\/tmp\/karixo-pg\.[A-Za-z0-9]+\/sock$/.test(socket));
  assert.equal(realpathSync(socket), socket);
  assert.equal(statSync(socket).uid, process.getuid?.());
  assert.equal(statSync(socket).mode & 0o077, 0);
  assert.ok(statSync(`${socket}/.s.PGSQL.5432`).isSocket());
  assert.equal(process.env.DATABASE_URL, undefined);
  assert.equal(process.env.NODE_ENV, "test");
  process.env.DATABASE_URL = `postgresql://karixo_test@localhost/${database}?host=${encodeURIComponent(socket)}`;
  process.env.DATABASE_SSL = "false";
  delete process.env.KARIXO_TEST_CAPTURE_JOURNAL;
  const { db, pool } = await import("../../src/db");
  const schema = await import("../../src/db/schema");
  const { POST: requestWithdrawal } = await import("../../src/app/api/specialists/me/withdrawals/route");
  const { POST: processWithdrawal } = await import("../../src/app/api/finance/withdrawals/[id]/process/route");
  const { POST: releaseEscrow } = await import("../../src/app/api/finance/escrows/[id]/process/route");
  const { confirmPaymentForRequest } = await import("../../src/app/api/_lib/payments");
  const { hashToken, createSession } = await import("../../src/app/api/_lib/session-manager");
  const { recordBoundStepUp } = await import("../../src/services/auth/step-up-service");
  const { walletService, lockPayableAccount } = await import("../../src/services/wallet/wallet-service");
  const { hasShadowPayoutBudget, postShadowPayoutReservation } = await import("../../src/services/finance/payout-shadow-journal");
  const { captureShadowEnabled } = await import("../../src/services/finance/capture-shadow-journal");
  const { withdrawalIdentityGate } = await import("../../src/services/identity/payout-gate");
  const { withRlsUserTransaction } = await import("../../src/db/rls-identity");
  const { paymentGatewayService } = await import("../../src/services/payment/payment-service");
  const { MockPaymentProvider } = await import("../../src/services/payment/payment-provider");
  const { reviewShadowPayoutStatement } = await import("../../src/services/finance/payout-evidence-shadow");
  const { SYNTHETIC_PAYOUT_SCOPE, syntheticDestinationToken } = await import("../../src/services/finance/payout-evidence-fixture");
  let externalCalls = 0;
  t.mock.method(globalThis, "fetch", async () => { externalCalls++; throw new Error("unexpected external call"); });

  try {
    const { rows: [identity] } = await pool.query(`SELECT current_database() AS db, current_user AS role,
      inet_server_addr() IS NULL AS unix, (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM public._karixo_migrations) AS tags,
      to_regnamespace('karixo_finance_shadow') IS NULL AS clean`);
    assert.deepEqual(identity, { db: database, role: "karixo_test", unix: true, users: 0, tags: activeMigrationCount, clean: true });
    for (const file of ["0044_finance_capture_shadow.sql", "0045_finance_terminal_shadow.sql", "0046_finance_payout_shadow.sql"]) {
      await pool.query(readFileSync(new URL(`../../drizzle/pending/${file}`, import.meta.url), "utf8"));
    }
    process.env.KARIXO_TEST_CAPTURE_JOURNAL = "true";
    const [customer] = await db.insert(schema.users).values([
      { id: "c", phone: "00000000001", role: "client" },
      { id: "s", phone: "00000000002", role: "specialist" },
      { id: "maker", phone: "00000000003", role: "financial_manager" },
      { id: "checker", phone: "00000000004", role: "financial_manager" },
      { id: "reviewer", phone: "00000000005", role: "moderator" },
    ]).returning();
    await db.insert(schema.clientProfiles).values({ id: "cp", userId: "c" });
    await db.insert(schema.specialistProfiles).values({ id: "sp", userId: "s", verificationStatus: "approved" });
    const [card] = await db.insert(schema.specialistBankCards).values({ specialistId: "sp", bankName: "Synthetic", cardHolderName: "Fixture",
      maskedPan: "0000********0000", panHash: "synthetic-fixture", iban: "IR000000000000000000000000", verificationStatus: "approved", isDefault: true }).returning();
    await db.insert(schema.categories).values([
      { id: "cat", name: "Fixture", slug: "fixture", parentId: null },
      { id: "subcat", name: "Fixture subcategory", slug: "fixture-subcategory", parentId: "cat" },
    ]);
    await db.insert(schema.services).values({ id: "svc", categoryId: "subcat", name: "Fixture service", slug: "fixture-service" });
    await db.insert(schema.specialistServices).values({ specialistId: "sp", serviceId: "svc", isActive: true });
    // Exercise payout validation after, rather than before, the central
    // onboarding gate. The photo review is performed in a moderator RLS scope.
    await seedCompletedSpecialistOnboardingFixture(db, { specialistId: "sp", userId: "s", reviewerId: "reviewer", serviceId: "svc" });
    await db.insert(schema.requests).values({ id: "request", clientId: "cp", userId: "c", selectedSpecialistId: "sp", categoryId: "cat", title: "Fixture", description: "Fixture", status: "waiting_payment" });
    await db.insert(schema.payments).values({ id: "payment", requestId: "request", userId: "c", amount: "240000", amountMinor: 240000, specialistFeeAmount: "40000", platformFeeAmount: "40000", settlementAmount: "200000", commissionAmount: "40000", provider: "mock", gatewayRef: "mock-capture" });
    paymentGatewayService.setProviderForTesting(new MockPaymentProvider());
    assert.ok((await confirmPaymentForRequest({ user: customer, caller: { id: "c", role: "client" } }, "payment", "mock-capture")).ok);
    const [escrow] = await db.update(schema.escrows).set({ status: "release_requested" }).where(eq(schema.escrows.requestId, "request")).returning();
    const tokens = new Map<string, string>();
    for (const id of ["s", "maker", "checker"]) tokens.set(id, (await createSession({ userId: id })).token);
    function request(user: string, body: object) {
      return new NextRequest("https://test.invalid", { method: "POST", body: JSON.stringify(body), headers: {
        "Content-Type": "application/json", cookie: `karixo_session=${tokens.get(user)}`,
      } });
    }
    assert.equal(await recordBoundStepUp({id:"maker",tokenHash:hashToken(tokens.get("maker")!),role:"financial_manager"},"totp"),true);
    assert.equal((await releaseEscrow(request("maker", { action: "approve" }), { params: Promise.resolve({ id: escrow.id }) }))?.status, 200);
    // Specialist withdrawal CREATION was retired with the direct-payment
    // model (supplementary mission #2): POST /api/specialists/me/withdrawals
    // answers 410 and no new payout may be initiated from here. The staff
    // payout journal below still processes HISTORICAL settlement records,
    // so this helper seeds the exact transaction the retired route used to
    // write (ledger row + pending settlement + payable reservation + shadow
    // reservation) directly through the same services.
    const seedWithdraw = async (amount: number) => {
      try {
        const result = await withRlsUserTransaction(db, { kind: "user", subject: "s" }, async (tx) => {
          await lockPayableAccount(tx, "s");
          const destination = card;
          const gate = await withdrawalIdentityGate(tx, "s", destination.id, destination.iban!);
          if (!gate.allowed) return { kind: "identity" as const };
          if (captureShadowEnabled("mock") && !(await hasShadowPayoutBudget(tx, "s", BigInt(amount)))) {
            return { kind: "insufficient" as const };
          }
          if (!(await walletService.hasAvailableBalance("s", amount, tx))) return { kind: "insufficient" as const };
          const [ledger] = await tx.insert(schema.transactions).values({
            userId: "s", amount: String(amount), commissionAmount: "0", settlementAmount: String(amount),
            type: "settlement", method: "manual_settlement", status: "created",
            description: "درخواست واریز مبلغ تسویه‌شده به شبا",
          }).returning();
          const [settlement] = await tx.insert(schema.settlements).values({
            specialistId: "sp", transactionId: ledger.id, amount: String(amount), status: "pending",
            currency: "TOMAN", amountMinor: amount, identityPayoutSnapshot: gate.snapshot,
            bankInfo: {
              bankName: destination.bankName, cardHolderName: destination.cardHolderName,
              maskedPan: destination.maskedPan, iban: destination.iban, cardId: destination.id,
            },
          }).returning();
          if (!(await walletService.reserveWithdrawal(settlement.id, "s", tx))) {
            throw new Error("PAYABLE_WITHDRAWAL_RESERVE_FAILED");
          }
          if (captureShadowEnabled("mock")) await postShadowPayoutReservation(tx, settlement.id, destination.iban!);
          return { kind: "ok" as const, id: settlement.id };
        });
        if (result.kind === "insufficient") return NextResponse.json({ error: "INSUFFICIENT_BALANCE" }, { status: 409 });
        if (result.kind === "identity") return NextResponse.json({ error: "PAYOUT_IDENTITY_REQUIRED" }, { status: 409 });
        return NextResponse.json({ success: true, data: { id: result.id } }, { status: 200 });
      } catch {
        return NextResponse.json({ error: "WITHDRAWAL_ERROR" }, { status: 500 });
      }
    };
    const withdraw = (amount: number, _cardId = card.id) => seedWithdraw(amount);
    const decide = async (user: "maker" | "checker", id: string, action: string, providerReference?: unknown) => {
      const res = await processWithdrawal(request(user, { action, providerReference }), { params: Promise.resolve({ id }) });
      assert.ok(res);
      return res;
    };

    // The retired creation endpoint refuses every attempt with 410,
    // regardless of payload validity — no new payout can be initiated here.
    assert.equal((await requestWithdrawal(request("s", { amount: 50000.01, cardId: card.id }))).status, 410);
    assert.equal((await requestWithdrawal(request("s", { amount: 50000, cardId: "bad-id" }))).status, 410);
    assert.equal((await walletService.getBalance("s")).availableBalance, 200000);
    assert.deepEqual(await db.select().from(schema.settlements), []);
    const attempts = await Promise.all([withdraw(110000), withdraw(110000)]);
    assert.deepEqual(attempts.map((a) => a.status).sort(), [200, 409]);
    const main = (await attempts.find((res) => res.ok)!.json()).data.id as string;
    const other = await withdraw(50000);
    assert.equal(other.status, 200);
    const alternate = (await other.json()).data.id as string;
    const state = async (id: string) => (await db.select().from(schema.settlements).where(eq(schema.settlements.id, id)))[0].status;
    assert.equal((await walletService.getBalance("s")).availableBalance, 40000);

    process.env.KARIXO_MANAGED_RUNTIME="true";
    try {
      assert.equal((await decide("maker",main,"approve")).status,409,"old request cannot be approved on the managed target");
      assert.equal(await state(main),"pending");
    } finally {delete process.env.KARIXO_MANAGED_RUNTIME;}

    // A changed destination must not be approved even if approved when requested.
    await db.update(schema.specialistBankCards).set({ verificationStatus: "rejected" }).where(eq(schema.specialistBankCards.id, card.id));
    assert.equal((await decide("maker", main, "approve")).status, 409);
    assert.equal(await state(main), "pending");
    await db.update(schema.specialistBankCards).set({ verificationStatus: "approved" }).where(eq(schema.specialistBankCards.id, card.id));
    assert.equal((await decide("maker", main, "approve")).status, 200);
    assert.equal((await decide("maker", alternate, "approve")).status, 200);
    for (const result of [await decide("maker", main, "complete", "synthetic-ref"), await decide("checker", main, "complete", "synthetic-ref")]) {
      assert.equal(result.status, 403);
    }
    await assert.rejects(pool.query(`INSERT INTO karixo_finance_shadow.payout_confirmations
      (settlement_id, approver_id, checker_id, manual_ref, manual_recorded_at)
      VALUES ($1, 'maker', 'maker', 'same-user', now())`, [main]), { code: "23514" });
    assert.equal((await decide("maker", main, "reject")).status, 409);
    assert.equal((await walletService.getBalance("s")).availableBalance, 40000);
    assert.equal(await recordBoundStepUp({id:"checker",tokenHash:hashToken(tokens.get("checker")!),role:"financial_manager"},"totp"),true);
    await db.update(schema.settlements).set({ approvedBy: null }).where(eq(schema.settlements.id, main));
    assert.equal((await decide("checker", main, "complete", "synthetic-ref")).status, 403);
    await db.update(schema.settlements).set({ approvedBy: "maker" }).where(eq(schema.settlements.id, main));
    const complete = await Promise.all([decide("checker", main, "complete", "synthetic-ref"), decide("checker", alternate, "complete", " synthetic-ref ")]);
    assert.deepEqual(complete.map((r) => r.status).sort(), [200, 409]);
    const completed = (await complete.find((r) => r.ok)!.json()).data;
    assert.ok(completed.processedAt);
    const remaining = completed.id === main ? alternate : main;
    assert.equal(await state(remaining), "processing");
    assert.equal((await decide("checker", remaining, "complete", "a".repeat(256))).status, 400);
    await pool.query(`CREATE FUNCTION karixo_finance_shadow.fail_payout_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'synthetic confirmation failure'; END; $$;
      CREATE TRIGGER fail_payout_fixture BEFORE INSERT ON karixo_finance_shadow.payout_confirmations
      FOR EACH ROW EXECUTE FUNCTION karixo_finance_shadow.fail_payout_fixture();`);
    assert.equal((await decide("checker", remaining, "complete", "synthetic-other")).status, 500);
    assert.equal(await state(remaining), "processing");
    await pool.query(`DROP TRIGGER fail_payout_fixture ON karixo_finance_shadow.payout_confirmations; DROP FUNCTION karixo_finance_shadow.fail_payout_fixture();`);
    assert.equal((await decide("checker", remaining, "complete", "synthetic-other")).status, 200);
    assert.equal((await walletService.getBalance("s")).availableBalance, 40000);

    // Add another isolated capture/release to exercise cancellation and budget restoration.
    await db.insert(schema.requests).values({ id: "second", clientId: "cp", userId: "c", selectedSpecialistId: "sp", categoryId: "cat", title: "Fixture", description: "Fixture", status: "waiting_payment" });
    await db.insert(schema.payments).values({ id: "payment-second", requestId: "second", userId: "c", amount: "60000", amountMinor: 60000, specialistFeeAmount: "10000", platformFeeAmount: "10000", settlementAmount: "50000", commissionAmount: "10000", provider: "mock", gatewayRef: "mock-second" });
    assert.ok((await confirmPaymentForRequest({ user: customer, caller: { id: "c", role: "client" } }, "payment-second", "mock-second")).ok);
    const [second] = await db.update(schema.escrows).set({ status: "release_requested" }).where(eq(schema.escrows.requestId, "second")).returning();
    assert.equal((await releaseEscrow(request("maker", { action: "approve" }), { params: Promise.resolve({ id: second.id }) }))?.status, 200);
    const cancellable = await withdraw(80000);
    assert.equal(cancellable.status, 200);
    const cancellationId = (await cancellable.json()).data.id as string;
    const cancelled = await Promise.all([decide("maker", cancellationId, "reject"), decide("checker", cancellationId, "reject")]);
    assert.deepEqual(cancelled.map((r) => r.status).sort(), [200, 409]);
    assert.equal((await walletService.getBalance("s")).availableBalance, 90000);
    const awaiting = await withdraw(90000);
    assert.equal(awaiting.status, 200);
    const awaitingId = (await awaiting.json()).data.id as string;
    assert.equal((await decide("maker", awaitingId, "approve")).status, 200);
    assert.equal((await withdraw(50000)).status, 409);

    const beforeEvidence = await db.select().from(schema.settlements);
    const beforeWallet = await walletService.getBalance("s");
    const valueAtMs = Date.now();
    const asOfMs = valueAtMs + 60_000;
    // Separate fixture with the expected transfer facts; do not treat exports
    // from the manual ledger as the source of bank evidence.
    const destinationToken = syntheticDestinationToken("IR000000000000000000000000");
    const simulatedStatement = { scope: SYNTHETIC_PAYOUT_SCOPE, fromMs: asOfMs - 120_000, untilMs: asOfMs,
      rows: [
        { transferRef: "synthetic-ref", amountMinor: completed.id === main ? 110_000n : 50_000n,
          destinationToken, valueAtMs, status: "booked" as const },
        { transferRef: "synthetic-other", amountMinor: remaining === main ? 110_000n : 50_000n,
          destinationToken, valueAtMs, status: "returned" as const },
      ] };
    const evidenceInput = { statement: simulatedStatement, asOfMs, processingReviewAfterMs: 1 };
    const report = await reviewShadowPayoutStatement(evidenceInput);
    assert.deepEqual(Object.fromEntries(report.reviews.map((r) => [r.settlementId, r.code])), {
      [completed.id]: "match_candidate", [remaining]: "bank_returned_needs_review",
      [awaitingId]: "processing_needs_review",
    });
    assert.equal(report.evidenceStatus, "not_authenticated");
    assert.doesNotMatch(JSON.stringify(report), /synthetic-ref|synthetic-other|IR0000/);
    assert.deepEqual(await db.select().from(schema.settlements), beforeEvidence);
    assert.deepEqual(await walletService.getBalance("s"), beforeWallet);
    const original = beforeEvidence.find((row) => row.id === awaitingId)!;
    await db.update(schema.settlements).set({ bankInfo: { ...original.bankInfo, iban: "IR000000000000000000000001" } }).where(eq(schema.settlements.id, awaitingId));
    await assert.rejects(reviewShadowPayoutStatement(evidenceInput), /SHADOW_PAYOUT_REVIEW_STATE_DRIFT/);
    await db.update(schema.settlements).set({ bankInfo: original.bankInfo }).where(eq(schema.settlements.id, awaitingId));
    delete process.env.KARIXO_TEST_CAPTURE_JOURNAL;
    await assert.rejects(reviewShadowPayoutStatement(evidenceInput), /SHADOW_PAYOUT_REVIEW_DISABLED/);
    process.env.KARIXO_TEST_CAPTURE_JOURNAL = "true";

    const { rows: [totals] } = await pool.query(`SELECT count(*)::int AS lines,
      count(*) FILTER (WHERE account='payout_confirmation_suspense')::int AS suspense,
      count(*) FILTER (WHERE account IN ('bank_cash','cash'))::int AS cash
      FROM karixo_finance_shadow.payout_postings`);
    assert.deepEqual(totals, { lines: 14, suspense: 2, cash: 0 });
    const { rows: unbalanced } = await pool.query(`SELECT settlement_id, event_kind FROM karixo_finance_shadow.payout_postings
      GROUP BY settlement_id, event_kind HAVING sum(CASE WHEN direction='debit' THEN amount_minor ELSE -amount_minor END) <> 0`);
    assert.equal(unbalanced.length, 0);
    await assert.rejects(pool.query(`UPDATE karixo_finance_shadow.payout_decisions SET actor_id='checker'`), { code: "55000" });
    await assert.rejects(pool.query(`TRUNCATE karixo_finance_shadow.payout_confirmations`), { code: "55000" });
    assert.equal((await pool.query(`SELECT count(*)::int AS n FROM public._karixo_migrations`)).rows[0].n, activeMigrationCount);
    assert.equal(externalCalls, 0);
  } finally {
    delete process.env.KARIXO_TEST_CAPTURE_JOURNAL;
    paymentGatewayService.setProviderForTesting(null);
    await pool.end();
  }
});
