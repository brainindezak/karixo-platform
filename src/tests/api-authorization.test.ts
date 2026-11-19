// ─── KARIXO API AUTHORIZATION REGRESSION SUITE ────────────────────────────
// Locks in three security fixes so they cannot silently regress:
//
//   1. The unauthenticated OTP endpoint that returned the code to its caller
//      is gone, and no route may ever echo an OTP in a response body again.
//   2. /api/payments/commission requires a session AND ignores client-supplied
//      rate tables (a caller could previously quote itself a 0% commission).
//   3. The public AI agent endpoints are rate limited per caller.
//
// Plus a standing invariant: every mutating API route is guarded. That last
// test is the one that matters most -- it fails for a NEW unguarded route
// someone adds later, which is how the two bugs above reached production.
//
// Requires DATABASE_URL. Run: node --env-file=.env.local npx tsx src/tests/api-authorization.test.ts

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { checkRateLimit, resetRateLimit, RATE_LIMITS } from "@/core/security/rateLimiter";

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

const API_ROOT = join(process.cwd(), "src", "app", "api");

/** Every route.ts under src/app/api, as repo-relative paths. */
function findRoutes(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) findRoutes(full, acc);
    else if (entry.name === "route.ts") acc.push(full);
  }
  return acc;
}

console.log("\n🔐 Karixo API Authorization Regression Tests");
console.log("==================================================");

const routes = findRoutes(API_ROOT);

// ─── 1. The leaking OTP endpoint stays deleted ──────────────────────────────

check(
  "send-otp: the unauthenticated OTP route is gone",
  !existsSync(join(API_ROOT, "auth", "send-otp", "route.ts"))
);

check(
  "send-otp: its src/sms.ts helper is gone",
  !existsSync(join(process.cwd(), "src", "sms.ts"))
);

