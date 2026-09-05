#!/usr/bin/env node
// ─── KARIXO SPECIALIST CAPABILITY RUNTIME SMOKE ─────────────────────────────
// End-to-end verification of the specialist capability engine against a RUNNING
// server and a REAL database. Complements the 46 offline suites in `npm test`:
// those prove the logic, this proves the wiring (session → route → resolver →
// serializer → HTTP status → persisted row).
//
//   node --env-file=.env.local scripts/smoke-specialist.mjs [--base URL]
//
// Requires:
//   * a dev server (npm run dev) — defaults to http://127.0.0.1:3000
//   * DEV_TOOLS_ENABLED, because it authenticates via /api/auth/dev-login
//   * DATABASE_URL, for the two steps that need SQL: resetting the fixture
//     specialist to the seeded baseline (so the run is repeatable) and flipping
//     feature.central_dashboard to prove the legacy fallback
//
// What it checks
//   1. representative service types — one service claimed per REAL workflow
//      category in the canonical taxonomy, and the workflow-scoped capability
//      flipping from hidden/NOT_APPLICABLE to enabled on that data
//   2. price_override round-trip — the column api/bookings charges from
//   3. price validation is reject-never-coerce (a boolean must not become 1 Toman)
//   4. the workflow category is server-derived: a client cannot dictate it
//   5. enabled / locked / hidden per representative specialist
//   6. no privilege escalation for a client role, and 401 for anonymous
//   7. no PII in capability or config payloads
//   8. legacy dashboard fallback — flag OFF changes presentation, never enforcement
//
// Exit code is non-zero on any failure, so this can gate a deploy.

import pg from "pg";

const args = process.argv.slice(2);
const baseIdx = args.indexOf("--base");
const BASE = baseIdx >= 0 ? args[baseIdx + 1] : "http://127.0.0.1:3000";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required (use --env-file=.env.local)");
  process.exit(2);
}

const PHONE = {
  verified: "09012346778",
  unverified: "09137343504",
  client: "09135901481",
};
const SPECIALIST_ID = "spc_verified_dev";
// The six services the seed gives the verified specialist. Anything else is
// removed at the start so every run begins from the same known state.
const SEEDED_SERVICES = [
  "svc_ac_gas_charge", "svc_ac_install", "svc_ac_repair",
  "svc_evap_cooler", "svc_package_repair", "svc_water_heater",
];

let passed = 0;
let failed = 0;
const failures = [];

function check(name, ok, extra) {
  if (ok) {
    passed++;
    console.log(`✅ ${name}`);
  } else {
    failed++;
    failures.push(name);
    console.log(`❌ ${name}`, extra === undefined ? "" : JSON.stringify(extra));
  }
}

// ─── HTTP helpers (cookie per role) ─────────────────────────────────────────
const cookies = {};

async function api(method, path, { role, body } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (role && cookies[role]) headers.Cookie = cookies[role];
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  // Capture the session cookie set by dev-login.
  const setCookie = res.headers.getSetCookie?.() ?? [];
  if (role && setCookie.length > 0) {
    cookies[role] = setCookie.map((c) => c.split(";")[0]).join("; ");
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON body (an HTML page) */
  }
  return { status: res.status, json };
}

async function login(role, phone) {
  // `role` MUST be passed: api() only stores the Set-Cookie header when it knows
  // which jar to put it in. Omitting it silently discards the session and every
  // later request 401s — which looks like 40 product failures and is really one
  // harness bug. Fail loudly instead.
  const r = await api("POST", "/api/auth/dev-login", { role, body: { phone } });
  check(`${role}: dev-login → 200`, r.status === 200, r.status);
  if (!cookies[role]) {
    console.error(
      `\n❌ ${role}: logged in (HTTP ${r.status}) but no session cookie was captured.\n` +
        `   The smoke run cannot continue without a session; aborting so this is not\n` +
        `   mistaken for a product failure.`
    );
    process.exit(2);
  }
  return r;
}

