import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import test from "node:test";
import { NextRequest } from "next/server";

const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;
const database = "karixo_offer_accept_suite";

// Offer acceptance against a real PostgreSQL under the runtime RLS identity
// (disposable mode: DATABASE_RLS_CONTEXT_ENABLED=true, handler calls run
// through runWithRlsUserIdentity + the signed-identity pool hooks).
//
// Regression context: POST /api/offers/[id]/accept used to surface every
// contract-creation refusal as an opaque 500 ACCEPT_ERROR — most visibly a
// legitimately small offer (below the escrow-era payment-policy minimum of
// 50000) made acceptance fail outright with no diagnostics. Contract
// creation now runs entirely on the accept transaction's connection, the
// v2_direct minimum no longer blocks acceptance, payment-plan insertion is
// tied to the actually-inserted contract row, known refusals map to honest
// 4xx responses with safe server-side logging, and post-commit side effects
// (notification/audit) can never mask a committed acceptance.
test("offer acceptance: multi-offer selection, races, duplicates, conflicts and contract-creation refusals", { skip: !socket, timeout: 60_000 }, async () => {
  assert.ok(socket && /^\/tmp\/karixo-pg\.[A-Za-z0-9]+\/sock$/.test(socket));
  assert.equal(realpathSync(socket), socket);
  assert.equal(statSync(socket).uid, process.getuid?.());
  assert.equal(statSync(socket).mode & 0o077, 0);
  assert.ok(statSync(`${socket}/.s.PGSQL.5432`).isSocket());
  assert.equal(process.env.DATABASE_URL, undefined);
  process.env.DATABASE_URL = `postgresql://karixo_test@localhost/${database}?host=${encodeURIComponent(socket)}`;
  process.env.DATABASE_SSL = "false";

  const [{ db, pool }, schema, sessions, acceptRoute] = await Promise.all([
    import("../../src/db"),
    import("../../src/db/schema"),
    import("../../src/app/api/_lib/session-manager"),
    import("../../src/app/api/offers/[id]/accept/route"),
  ]);
  const { POST: acceptPOST } = acceptRoute;

  const randPhone = () => `+3706${String(10000000 + Math.floor(Math.random() * 89999999))}`;
  const tokenOf = new Map<string, string>();
  const created = { userIds: [] as string[], requestIds: [] as string[] };

  async function makeUser(role: "client" | "specialist", label: string) {
    const id = `offer_accept_${label}_${randomUUID()}`;
    await db.insert(schema.users).values([
      { id, phone: randPhone(), role, firstName: "Fixture", lastName: label },
    ]);
    created.userIds.push(id);
    tokenOf.set(id, (await sessions.createSession({ userId: id })).token);
    return id;
  }

  async function makeSpecialist(label: string) {
    const userId = await makeUser("specialist", label);
    const profileId = `offer_accept_sp_${label}_${randomUUID()}`;
    await db.insert(schema.specialistProfiles).values({ id: profileId, userId });
    return { userId, profileId };
  }

  async function makeRequest(customerId: string, opts: { status?: string; visibility?: "public" | "invite_only" } = {}) {
    const id = `offer_accept_req_${randomUUID()}`;
    await db.insert(schema.requests).values({
      id,
      clientId: (await pool.query("SELECT id FROM client_profiles WHERE user_id=$1", [customerId])).rows[0].id,
      userId: customerId,
      categoryId: "offer_accept_cat",
      title: "Fixture request",
      description: "acceptance fixture",
      status: (opts.status ?? "offers_received") as never,
      ...(opts.visibility ? { visibility: opts.visibility } : {}),
    });
    created.requestIds.push(id);
    return id;
  }

  async function makeOffer(requestId: string, sp: { userId: string; profileId: string }, opts: { price?: string; status?: string } = {}) {
    const id = `offer_accept_offer_${randomUUID()}`;
    await db.insert(schema.offers).values({
      id,
      requestId,
      specialistId: sp.profileId,
      userId: sp.userId,
      price: opts.price ?? "1000000",
      status: (opts.status ?? "pending") as never,
      description: "fixture offer",
    });
    return id;
  }

  async function makeInvitation(requestId: string, customerId: string, sp: { userId: string; profileId: string }, status = "pending") {
    const id = `offer_accept_inv_${randomUUID()}`;
    await db.insert(schema.specialistInvitations).values({
      id, requestId, customerUserId: customerId,
      specialistId: sp.profileId, specialistUserId: sp.userId, status: status as never,
    });
    return id;
  }

  const accept = async (userId: string, offerId: string) => {
    const res = await acceptPOST(new NextRequest(`https://fixture.invalid/api/offers/${offerId}/accept`, {
      method: "POST",
      headers: { cookie: `karixo_session=${tokenOf.get(userId)}`, "content-type": "application/json" },
    }), { params: Promise.resolve({ id: offerId }) });
    return { status: res.status, body: await res.json().catch(() => null) as Record<string, unknown> | null };
  };

  const stateOf = async (requestId: string) => {
    const { rows: [row] } = await pool.query(
      `SELECT r.status AS req_status, r.selected_specialist_id, r.selected_offer_id,
              (SELECT count(*)::int FROM service_contracts WHERE request_id = r.id) AS contracts,
              (SELECT total_amount FROM service_contracts WHERE request_id = r.id LIMIT 1) AS contract_total,
              (SELECT offer_id FROM service_contracts WHERE request_id = r.id LIMIT 1) AS contract_offer,
              (SELECT count(*)::int FROM payment_plans pp JOIN service_contracts sc ON sc.id = pp.contract_id WHERE sc.request_id = r.id) AS plans,
              (SELECT participant_ids FROM conversations WHERE request_id = r.id LIMIT 1) AS participants
         FROM requests r WHERE r.id = $1`,
      [requestId],
    );
    return row;
  };
  const offerStatus = async (offerId: string) =>
    (await pool.query("SELECT status FROM offers WHERE id=$1", [offerId])).rows[0]?.status as string | undefined;
  const invitationStatus = async (invitationId: string) =>
    (await pool.query("SELECT status FROM specialist_invitations WHERE id=$1", [invitationId])).rows[0]?.status as string | undefined;

  try {
    await db.insert(schema.categories).values({ id: "offer_accept_cat", name: "Fixture", slug: "offer-accept-cat" }).onConflictDoNothing();

    const customer = await makeUser("client", "cust");
    await db.insert(schema.clientProfiles).values({ id: `offer_accept_cp_${randomUUID()}`, userId: customer });
    const otherCustomer = await makeUser("client", "other");
    await db.insert(schema.clientProfiles).values({ id: `offer_accept_cp_${randomUUID()}`, userId: otherCustomer });
    const sp1 = await makeSpecialist("one");
    const sp2 = await makeSpecialist("two");

    // ── S1: happy path among several offers; losers + invitations resolved ──
    const req1 = await makeRequest(customer);
    const offer1 = await makeOffer(req1, sp1, { price: "1000000" });
    const offer2 = await makeOffer(req1, sp2, { price: "900000" });
    const inv1 = await makeInvitation(req1, customer, sp2);
    const first = await accept(customer, offer1);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body?.success, true);
    const s1 = await stateOf(req1);
    assert.equal(s1.req_status, "specialist_selected");
    assert.equal(s1.selected_specialist_id, sp1.profileId);
    assert.equal(s1.selected_offer_id, offer1);
    assert.equal(s1.contracts, 1);
    assert.equal(s1.contract_offer, offer1, "contract is bound to the accepted offer");
    assert.equal(Number(s1.contract_total), 1000000, "contract amount snapshots the accepted offer price");
    assert.equal(s1.plans, 1);
    assert.deepEqual(new Set(s1.participants as string[]), new Set([customer, sp1.userId]), "conversation has both parties");
    assert.equal(await offerStatus(offer1), "accepted");
    assert.equal(await offerStatus(offer2), "rejected", "other pending offers are rejected atomically");
    assert.equal(await invitationStatus(inv1), "closed_after_acceptance");
    const { rows: [notifCount] } = await pool.query(
      "SELECT count(*)::int AS c FROM notifications WHERE user_id=$1 AND type='offer'",
      [sp1.userId],
    );
    assert.ok(notifCount.c >= 1, "accepted specialist is notified");

    // ── S2: duplicate accept is idempotent — never a second contract ──
    const dup = await accept(customer, offer1);
    assert.equal(dup.status, 200, JSON.stringify(dup.body));
    assert.equal(dup.body?.success, true);
    const s2 = await stateOf(req1);
    assert.equal(s2.contracts, 1);
    assert.equal(s2.plans, 1, "duplicate accept creates no extra payment plan");

    // ── S3: the rejected loser can no longer be accepted (409, not 500) ──
    const loser = await accept(customer, offer2);
    assert.equal(loser.status, 409, JSON.stringify(loser.body));
    assert.equal(loser.body?.error, "OFFER_NOT_ACCEPTABLE");
    assert.equal((await stateOf(req1)).contract_offer, offer1);

    // ── S4: below-minimum offer (v2_direct) accepts cleanly; requests isolated ──
    const req2 = await makeRequest(customer);
    const cheapOffer = await makeOffer(req2, sp2, { price: "10000" });
    const cheap = await accept(customer, cheapOffer);
    assert.equal(cheap.status, 200, `small offer must not fail acceptance: ${JSON.stringify(cheap.body)}`);
    const s4 = await stateOf(req2);
    assert.equal(s4.contracts, 1);
    assert.equal(Number(s4.contract_total), 10000);
    assert.equal((await stateOf(req1)).contracts, 1, "accepting one request never disturbs another");
    assert.equal((await stateOf(req1)).selected_specialist_id, sp1.profileId);

    // ── S5: concurrent accepts of two offers — exactly one wins ──
    const req3 = await makeRequest(customer);
    const raceA = await makeOffer(req3, sp1, { price: "1100000" });
    const raceB = await makeOffer(req3, sp2, { price: "1100000" });
    const [resA, resB] = await Promise.all([accept(customer, raceA), accept(customer, raceB)]);
    assert.deepEqual([resA.status, resB.status].sort((a, b) => a - b), [200, 409],
      `concurrent accepts must serialize to one success: ${JSON.stringify([resA, resB])}`);
    const s5 = await stateOf(req3);
    assert.equal(s5.contracts, 1, "race created exactly one contract");
    assert.equal(s5.plans, 1, "race created exactly one payment plan");
    const winner = resA.status === 200 ? raceA : raceB;
    const loserOffer = resA.status === 200 ? raceB : raceA;
    assert.equal(s5.selected_offer_id, winner);
    assert.equal(s5.contract_offer, winner);
    assert.equal(await offerStatus(loserOffer), "rejected");

    // ── S6: cancelled request refuses acceptance with 409, no contract ──
    const req4 = await makeRequest(customer, { status: "cancelled" });
    const cancelledOffer = await makeOffer(req4, sp1, {});
    const cancelled = await accept(customer, cancelledOffer);
    assert.equal(cancelled.status, 409, JSON.stringify(cancelled.body));
    assert.equal(cancelled.body?.error, "REQUEST_STATE_CONFLICT");
    assert.equal((await stateOf(req4)).contracts, 0);

    // ── S7: authorization boundaries ──
    const req5 = await makeRequest(customer);
    const foreignOffer = await makeOffer(req5, sp1, {});
    assert.equal((await accept(otherCustomer, foreignOffer)).status, 403, "non-owner customer cannot accept");
    assert.equal((await accept(sp1.userId, foreignOffer)).status, 403, "specialists can never accept offers");
    assert.equal((await accept(customer, randomUUID())).status, 404, "unknown offer id is a clean 404");
    assert.equal(await offerStatus(foreignOffer), "pending", "refused attempts change nothing");

    // ── S8: direct-invitation path (invite_only + viewed invitation) ──
    const req6 = await makeRequest(customer, { visibility: "invite_only" });
    const inv6 = await makeInvitation(req6, customer, sp2, "viewed");
    const inviteOffer = await makeOffer(req6, sp2, { price: "800000" });
    const invited = await accept(customer, inviteOffer);
    assert.equal(invited.status, 200, JSON.stringify(invited.body));
    const s8 = await stateOf(req6);
    assert.equal(s8.selected_specialist_id, sp2.profileId);
    assert.equal(s8.contracts, 1);
    assert.equal(await invitationStatus(inv6), "closed_after_acceptance");

    // ── S9: withdrawn offer is not acceptable ──
    const req7 = await makeRequest(customer);
    const withdrawnOffer = await makeOffer(req7, sp1, { status: "withdrawn" });
    const withdrawn = await accept(customer, withdrawnOffer);
    assert.equal(withdrawn.status, 409, JSON.stringify(withdrawn.body));
    assert.equal(withdrawn.body?.error, "OFFER_NOT_ACCEPTABLE");

    // ── S10: non-full payment policy for the category -> clean 422, rollback ──
    await pool.query(
      `INSERT INTO payment_policies (id, version, name, payment_mode, contact_unlock_rule, category_id, service_id, is_default, is_active, fee_policy_id, min_payment)
       VALUES ('offer_accept_pay_milestone', 99, 'fixture milestone', 'milestone', 'on_payment', 'offer_accept_cat', NULL, false, true, 'fee_policy_default_v1', 0)
       ON CONFLICT (id) DO NOTHING`,
    );
    try {
      const req8 = await makeRequest(customer);
      const milestoneOffer = await makeOffer(req8, sp1, {});
      const blocked = await accept(customer, milestoneOffer);
      assert.equal(blocked.status, 422, JSON.stringify(blocked.body));
      assert.equal(blocked.body?.error, "UNSUPPORTED_PAYMENT_MODE");
      assert.equal(await offerStatus(milestoneOffer), "pending", "refusal rolls the whole accept back");
      const s10 = await stateOf(req8);
      assert.equal(s10.req_status, "offers_received");
      assert.equal(s10.contracts, 0);
    } finally {
      await pool.query("DELETE FROM payment_policies WHERE id='offer_accept_pay_milestone'").catch(() => undefined);
    }

    // ── S11: IRR-scoped fee policy -> clean 422, rollback ──
    await pool.query(
      `INSERT INTO fee_policies (id, version, name, customer_fee_type, customer_fee_value, specialist_fee_type, specialist_fee_value, currency, category_id, service_id, is_active, effective_from)
       VALUES ('offer_accept_fee_irr', 99, 'fixture irr', 'percentage', 0, 'percentage', 5, 'IRR', 'offer_accept_cat', NULL, true, now())
       ON CONFLICT (id) DO NOTHING`,
    );
    try {
      const req9 = await makeRequest(customer);
      const irrOffer = await makeOffer(req9, sp1, {});
      const blockedIrr = await accept(customer, irrOffer);
      assert.equal(blockedIrr.status, 422, JSON.stringify(blockedIrr.body));
      assert.equal(blockedIrr.body?.error, "UNSUPPORTED_CONTRACT_CURRENCY");
      assert.equal(await offerStatus(irrOffer), "pending");
      assert.equal((await stateOf(req9)).contracts, 0);
    } finally {
      await pool.query("DELETE FROM fee_policies WHERE id='offer_accept_fee_irr'").catch(() => undefined);
    }
  } finally {
    // Best-effort cleanup. Contracts and their commission snapshots are
    // immutable/restrict-FK by design, so rows of completed scenarios stay
    // in this file's disposable database (recreated fresh every run).
    const { eq, inArray } = await import("drizzle-orm");
    await db.delete(schema.notifications).where(inArray(schema.notifications.userId, created.userIds)).catch(() => undefined);
    await db.delete(schema.conversations).where(inArray(schema.conversations.requestId, created.requestIds)).catch(() => undefined);
    await db.delete(schema.sessions).where(inArray(schema.sessions.userId, created.userIds)).catch(() => undefined);
    await pool.query("DELETE FROM payment_policies WHERE id='offer_accept_pay_milestone'").catch(() => undefined);
    await pool.query("DELETE FROM fee_policies WHERE id='offer_accept_fee_irr'").catch(() => undefined);
    await db.delete(schema.users).where(inArray(schema.users.id, created.userIds)).catch(() => undefined);
    await db.delete(schema.categories).where(eq(schema.categories.id, "offer_accept_cat")).catch(() => undefined);
    await pool.end().catch(() => undefined);
  }
});
