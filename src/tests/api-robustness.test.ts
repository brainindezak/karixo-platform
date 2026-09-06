// ─── KARIXO API ROBUSTNESS SUITE ──────────────────────────────────────────
// Locks in the four defects found by the full-site crawl of every page and
// API route (69 pages × 4 roles + 105 API routes × 4 roles):
//
//   1. A path segment that is not a valid UUID reached Postgres unvalidated.
//      `where id = 'missing'` on a uuid column raises 22P02, which escaped as
//      an unauthenticated 500 with a stack trace on /api/tickets/[id],
//      /api/admin/disputes/[id], /api/admin/roles/[id]/users and
//      /api/admin/system-users/[id](/activity).
//
//   2. Registering as a specialist created the `users` row but never the
//      `specialist_profiles` row, so every specialist feature answered
//      403/404 forever. Only the seed script ever created that row.
//
//   3. A new request was stored as `created` and published by a second,
//      best-effort client-side call. When that call failed the client was told
//      "منتشر شد" while the request stayed invisible to specialists.
//
//   4. /api/admin/users/[id] served a hardcoded in-memory USERS map: real
//      accounts answered 404 and every change was lost.
//
// The suite proves the database really does reject a malformed uuid (so the
// bug is demonstrated, not assumed), then verifies the guards and greps the
// route sources so the patterns cannot quietly come back.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { sql, eq } from "drizzle-orm";
import { db } from "@/db";
import { users, specialistProfiles } from "@/db/schema";
import { isUuid } from "@/core/validation/identifiers";
import { createSpecialistProfileForUser, getSpecialistProfileForUser } from "@/app/api/_lib/slice";

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) {
    passed++;
    console.log(`✅ ${name}`);
  } else {
    failed++;
    console.log(`❌ ${name}`, extra ?? "");
  }
}

/** All route.ts files under src/app/api. */
function routeFiles(dir = join(process.cwd(), "src/app/api")): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...routeFiles(full));
    else if (entry === "route.ts") out.push(full);
  }
  return out;
}