async function capabilities(role) {
  const r = await api("GET", "/api/specialists/me/capabilities", { role });
  return r.json?.data ?? null;
}

function cap(data, key) {
  return data?.capabilities.find((c) => c.key === key) ?? null;
}

// ─── SQL helpers ────────────────────────────────────────────────────────────
async function withDb(fn) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function setFlag(enabled) {
  await withDb((c) =>
    c.query(
      `UPDATE feature_flags SET enabled = $1, updated_at = now()
        WHERE key = 'feature.central_dashboard'`,
      [enabled]
    )
  );
}

async function resetFixtureSpecialist() {
  return withDb(async (c) => {
    const cfg = await c.query(
      `DELETE FROM service_booking_configs
        WHERE specialist_id = $1 AND service_id <> ALL($2::text[])`,
      [SPECIALIST_ID, SEEDED_SERVICES]
    );
    const claims = await c.query(
      `DELETE FROM specialist_services
        WHERE specialist_id = $1 AND service_id <> ALL($2::text[])`,
      [SPECIALIST_ID, SEEDED_SERVICES]
    );
    return { configs: cfg.rowCount, claims: claims.rowCount };
  });
}

async function storedPrice(serviceId) {
  return withDb(async (c) => {
    const r = await c.query(
      `SELECT price_override FROM service_booking_configs
        WHERE specialist_id = $1 AND service_id = $2`,
      [SPECIALIST_ID, serviceId]
    );
    return r.rows[0]?.price_override ?? null;
  });
}

// ─── One service per REAL workflow category ─────────────────────────────────
// Slugs from src/db/service-workflow.ts. `on_site` needs a service area;
// `online` does not (parseDeliveryInput enforces that).
const CLAIMS = [
  { slug: "demolition", expectCategory: "project", modes: ["on_site"], price: 18500000 },
  { slug: "nature-tour", expectCategory: "multi_day", modes: ["on_site"], price: 9400000 },
  { slug: "babysitting-hourly", expectCategory: "shift", modes: ["in_person"], price: 420000 },
  { slug: "it-consulting", expectCategory: "consultation", modes: ["online"], price: 1750000 },
  { slug: "leak-detection", expectCategory: "inspection", modes: ["on_site"], price: 860000 },
];

async function claimService({ slug, modes, price }) {
  const body = {
    serviceId: slug,
    deliveryModes: modes,
    priceOverride: price,
    isActive: true,
    durationMinutes: 90,
  };
  if (modes.includes("on_site") || modes.includes("in_person")) {
    body.serviceArea = { cityIds: ["tehran-city-0"], radiusKm: 25, allowsOutsideArea: false };
  }
  return api("POST", "/api/specialists/me/service-booking-configs", { role: "verified", body });
}