// No route may return a generated OTP to the caller in production. The
// deleted route did exactly this (`code: code`) unconditionally, which made
// the whole OTP flow decorative.
//
  // The surviving otp/request route echoes the code as `_dev_otp` for local
  // auto-fill, which is legitimate ONLY while the SERVER-side dev-mode gate is
  // closed in production. The gate must never be a client-visible
  // NEXT_PUBLIC_* variable, so accept only the server runtime guards.
  {
    const ECHO = /(?:^|[^\w])(?:code|otp|otpCode|_dev_otp)\s*:\s*(?:code|otp|otpCode)\b/;
    const PROD_GUARDED =
      /(?:NODE_ENV\s*!==\s*["']production["']|!isProductionRuntime|isDevToolsEnabled|DEV_TOOLS_ENABLED)/;
    // Writing the OTP *into the database* is the whole point of the flow --
    // only an OTP travelling outward in a response body is a leak.
    const PERSISTENCE = /db\s*\.\s*(?:update|insert)|\.set\(|\.values\(/;

  const leaking: string[] = [];
  for (const file of routes) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (ECHO.test(line) && !PROD_GUARDED.test(line) && !PERSISTENCE.test(line)) {
        leaking.push(`${file.replace(process.cwd(), "")}: ${line.trim()}`);
      }
    }
  }
  check("no API route echoes an OTP to the caller in production", leaking.length === 0, leaking);
}

// ─── 2. Commission rates are server-authoritative ───────────────────────────

{
  const src = readFileSync(join(API_ROOT, "payments", "commission", "route.ts"), "utf8");

  check("commission: requires an authenticated caller", src.includes("requireCallerUser"));

  // The regression we are guarding: reading the rate table off the request.
  const clientControlled = [
    "body.rules",
    "body.defaultPercentage",
    "body.minimum",
    "body.maximum",
  ].filter((expr) => src.includes(expr));

  check(
    "commission: rate table is not taken from the request body",
    clientControlled.length === 0,
    clientControlled
  );

  check(
    "commission: uses server-side constants",
    src.includes("DEFAULT_COMMISSION_PERCENTAGE") &&
      src.includes("MIN_TRANSACTION_AMOUNT") &&
      src.includes("MAX_TRANSACTION_AMOUNT")
  );
}

// ─── 3. Public AI endpoints are rate limited ────────────────────────────────

for (const [route, budget] of [
  ["search", "agentSearch"],
  ["support", "agentSupport"],
] as const) {
  const src = readFileSync(join(API_ROOT, "agent", route, "route.ts"), "utf8");
  check(
    `agent/${route}: enforces the ${budget} budget`,
    src.includes("enforceRateLimit") && src.includes(`RATE_LIMITS.${budget}`)
  );
}

// The limiter itself must actually stop the (max + 1)th call in the window.
{
  const key = `test:agent-budget:${Date.now()}`;
  const { max } = RATE_LIMITS.agentSearch;
  let allowedCount = 0;
  for (let i = 0; i < max; i++) {
    if (checkRateLimit(key, max, RATE_LIMITS.agentSearch.windowMs).allowed) allowedCount++;
  }
  const overflow = checkRateLimit(key, max, RATE_LIMITS.agentSearch.windowMs);

  check(`agent budget: first ${max} calls allowed`, allowedCount === max, allowedCount);
  check("agent budget: the next call is blocked", overflow.allowed === false);
  check("agent budget: blocked call reports a retry delay", overflow.retryAfterSeconds > 0);
  resetRateLimit(key);
}

// Distinct callers must not share a bucket -- otherwise one abusive IP would
// lock every other user out of the endpoint.
{
  const { max, windowMs } = RATE_LIMITS.agentSearch;
  const a = `test:iso:a:${Date.now()}`;
  const b = `test:iso:b:${Date.now()}`;
  for (let i = 0; i < max; i++) checkRateLimit(a, max, windowMs);

  check("agent budget: exhausting one caller does not block another", checkRateLimit(b, max, windowMs).allowed === true);
  resetRateLimit(a);
  resetRateLimit(b);
}

// ─── 4. Standing invariant: every mutating route is guarded ─────────────────

{
  const MUTATING = /export\s+async\s+function\s+(POST|PUT|PATCH|DELETE)/;
  const GUARD =
    /requireChatCaller|changeChatBlock|requireCallerUser|getCaller|requireCaller|guardAdmin|guardStaff|guardSystem|requireStaffAccess|requirePlatformAdminAccess|requireAdmin|DEV_TOOLS_ENABLED|checkRateLimit|enforceRateLimit|consumeRateLimit/;

  // Logging out deliberately needs no valid session: a user with an expired or
  // malformed cookie must still be able to clear it.
  //
  // The former super-admin bootstrap endpoint is retired: it now answers 410
  // and mints nothing (the super admin comes from the environment), so it has
  // no session, no credentials and nothing to guard.
  const ALLOWED_UNGUARDED = new Set(["/auth/logout", "/auth/super-admin/bootstrap"]);

  const unguarded = routes
    .filter((file) => {
      const src = readFileSync(file, "utf8");
      return MUTATING.test(src) && !GUARD.test(src);
    })
    .map((file) => file.slice(API_ROOT.length).replace(/\/route\.ts$/, "").replace(/\\/g, "/"))
    .filter((route) => !ALLOWED_UNGUARDED.has(route));

  check(
    "every mutating API route has an authorization or rate-limit guard",
    unguarded.length === 0,
    unguarded
  );
}

// ─── 5. Private pages are bounced at the edge ───────────────────────────────

{
  const proxyPath = join(process.cwd(), "src", "proxy.ts");
  check("edge proxy exists", existsSync(proxyPath));

  if (existsSync(proxyPath)) {
    const src = readFileSync(proxyPath, "utf8");
    const privatePrefixes = [
      "/admin",
      "/super-admin",
      "/moderator",
      "/specialist",
      "/client",
      "/finance",
      "/profile",
      "/chat",
      "/notifications",
      "/requests",
    ];

    // The area → login-entry map is the single source of truth (the proxy
    // delegates to it), so the registry must list every private area...
    const registryPath = join(process.cwd(), "src", "core", "auth", "entries.ts");
    check("auth-entry registry exists", existsSync(registryPath));
    const registry = existsSync(registryPath) ? readFileSync(registryPath, "utf8") : "";
    const registered = privatePrefixes.filter((prefix) => registry.includes(`prefix: "${prefix}"`));
    check(
      "auth-entry registry maps all 10 private prefixes to an entry",
      registered.length === privatePrefixes.length,
      registered
    );

    // ...and the edge matcher must still run on every one of them.
    const covered = privatePrefixes.filter((prefix) => src.includes(`"${prefix}/:path*"`));
    check("edge proxy covers all 10 private prefixes", covered.length === 10, covered);
    check("edge proxy preserves the intended destination", src.includes("next"));
    // API routes must keep returning JSON 401s instead of an HTML redirect.
    // The proxy guarantees this with an explicit early-return guard (the
    // legacy regex matcher form is also accepted).
    const excludesApi =
      /\(\?!api/.test(src) ||
      /pathname === "\/api"/.test(src) ||
      /startsWith\("\/api\/"\)/.test(src);
    check("edge proxy excludes /api from its matcher", excludesApi);
  }
}

console.log("==================================================");
console.log(`📊 نتایج تست مجوزدهی: ${passed} موفق، ${failed} ناموفق از ${passed + failed} تست`);

if (failed > 0) process.exit(1);