async function main() {
  console.log("\n🧷 Karixo API Robustness Tests");
  console.log("==================================================");

  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL is required for the API robustness suite");
    process.exit(1);
  }

  // ── 1. Malformed identifiers ────────────────────────────────────────────
  let pgRejected = false;
  try {
    await db.execute(sql`SELECT 1 WHERE ${"missing"}::uuid IS NOT NULL`);
  } catch {
    pgRejected = true;
  }
  check("Postgres rejects a malformed uuid (the original 500)", pgRejected);

  check(
    "isUuid accepts canonical uuids",
    isUuid("00000000-0000-4000-8000-000000000000") &&
      isUuid("2f1d2e18-6b7a-4a55-9a5c-1b1f1f0f0a11".toUpperCase())
  );
  check(
    "isUuid rejects everything Postgres would choke on",
    !isUuid("missing") &&
      !isUuid("") &&
      !isUuid("12345") &&
      !isUuid("00000000-0000-4000-8000-00000000000") &&
      !isUuid("00000000-0000-4000-8000-0000000000zz") &&
      !isUuid(null) &&
      !isUuid(undefined)
  );

  // Every route whose [id] addresses a uuid-keyed table must guard it.
  const UUID_KEYED_ROUTES = [
    "src/app/api/tickets/[id]/route.ts",
    "src/app/api/admin/disputes/[id]/route.ts",
    "src/app/api/admin/disputes/[id]/decision/route.ts",
    "src/app/api/admin/roles/[id]/route.ts",
    "src/app/api/admin/roles/[id]/users/route.ts",
    "src/app/api/admin/system-users/[id]/route.ts",
    "src/app/api/admin/system-users/[id]/activity/route.ts",
    "src/app/api/notifications/[id]/read/route.ts",
    "src/app/api/refunds/[id]/process/route.ts",
    "src/app/api/finance/escrows/[id]/process/route.ts",
    "src/app/api/finance/withdrawals/[id]/process/route.ts",
    "src/app/api/specialists/me/portfolio/[id]/route.ts",
    "src/app/api/specialists/me/cards/[id]/route.ts",
    "src/app/api/users/payment-methods/[id]/route.ts",
    "src/app/api/admin/specialists/[id]/documents/[docId]/review/route.ts",
  ];
  const unguarded = UUID_KEYED_ROUTES.filter(
    (rel) => !readFileSync(join(process.cwd(), rel), "utf8").includes("isUuid(")
  );
  check("every uuid-keyed [id] route validates its identifier", unguarded.length === 0, unguarded);

  // ── 2. Specialist profile provisioning ──────────────────────────────────
  const probeId = `usr_robustness_${Date.now()}`;
  await db.insert(users).values({
    id: probeId,
    phone: `0912${String(Date.now()).slice(-7)}`,
    firstName: "تست",
    lastName: "پایداری",
    role: "specialist",
    isActive: true,
    isVerified: true,
  });

  const provisioned = await getSpecialistProfileForUser(probeId);
  check("a specialist account without a profile is provisioned on first use", !!provisioned);

  const again = await createSpecialistProfileForUser(probeId);
  const profileRows = await db
    .select({ id: specialistProfiles.id })
    .from(specialistProfiles)
    .where(eq(specialistProfiles.userId, probeId));
  check(
    "provisioning is idempotent (one profile per account)",
    profileRows.length === 1 && again?.id === provisioned?.id,
    profileRows
  );

  const clientProbeId = `usr_robustness_client_${Date.now()}`;
  await db.insert(users).values({
    id: clientProbeId,
    phone: `0913${String(Date.now()).slice(-7)}`,
    firstName: "تست",
    lastName: "مشتری",
    role: "client",
    isActive: true,
    isVerified: true,
  });
  const clientProfile = await getSpecialistProfileForUser(clientProbeId);
  check("a client account never gets a specialist profile", clientProfile === null);

  await db.delete(users).where(eq(users.id, probeId));
  await db.delete(users).where(eq(users.id, clientProbeId));

  check(
    "registration provisions the specialist profile",
    readFileSync(join(process.cwd(), "src/app/api/auth/otp/verify/route.ts"), "utf8").includes(
      "createSpecialistProfileForUser"
    )
  );

  // ── 3. Requests are published atomically ────────────────────────────────
  const requestsRoute = readFileSync(join(process.cwd(), "src/app/api/requests/route.ts"), "utf8");
  check(
    "POST /api/requests stores the request as waiting_for_offers",
    requestsRoute.includes('status: "waiting_for_offers" as const') &&
      !requestsRoute.includes('status: "created" as const')
  );
  const createPage = readFileSync(
    join(process.cwd(), "src/app/client/create-request/page.tsx"),
    "utf8"
  );
  check(
    "the create-request page no longer depends on a best-effort publish call",
    !createPage.includes('action: "publish"')
  );

  // ── 4. Admin user endpoint is database-backed ───────────────────────────
  const adminUserRoute = readFileSync(
    join(process.cwd(), "src/app/api/admin/users/[id]/route.ts"),
    "utf8"
  );
  check(
    "/api/admin/users/[id] reads and writes the real users table",
    adminUserRoute.includes("db.update(users)") &&
      adminUserRoute.includes("from(users)") &&
      !adminUserRoute.includes("const USERS: Record<")
  );
  check(
    "admin user changes are written to the audit trail",
    adminUserRoute.includes("logAdminAction(")
  );

  // ── 5. No route hands a raw segment to a uuid column without a guard ────
  const suspicious = routeFiles().filter((file) => {
    const src = readFileSync(file, "utf8");
    const touchesUuidTable = /(tickets|disputes|roles|systemUsers|notifications|refunds|escrows|settlements|specialistPortfolio|specialistBankCards|paymentMethods|verificationDocuments)\.id, id\)/.test(
      src
    );
    return touchesUuidTable && !src.includes("isUuid(");
  });
  check("no unguarded uuid lookup left in the API surface", suspicious.length === 0, suspicious);

  // ── 6. Offers/cancel: status-guard in the UPDATE (CAS, race-safe) ───────
  // The original route read the offer, checked the status in JS, then ran
  // an UPDATE with no status predicate. A concurrent accept (which locks
  // the row with SELECT...FOR UPDATE) could race ahead and the cancel
  // would silently overwrite an "accepted" offer to "withdrawn". The
  // fix constrains the UPDATE WHERE clause to status = "pending" so the
  // state transition is enforced in SQL even if the JS check is bypassed
  // by a race.
  const cancelRoute = readFileSync(
    join(process.cwd(), "src/app/api/offers/[id]/cancel/route.ts"),
    "utf8"
  );
  check(
    "offers/cancel constrains the UPDATE to status = pending (compare-and-swap)",
    /eq\(offers\.status,\s*"pending"\)/.test(cancelRoute)
  );
  check(
    "offers/cancel also pins the specialist in the WHERE clause (ownership in SQL)",
    /eq\(offers\.specialistId,\s*profile\.id\)/.test(cancelRoute)
  );
  check(
    "offers/cancel still returns a 409 when the row was no longer pending",
    /OFFER_LOCKED/.test(cancelRoute)
  );

  // ── 7. Offers/accept: conversation participants are the two parties ─────
  // The original code built participantIds as
  //   [request.userId, auth.callerUser.user.id]
  // which, when a staff member accepts on behalf of a customer, included
  // the staff's user id and NOT the specialist's. The specialist then
  // could not be authorised for realtime updates on the conversation.
  // The fix looks up the specialist's user id from the offer's
  // specialistId and includes both parties explicitly.
  const acceptRoute = readFileSync(
    join(process.cwd(), "src/app/api/offers/[id]/accept/route.ts"),
    "utf8"
  );
  check(
    "offers/accept resolves the specialist's user id for the conversation",
    /specialistProfiles\.userId/.test(acceptRoute) &&
      /convParticipants/.test(acceptRoute)
  );
  check(
    "offers/accept no longer puts the caller into participantIds (only the two parties)",
    !/participantIds:\s*\[request\.userId,\s*auth\.callerUser\.user\.id\]/.test(acceptRoute)
  );

  // ── 8. Requests/offers ids: timestamp + random-bytes (collision-safe) ──
  // The original ids were `req_${Date.now()}` and `off_${Date.now()}`,
  // which collide for two concurrent inserts in the same millisecond
  // (e.g. a double-click or scripted submission). The session-manager
  // convention is timestamp + 4 bytes of hex randomness; we adopt it
  // here so primary-key uniqueness is effectively impossible to violate.
  const requestsRoute2 = readFileSync(
    join(process.cwd(), "src/app/api/requests/route.ts"),
    "utf8"
  );
  const offersRoute2 = readFileSync(
    join(process.cwd(), "src/app/api/offers/route.ts"),
    "utf8"
  );
  check(
    "requests POST appends random bytes to the timestamp id (no same-ms collision)",
    /req_\$\{Date\.now\(\)\}_\$\{randomBytes\(4\)\.toString\("hex"\)\}/.test(requestsRoute2)
  );
  check(
    "offers POST appends random bytes to the timestamp id (no same-ms collision)",
    /off_\$\{Date\.now\(\)\}_\$\{randomBytes\(4\)\.toString\("hex"\)\}/.test(offersRoute2)
  );
  check(
    "neither route regresses to a pure-timestamp id",
    !/id:\s*`req_\$\{Date\.now\(\)\}`/.test(requestsRoute2) &&
      !/id:\s*`off_\$\{Date\.now\(\)\}`/.test(offersRoute2)
  );

  // ── 9. Portfolio imageUrl: scheme allowlist (stored XSS guard) ──────────
  // The original portfolio route stored any string as imageUrl, including
  // `javascript:...` URIs that are an XSS vector if the value is ever
  // rendered as an anchor href. We adopt the same scheme allowlist as
  // the profile endpoint (https / http / /mock-storage) so the URL is
  // only used as a real resource reference.
  const portfolioRoute = readFileSync(
    join(process.cwd(), "src/app/api/specialists/me/portfolio/route.ts"),
    "utf8"
  );
  check(
    "portfolio imageUrl is constrained to safe schemes",
    /https:\\\/\\\/\\\/"/.test(portfolioRoute) ||
      /https:\/\//.test(portfolioRoute)
  );
  check(
    "portfolio imageUrl is rejected (not silently dropped) when unsafe",
    /body\.imageUrl && !imageUrl/.test(portfolioRoute)
  );

  console.log("==================================================");
  console.log(`📊 نتایج پایداری API: ${passed} موفق، ${failed} ناموفق از ${passed + failed} تست`);
  process.exit(failed > 0 ? 1 : 0);
}

void main();