// ─── The run ────────────────────────────────────────────────────────────────
async function main() {
  console.log(`\n═══ KARIXO SPECIALIST CAPABILITY SMOKE — ${BASE} ═══\n`);

  // Liveness first: a dead server would otherwise look like 40 failures.
  try {
    const r = await fetch(`${BASE}/api/health`, { redirect: "manual" });
    if (!r.ok && r.status !== 404) throw new Error(`health ${r.status}`);
  } catch (err) {
    console.error(`\n❌ cannot reach ${BASE} — is the dev server running? (${err.message})`);
    process.exit(2);
  }

  console.log("── 0. reset the fixture specialist to the seeded baseline ──");
  const removed = await resetFixtureSpecialist();
  console.log(
    `   removed ${removed.configs} config + ${removed.claims} claim row(s) from a previous run`
  );

  console.log("\n── 1. sessions ──");
  await login("verified", PHONE.verified);
  await login("unverified", PHONE.unverified);
  await login("client", PHONE.client);

  console.log("\n── 2. BEFORE: appointment-only specialist ──");
  let ver = await capabilities("verified");
  if (!ver) {
    console.error(
      "\n❌ the capabilities payload did not resolve for an authenticated specialist.\n" +
        "   Aborting: every later assertion depends on this response."
    );
    process.exit(2);
  }
  check("capabilities payload resolves", true);
  check("all 18 capabilities resolve and the summary adds up",
    ver?.summary.total === 18 &&
    ver.summary.enabled + ver.summary.locked + ver.summary.hidden === 18, ver?.summary);
  check("service_workflow is hidden NOT_APPLICABLE with appointment-only services",
    cap(ver, "service_workflow")?.status === "hidden" &&
    cap(ver, "service_workflow")?.code === "NOT_APPLICABLE", cap(ver, "service_workflow"));
  check("the fixture specialist starts with the 6 seeded claims",
    ver?.standing.claimedServices === 6, ver?.standing.claimedServices);

  console.log("\n── 3. claim one service per REAL workflow category ──");
  for (const c of CLAIMS) {
    const r = await claimService(c);
    check(`claim ${c.expectCategory.padEnd(12)} (${c.slug}) → 200`, r.status === 200, r.json?.error);
  }

  console.log("\n── 4. AFTER: the workflow capability flips on real service data ──");
  ver = await capabilities("verified");
  check("service_workflow is now ENABLED (a project service was claimed)",
    cap(ver, "service_workflow")?.status === "enabled", cap(ver, "service_workflow"));
  check("claimed services grew to 11 (6 seeded + 5 new)",
    ver?.standing.claimedServices === 11, ver?.standing.claimedServices);

  console.log("\n── 5. price_override round-trip + server-derived category ──");
  const cfgRes = await api("GET", "/api/specialists/me/service-booking-configs", { role: "verified" });
  const configs = cfgRes.json?.data?.configs ?? [];
  const bySlug = new Map(configs.map((c) => [c.serviceSlug, c]));
  for (const c of CLAIMS) {
    const row = bySlug.get(c.slug);
    check(`${c.slug}: service_category is server-derived as ${c.expectCategory}`,
      row?.serviceCategory === c.expectCategory, row?.serviceCategory);
    check(`${c.slug}: price_override round-tripped as ${c.price}`,
      row?.priceOverride === c.price, row?.priceOverride);
    check(`${c.slug}: Persian workflow label present`,
      typeof row?.serviceCategoryLabelFa === "string" && row.serviceCategoryLabelFa.length > 1,
      row?.serviceCategoryLabelFa);
    // The column api/bookings charges from must hold the same value.
    const stored = await storedPrice(row?.serviceId ?? `svc_${c.slug.replace(/-/g, "_")}`);
    check(`${c.slug}: the persisted price_override column matches`,
      Number(stored) === c.price, stored);
  }
  check("all 5 workflow categories are represented",
    CLAIMS.every((c) => bySlug.get(c.slug)?.serviceCategory === c.expectCategory));
  check("a pre-seeded service keeps NO override (catalog floor still applies)",
    bySlug.get("ac-repair")?.priceOverride == null, bySlug.get("ac-repair")?.priceOverride);

  console.log("\n── 6. price validation is reject-never-coerce ──");
  for (const [label, value] of [
    ["zero", 0], ["negative", -5000], ["above column precision", 1e14],
    ["non-numeric string", "abc"], ["BOOLEAN true (the coercion bug)", true],
    ["array", [5]], ["object", {}],
  ]) {
    const r = await claimService({ slug: "demolition", modes: ["on_site"], price: value });
    check(`priceOverride=${label} → 400 PRICE_OVERRIDE_INVALID`,
      r.status === 400 && r.json?.error === "PRICE_OVERRIDE_INVALID",
      { status: r.status, error: r.json?.error });
  }
  const nullRes = await claimService({ slug: "demolition", modes: ["on_site"], price: null });
  check("priceOverride=null is accepted and clears the override",
    nullRes.status === 200 && (await storedPrice("svc_demolition")) === null,
    await storedPrice("svc_demolition"));

  console.log("\n── 7. the workflow category cannot be dictated by a client ──");
  await api("POST", "/api/specialists/me/service-booking-configs", {
    role: "verified",
    body: {
      serviceId: "demolition",
      deliveryModes: ["on_site"],
      serviceArea: { cityIds: ["tehran-city-0"], radiusKm: 25, allowsOutsideArea: false },
      serviceCategory: "appointment",   // smuggled
      bookingMode: "direct_booking",    // smuggled: forbidden above LOW risk
      bookingType: "direct",            // legacy spelling, also smuggled
      isActive: true,
    },
  });
  const smuggled = new Map(
    ((await api("GET", "/api/specialists/me/service-booking-configs", { role: "verified" }))
      .json?.data?.configs ?? []).map((c) => [c.serviceSlug, c])
  ).get("demolition");
  check("smuggled serviceCategory=appointment was IGNORED (stays project)",
    smuggled?.serviceCategory === "project", smuggled?.serviceCategory);
  check("smuggled bookingMode=direct_booking was REJECTED for a MEDIUM-risk service",
    smuggled && smuggled.bookingMode !== "direct_booking", smuggled?.bookingMode);
  check("bookingType stays consistent with the derived mode",
    smuggled?.bookingType !== "direct", smuggled?.bookingType);

  console.log("\n── 8. enabled / locked / hidden per representative specialist ──");
  const unver = await capabilities("unverified");
  if (!unver) {
    console.error("\n❌ the capabilities payload did not resolve for the unverified specialist.");
    process.exit(2);
  }
  check("unverified: 11 baseline capabilities enabled", unver.summary.enabled === 11, unver.summary);
  check("unverified: service_workflow hidden (nothing claimed)",
    cap(unver, "service_workflow")?.status === "hidden" &&
    cap(unver, "service_workflow")?.code === "NOT_APPLICABLE");
  check("unverified: offers/booking/jobs/payout locked on VERIFICATION_REQUIRED",
    ["offers", "booking", "jobs", "payout"].every((k) => cap(unver, k)?.code === "VERIFICATION_REQUIRED"),
    Object.fromEntries(["offers", "booking", "jobs", "payout"].map((k) => [k, cap(unver, k)?.code])));
  check("verified: strictly more enabled than unverified",
    ver.summary.enabled > unver.summary.enabled, [ver.summary.enabled, unver.summary.enabled]);
  check("verified: payout locked on BANK_CARD_REQUIRED, not on identity",
    cap(ver, "payout")?.code === "BANK_CARD_REQUIRED", cap(ver, "payout")?.code);
  check("every locked capability carries a next action + prerequisites",
    [ver, unver].every((d) => d.capabilities
      .filter((c) => c.status === "locked")
      .every((c) => c.nextAction?.href?.startsWith("/") && c.prerequisites.length > 0)));
  check("no lock dead-ends on /login",
    [ver, unver].every((d) => d.capabilities
      .filter((c) => c.status === "locked")
      .every((c) => c.nextAction.href !== "/login")));

  console.log("\n── 9. privilege escalation ──");
  for (const ep of ["service-booking-configs", "withdrawals", "booking-settings",
    "portfolio", "cards", "escrow-release"]) {
    const r = await api("POST", `/api/specialists/me/${ep}`, {
      role: "client",
      body: { serviceId: "demolition", amount: 1000, deliveryModes: ["online"] },
    });
    check(`client POST /me/${ep} → 403`, r.status === 403, r.status);
  }
  const cliCaps = await api("GET", "/api/specialists/me/capabilities", { role: "client" });
  check("client GET /me/capabilities → 403 ROLE_MISMATCH",
    cliCaps.status === 403 && cliCaps.json?.error === "ROLE_MISMATCH", cliCaps.json?.error);
  check("a client sees every capability hidden (no leak)",
    Array.isArray(cliCaps.json?.capabilities) &&
    cliCaps.json.capabilities.every((c) => c.status === "hidden"));
  check("anonymous GET /me/capabilities → 401",
    (await api("GET", "/api/specialists/me/capabilities")).status === 401);
  check("anonymous GET /me/service-booking-configs → 401",
    (await api("GET", "/api/specialists/me/service-booking-configs")).status === 401);

  console.log("\n── 10. no PII in capability or config payloads ──");
  // Scan KEY names, not raw substrings: the canonical taxonomy legitimately
  // contains `svc_secretary_service`, so a naive 'secret' substring match is a
  // false positive, not a leak.
  const FORBIDDEN_KEY = /(file_?url|document_?url|masked_?pan|pan_?hash|iban|national_?id|password|otp|secret|token|image_?url|document_?number|card_?number|cvv)/i;
  const leaks = [];
  (function walk(node, path) {
    if (Array.isArray(node)) return node.forEach((v, i) => walk(v, `${path}[${i}]`));
    if (node && typeof node === "object") {
      return Object.entries(node).forEach(([k, v]) => {
        if (FORBIDDEN_KEY.test(k)) leaks.push(`${path}/${k}`);
        walk(v, `${path}/${k}`);
      });
    }
  })([ver, unver, cliCaps.json, cfgRes.json], "");
  check("no credential/document/PII key in any payload", leaks.length === 0, leaks.slice(0, 8));

  console.log("\n── 11. legacy dashboard fallback (flag OFF changes presentation only) ──");
  await setFlag(false);
  const offData = await capabilities("verified");
  check("flag OFF ⇒ presentation.central_dashboard === false",
    offData?.presentation?.["feature.central_dashboard"] === false, offData?.presentation);
  const offWithdraw = await api("POST", "/api/specialists/me/withdrawals", {
    role: "verified", body: { amount: 1000 },
  });
  check("enforcement is NOT flag-gated: withdrawal still 403 with the flag off",
    offWithdraw.status === 403, offWithdraw.status);
  check("same lock code with the flag off (BANK_CARD_REQUIRED)",
    offWithdraw.json?.error === "BANK_CARD_REQUIRED", offWithdraw.json?.error);
  check("all 18 capabilities still resolve with the flag off", offData?.summary.total === 18);
  const offPage = await fetch(`${BASE}/specialist/dashboard`, {
    headers: { Cookie: cookies.verified }, redirect: "manual",
  });
  check("GET /specialist/dashboard → 200 with the flag OFF (legacy body renders)",
    offPage.status === 200, offPage.status);

  await setFlag(true);
  const onData = await capabilities("verified");
  check("flag ON ⇒ presentation.central_dashboard === true",
    onData?.presentation?.["feature.central_dashboard"] === true, onData?.presentation);
  check("flipping the flag changed NO capability state (presentation only)",
    JSON.stringify(offData.capabilities.map((c) => [c.key, c.status, c.code])) ===
    JSON.stringify(onData.capabilities.map((c) => [c.key, c.status, c.code])));
  const onPage = await fetch(`${BASE}/specialist/dashboard`, {
    headers: { Cookie: cookies.verified }, redirect: "manual",
  });
  check("GET /specialist/dashboard → 200 with the flag ON (central engine renders)",
    onPage.status === 200, onPage.status);

  console.log("\n── 12. restore the fixture baseline ──");
  const restored = await resetFixtureSpecialist();
  await setFlag(true);
  console.log(`   removed ${restored.configs} config + ${restored.claims} claim row(s); flag left ON`);

  console.log(`\n${"═".repeat(52)}`);
  console.log(`SMOKE: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.log("failed checks:");
    for (const f of failures) console.log(`  • ${f}`);
    console.log("═".repeat(52));
    process.exit(1);
  }
  console.log("🎉 RUNTIME SMOKE PASSED");
  console.log("═".repeat(52));
  process.exit(0);
}

main().catch((err) => {
  console.error("\n❌ smoke run crashed:", err);
  process.exit(2);
});
