// Regression coverage for the production POST /api/offers NOT_FOUND defect:
// a bidding specialist could see an open marketplace request (safe view) but
// the submission route read the base `requests` table, whose SELECT policy
// (karixo_rls_request_visible) intentionally hides private columns of open
// requests from specialists who have not offered yet -> zero rows -> 404.
// The fix (migration 0129) adds the narrow definer accessor
// karixo_rls_request_offer_context without widening any policy; this suite
// drives the REAL route handler with the app pool connected as
// karixo_runtime, real signed sessions and RLS-bound identities.
import assert from "node:assert/strict";
import { realpathSync, statSync, readFileSync } from "node:fs";
import test from "node:test";
import pg from "pg";

const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;
const localAdminUrl = process.env.KARIXO_OFFER_CONTEXT_ADMIN_URL;
const localRuntimeUrl = process.env.KARIXO_OFFER_CONTEXT_RUNTIME_URL;
const database = "karixo_offer_context_suite";
const active = Boolean(socket) || Boolean(localAdminUrl && localRuntimeUrl);

test("specialist can submit an offer on an open marketplace request under runtime RLS (0129)", { skip: !active, timeout: 120_000 }, async () => {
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
    } catch { /* harness supplies the secret in CI */ }
  }
  const secret = process.env.DATABASE_RLS_CONTEXT_SECRET;
  assert.match(secret ?? "", /^[a-fA-F0-9]{64}$/, "DATABASE_RLS_CONTEXT_SECRET must be 64 hex chars");
  process.env.DATABASE_URL = runtimeUrl;
  process.env.DATABASE_SSL = "false";
  process.env.DATABASE_RLS_CONTEXT_ENABLED = "true";
  (process.env as Record<string, string>).NODE_ENV = "test";

  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  const sfx = crypto.randomUUID().replaceAll("-", "");
  const cust = `oc_cust_${sfx}`, spec1 = `oc_spec1_${sfx}`, spec2 = `oc_spec2_${sfx}`;
  const specStale = `oc_specstale_${sfx}`, specOther = `oc_specother_${sfx}`, specIncomplete = `oc_specinc_${sfx}`;
  const clp = `oc_clp_${sfx}`;
  const sp1 = `oc_sp1_${sfx}`, sp2 = `oc_sp2_${sfx}`, spStale = `oc_spstale_${sfx}`, spOther = `oc_spother_${sfx}`;
  const cat = `oc_cat_${sfx}`, sub = `oc_sub_${sfx}`;
  const svc = `svc_oc_${sfx}`, svcOther = `svc_oc_other_${sfx}`;
  const reqOpen = `req_oc_open_${sfx}`, reqOpen2 = `req_oc_open2_${sfx}`, reqOpen3 = `req_oc_open3_${sfx}`, reqOpenFresh = `req_oc_openfresh_${sfx}`;
  const reqClosedMine = `req_oc_closedmine_${sfx}`, reqClosedOther = `req_oc_closedother_${sfx}`, reqDraft = `req_oc_draft_${sfx}`;
  const offerMine = `off_oc_mine_${sfx}`, offerOther = `off_oc_other_${sfx}`;
  let pool: { end: () => Promise<void> } | undefined;

  try {
    // Keep the DB-side signing key in sync with the app secret (idempotent;
    // the disposable harness already does this per migrated database).
    await admin.query(`INSERT INTO karixo_private.rls_signing_key(singleton,secret) VALUES(true,$1)
      ON CONFLICT(singleton) DO UPDATE SET secret=excluded.secret,updated_at=now()`, [Buffer.from(secret as string, "hex")]);

    await admin.query(`INSERT INTO public.users(id,phone,role,is_active,is_verified,phone_verified_at) VALUES
      ($1,'09121110001','client',true,true,now()),
      ($2,'09121110002','specialist',true,true,now()),
      ($3,'09121110003','specialist',true,true,now()),
      ($4,'09121110004','specialist',true,true,now()),
      ($5,'09121110005','specialist',true,true,now()),
      ($6,'09121110006','specialist',true,true,now())`,
      [cust, spec1, spec2, specStale, specOther, specIncomplete]);
    await admin.query(`INSERT INTO public.client_profiles(id,user_id) VALUES ($1,$2)`, [clp, cust]);
    await admin.query(`INSERT INTO public.specialist_profiles(id,user_id,verification_status,is_available) VALUES
      ($1,$2,'approved',true),($3,$4,'approved',true),($5,$6,'approved',true),($7,$8,'approved',true)`,
      [sp1, spec1, sp2, spec2, spStale, specStale, spOther, specOther]);
    await admin.query(`INSERT INTO public.specialist_private_profiles(specialist_id) VALUES ($1),($2),($3),($4)`, [sp1, sp2, spStale, spOther]);
    await admin.query(`INSERT INTO public.categories(id,name,slug,is_active,parent_id) VALUES
      ($1,'offer-context root',$2,true,NULL),($3,'offer-context sub',$4,true,$1)`,
      [cat, `oc-cat-${sfx}`, sub, `oc-sub-${sfx}`]);
    await admin.query(`INSERT INTO public.services(id,category_id,name,slug,min_price,is_active) VALUES
      ($1,$2,'offer-context service',$3,100,true),($4,$2,'offer-context other service',$5,100,true)`,
      [svc, sub, `oc-svc-${sfx}`, svcOther, `oc-svc-other-${sfx}`]);
    // Fixture services are outside the canonical taxonomy, so carry explicit
    // admin risk overrides (LOW, no licence) — otherwise risk resolution is
    // null and every eligibility path fails closed (risk_rule_missing).
    await admin.query(`INSERT INTO public.service_risk_overrides(service_id,risk_level,requires_license,reason_fa) VALUES
      ($1,'LOW',false,'offer-context disposable fixture'),($2,'LOW',false,'offer-context disposable fixture')`,
      [svc, svcOther]);
    // Qualified specialists: active claim + delivery configuration + approved
    // stored qualification (onboarding-complete under the Mission 9 model).
    await admin.query(`INSERT INTO public.specialist_services(specialist_id,service_id,is_active) VALUES
      ($1,$5,true),($2,$5,true),($3,$5,true),($4,$6,true)`, [sp1, sp2, spStale, spOther, svc, svcOther]);
    await admin.query(`INSERT INTO public.service_booking_configs(specialist_id,service_id,is_active,delivery_modes) VALUES
      ($1,$5,true,'["online"]'::jsonb),($2,$5,true,'["online"]'::jsonb),($3,$5,true,'["online"]'::jsonb),($4,$6,true,'["online"]'::jsonb)`,
      [sp1, sp2, spStale, spOther, svc, svcOther]);
    // spStale carries a stale stored row: the capability-freshness probe must
    // re-evaluate through the offer-context read and unblock the submission.
    await admin.query(`INSERT INTO public.specialist_service_qualifications(specialist_id,service_id,status,path) VALUES
      ($1,$4,'approved','auto'),($2,$4,'approved','auto'),($3,$4,'review_required','legacy'),($5,$6,'approved','auto')`,
      [sp1, sp2, spStale, svc, spOther, svcOther]);
    await admin.query(`INSERT INTO public.requests(id,client_id,user_id,category_id,service_id,title,description,status) VALUES
      ($1,$2,$3,$4,$5,'Open offer context request','open','waiting_for_offers'),
      ($6,$2,$3,$4,$5,'Second open request','open two','offers_received'),
      ($7,$2,$3,$4,$5,'Third open request','open three','waiting_for_offers'),
      ($8,$2,$3,$4,$5,'Fresh open request','fresh','waiting_for_offers'),
      ($9,$2,$3,$4,$5,'Draft request','draft','created')`,
      [reqOpen, clp, cust, cat, svc, reqOpen2, reqOpen3, reqOpenFresh, reqDraft]);
    await admin.query(`INSERT INTO public.requests(id,client_id,user_id,category_id,service_id,title,description,status,selected_specialist_id) VALUES
      ($1,$2,$3,$4,$5,'Closed my request','closed mine','specialist_selected',$7),
      ($6,$2,$3,$4,$5,'Closed other request','closed other','specialist_selected',$8)`,
      [reqClosedMine, clp, cust, cat, svc, reqClosedOther, sp1, sp2]);
    await admin.query(`INSERT INTO public.offers(id,request_id,specialist_id,user_id,price,status,description) VALUES
      ($1,$2,$3,$4,'100000','accepted','seeded own offer'),
      ($5,$6,$7,$8,'100000','accepted','seeded other offer')`,
      [offerMine, reqClosedMine, sp1, spec1, offerOther, reqClosedOther, sp2, spec2]);
    await admin.query(`UPDATE public.requests SET selected_offer_id=$2 WHERE id=$1`, [reqClosedMine, offerMine]);
    await admin.query(`UPDATE public.requests SET selected_offer_id=$2 WHERE id=$1`, [reqClosedOther, offerOther]);

    const [{ createSession, SESSION_COOKIE }, route, { db, pool: appPool }, { runWithRlsUserIdentity }, { sql }] = await Promise.all([
      import("../../src/app/api/_lib/session-manager"),
      import("../../src/app/api/offers/route"),
      import("../../src/db"),
      import("../../src/db/rls-identity"),
      import("drizzle-orm"),
    ]);
    pool = appPool;
    const { NextRequest } = await import("next/server");
    const tokens: Record<string, string> = {};
    for (const [key, userId] of [["spec1", spec1], ["spec2", spec2], ["specStale", specStale], ["specOther", specOther], ["specIncomplete", specIncomplete]] as const) {
      tokens[key] = (await createSession({ userId })).token;
    }

    async function postOffer(token: string, requestId: string) {
      const req = new NextRequest("http://localhost/api/offers", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE}=${token}` },
        body: JSON.stringify({ requestId, price: 500000, estimatedDays: 3, description: "Professional offer with warranty and on-time delivery" }),
      });
      const res = await route.POST(req);
      const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      return { status: res.status, json };
    }
    async function offerCount(requestId: string, userId?: string) {
      const r = userId
        ? await admin.query(`SELECT count(*)::int AS n FROM public.offers WHERE request_id=$1 AND user_id=$2`, [requestId, userId])
        : await admin.query(`SELECT count(*)::int AS n FROM public.offers WHERE request_id=$1`, [requestId]);
      return r.rows[0].n as number;
    }

    // ── Headline regression: open marketplace request, runtime identity ──
    const created = await postOffer(tokens.spec1, reqOpen);
    assert.equal(created.status, 200, `offer on open request must succeed: ${JSON.stringify(created.json)}`);
    assert.equal(created.json?.success, true);
    const createdId = (created.json?.data as { id?: string } | undefined)?.id;
    assert.ok(createdId, "created offer id returned");
    const stored = await admin.query(`SELECT request_id,specialist_id,user_id,status FROM public.offers WHERE id=$1`, [createdId]);
    assert.deepEqual(stored.rows[0], { request_id: reqOpen, specialist_id: sp1, user_id: spec1, status: "pending" });

    // Duplicate submission stays a race-safe 409.
    const dup = await postOffer(tokens.spec1, reqOpen);
    assert.equal(dup.status, 409, JSON.stringify(dup.json));
    assert.equal(dup.json?.error, "DUPLICATE_OFFER");

    // offers_received is equally admissible, for a different specialist.
    const created2 = await postOffer(tokens.spec2, reqOpen2);
    assert.equal(created2.status, 200, JSON.stringify(created2.json));

    // Stale stored qualification: freshness probe (offer-context read) refreshes.
    const created3 = await postOffer(tokens.specStale, reqOpen3);
    assert.equal(created3.status, 200, `stale-row specialist must be refreshed, not blocked: ${JSON.stringify(created3.json)}`);

    // Genuinely missing request: 404 NOT_FOUND (identity bound, no leak).
    const missing = await postOffer(tokens.spec1, `req_oc_missing_${sfx}`);
    assert.equal(missing.status, 404, JSON.stringify(missing.json));
    assert.equal(missing.json?.error, "NOT_FOUND");

    // Closed request where another specialist was selected and the caller has
    // no offer: invisible -> 404, and definitely no offer written.
    const closedOther = await postOffer(tokens.spec1, reqClosedOther);
    assert.equal(closedOther.status, 404, JSON.stringify(closedOther.json));
    assert.equal(await offerCount(reqClosedOther, spec1), 0);

    // Closed request where the caller already offered: visible via own offer
    // -> proper status error, not NOT_FOUND.
    const closedMine = await postOffer(tokens.spec1, reqClosedMine);
    assert.equal(closedMine.status, 409, JSON.stringify(closedMine.json));
    assert.equal(closedMine.json?.error, "REQUEST_CLOSED");

    // Unpublished (created) request: not marketplace-visible -> 404.
    const draft = await postOffer(tokens.spec1, reqDraft);
    assert.equal(draft.status, 404, JSON.stringify(draft.json));
    assert.equal(await offerCount(reqDraft), 0);

    // Qualified for a different service only: per-service central evaluation
    // denies with a distinct 403 — never NOT_FOUND, never an offer row.
    const wrongService = await postOffer(tokens.specOther, reqOpen);
    assert.equal(wrongService.status, 403, JSON.stringify(wrongService.json));
    assert.notEqual(wrongService.json?.error, "NOT_FOUND");
    assert.equal(await offerCount(reqOpen, specOther), 0);

    // Onboarding-incomplete specialist: canonical 403 gate before any lookup.
    const incomplete = await postOffer(tokens.specIncomplete, reqOpen);
    assert.equal(incomplete.status, 403, JSON.stringify(incomplete.json));
    assert.equal(incomplete.json?.error, "ONBOARDING_REQUIRED");

    // ── SQL boundary: base policy NOT widened; RPC admission matrix ──
    const privileges = (await admin.query(`
      SELECT has_function_privilege('karixo_runtime','public.karixo_rls_request_offer_context(text)','EXECUTE') AS runtime_exec,
             has_function_privilege('public','public.karixo_rls_request_offer_context(text)','EXECUTE') AS public_exec`)).rows[0];
    assert.deepEqual(privileges, { runtime_exec: true, public_exec: false });

    await runWithRlsUserIdentity({ kind: "user", subject: spec1 }, async () => {
      // Fresh open request with no offers yet: this is the exact production
      // shape that used to 404 (base policy hides it, RPC admits it).
      const base = await db.execute(sql`SELECT id FROM public.requests WHERE id=${reqOpenFresh}`);
      assert.equal((base as unknown as { rows: unknown[] }).rows.length, 0,
        "base-table policy must stay narrow: bidding specialist still cannot read private columns");
      const rows = (await db.execute(sql`SELECT id,user_id,title,service_id,status FROM public.karixo_rls_request_offer_context(${reqOpenFresh})`) as unknown as { rows: Array<Record<string, string>> }).rows;
      assert.equal(rows.length, 1);
      assert.deepEqual(
        { id: rows[0].id, user_id: rows[0].user_id, service_id: rows[0].service_id, status: rows[0].status },
        { id: reqOpenFresh, user_id: cust, service_id: svc, status: "waiting_for_offers" });
      for (const invisible of [reqClosedOther, reqDraft, `req_oc_missing_${sfx}`]) {
        const r = await db.execute(sql`SELECT id FROM public.karixo_rls_request_offer_context(${invisible})`);
        assert.equal((r as unknown as { rows: unknown[] }).rows.length, 0, `RPC must hide ${invisible}`);
      }
      const mine = await db.execute(sql`SELECT id,status FROM public.karixo_rls_request_offer_context(${reqClosedMine})`);
      assert.equal((mine as unknown as { rows: Array<{ status: string }> }).rows[0]?.status, "specialist_selected",
        "own-offer visibility keeps the closed request legible for a proper 409");
      const bound = await db.execute(sql`SELECT public.karixo_rls_user_id() AS uid`);
      assert.equal((bound as unknown as { rows: Array<{ uid: string }> }).rows[0]?.uid, spec1,
        "bound identity echoes the session subject (route 404-vs-503 discriminator premise)");
    });

    await runWithRlsUserIdentity({ kind: "user", subject: cust }, async () => {
      const r = await db.execute(sql`SELECT id FROM public.karixo_rls_request_offer_context(${reqOpen})`);
      assert.equal((r as unknown as { rows: unknown[] }).rows.length, 1, "owner visibility branch");
    });

    // Unbound standalone query: identity is null — the route maps this shape
    // to 503 RLS_CONTEXT_UNAVAILABLE instead of masking it as NOT_FOUND.
    const unboundUid = await db.execute(sql`SELECT public.karixo_rls_user_id() AS uid`);
    assert.equal((unboundUid as unknown as { rows: Array<{ uid: string | null }> }).rows[0]?.uid, null);
  } finally {
    const quiet = async (q: string, p: unknown[] = []) => { try { await admin.query(q, p); } catch { /* best-effort cleanup */ } };
    await quiet(`DELETE FROM public.notifications WHERE user_id=$1`, [cust]);
    await quiet(`DELETE FROM public.offers WHERE request_id IN ($1,$2,$3,$4,$5,$6,$7)`, [reqOpen, reqOpen2, reqOpen3, reqOpenFresh, reqClosedMine, reqClosedOther, reqDraft]);
    await quiet(`DELETE FROM public.requests WHERE id IN ($1,$2,$3,$4,$5,$6,$7)`, [reqOpen, reqOpen2, reqOpen3, reqOpenFresh, reqClosedMine, reqClosedOther, reqDraft]);
    await quiet(`DELETE FROM public.sessions WHERE user_id IN ($1,$2,$3,$4,$5,$6)`, [cust, spec1, spec2, specStale, specOther, specIncomplete]);
    await quiet(`DELETE FROM public.specialist_service_qualifications WHERE specialist_id IN ($1,$2,$3,$4)`, [sp1, sp2, spStale, spOther]);
    await quiet(`DELETE FROM public.service_booking_configs WHERE specialist_id IN ($1,$2,$3,$4)`, [sp1, sp2, spStale, spOther]);
    await quiet(`DELETE FROM public.specialist_services WHERE specialist_id IN ($1,$2,$3,$4)`, [sp1, sp2, spStale, spOther]);
    await quiet(`DELETE FROM public.specialist_private_profiles WHERE specialist_id IN ($1,$2,$3,$4)`, [sp1, sp2, spStale, spOther]);
    await quiet(`DELETE FROM public.specialist_profiles WHERE id IN ($1,$2,$3,$4)`, [sp1, sp2, spStale, spOther]);
    await quiet(`DELETE FROM public.client_profiles WHERE id=$1`, [clp]);
    await quiet(`DELETE FROM public.service_risk_overrides WHERE service_id IN ($1,$2)`, [svc, svcOther]);
    await quiet(`DELETE FROM public.services WHERE id IN ($1,$2)`, [svc, svcOther]);
    await quiet(`DELETE FROM public.categories WHERE id IN ($1,$2)`, [cat, sub]);
    await quiet(`DELETE FROM public.users WHERE id IN ($1,$2,$3,$4,$5,$6)`, [cust, spec1, spec2, specStale, specOther, specIncomplete]);
    await pool?.end().catch(() => {});
    await admin.end().catch(() => {});
  }
});
