// ─── DEV-MODE / TEST-AUTH PRODUCTION GATE (issue 2) ─────────────────────────
// Verifies the fail-closed auth-bypass rules:
//   * production runtime is ALWAYS detected, even when a stale preview marker
//     is present alongside an explicit production marker,
//   * a client-visible NEXT_PUBLIC_USE_MOCK_API flag can NEVER enable dev
//     auth tools in a production-mode preview; only server-only opt-ins can,
//   * fixed dev OTP /dev-login / `_dev_otp` are impossible in production
//     runtime regardless of public flags,
//   * local non-production development still behaves normally.
//
// Runs in its own child process (see run-all), so module-level flags reflect
// the process.env at import time for the baseline while the pure functions are
// evaluated against the current environment at call time.

import {
  isProductionRuntime,
  isDevToolsEnabled,
  DEV_TOOLS_ENABLED,
} from "@/core/dev/devMode";

function fakeAuthReq(body: unknown): any {
  return {
    json: async () => body,
    headers: { get: () => "1.2.3.4" },
  };
}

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

function withEnv(env: Record<string, string | undefined>, fn: () => void) {
  const backup: Record<string, string | undefined> = {};
  for (const key of Object.keys(env)) {
    backup[key] = process.env[key];
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(env)) {
      if (backup[key] === undefined) delete process.env[key];
      else process.env[key] = backup[key];
    }
  }
}

async function withEnvAsync<T>(env: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const backup: Record<string, string | undefined> = {};
  for (const key of Object.keys(env)) {
    backup[key] = process.env[key];
    if (env[key] === undefined) delete process.env[key];
    else process.env[key] = env[key];
  }
  try {
    return await fn();
  } finally {
    for (const key of Object.keys(env)) {
      if (backup[key] === undefined) delete process.env[key];
      else process.env[key] = backup[key];
    }
  }
}

async function main() {
  console.log("\n🔐 Dev-mode/test-auth production gate");

  // ── production runtime detection (fail closed) ───────────────────────────
  withEnv(
    { NODE_ENV: "production", VERCEL_ENV: "production", CONTEXT: "deploy-preview", NEXT_PUBLIC_USE_MOCK_API: "true" },
    () => {
      check(
        "explicit production marker wins over a stale preview marker",
        isProductionRuntime() === true,
        { NODE_ENV: process.env.NODE_ENV, VERCEL_ENV: process.env.VERCEL_ENV, CONTEXT: process.env.CONTEXT }
      );
      check("production runtime cannot enable dev tools via NEXT_PUBLIC mock flag", isDevToolsEnabled() === false);
    }
  );

  withEnv(
    { NODE_ENV: "production", VERCEL_ENV: "production", CONTEXT: undefined, NEXT_PUBLIC_USE_MOCK_API: undefined },
    () => check("production runtime without any preview marker is production", isProductionRuntime() === true)
  );

  withEnv(
    { NODE_ENV: "production", CONTEXT: "production", VERCEL_ENV: "preview" },
    () => check("CONTEXT=production wins even if VERCEL_ENV says preview", isProductionRuntime() === true)
  );

  // ── production-mode previews require a SERVER-ONLY opt-in ────────────────
  withEnv(
    { NODE_ENV: "production", CONTEXT: "deploy-preview", VERCEL_ENV: undefined, NEXT_PUBLIC_USE_MOCK_API: "true", ALLOW_TEST_AUTH: undefined, E2E_ALLOW_TEST_AUTH: undefined },
    () => {
      check("production preview is not a production runtime", isProductionRuntime() === false);
      check("production preview does NOT enable dev tools from NEXT_PUBLIC flag alone", isDevToolsEnabled() === false);
    }
  );

  withEnv(
    { NODE_ENV: "production", CONTEXT: "deploy-preview", NEXT_PUBLIC_USE_MOCK_API: "true", E2E_ALLOW_TEST_AUTH: "true", ALLOW_TEST_AUTH: undefined },
    () => check("production preview enables dev tools with server-only E2E_ALLOW_TEST_AUTH", isDevToolsEnabled() === true)
  );

  withEnv(
    { NODE_ENV: "production", CONTEXT: "branch-deploy", NEXT_PUBLIC_USE_MOCK_API: "true", ALLOW_TEST_AUTH: "true", E2E_ALLOW_TEST_AUTH: undefined },
    () => check("production preview enables dev tools with server-only ALLOW_TEST_AUTH", isDevToolsEnabled() === true)
  );

  // ── local development stays usable ───────────────────────────────────────
  withEnv(
    { NODE_ENV: "development", NEXT_PUBLIC_USE_MOCK_API: undefined, ALLOW_TEST_AUTH: undefined, E2E_ALLOW_TEST_AUTH: undefined },
    () => check("local development enables dev tools without any mock flag", isDevToolsEnabled() === true)
  );

  // ── real OTP request route under a production runtime ────────────────────
  // The route's DEV_TOOLS_ENABLED constant is evaluated at module import, so
  // set production env BEFORE the dynamic import. Even though the module
  // bundle is compiled in this non-production test runner, the runtime env is
  // what the server sees at boot in a real production deploy.
  // Initialize the isolated Unix-socket fixture before emulating production
  // auth semantics. The separate TLS tests assert prod rejects local plaintext.
  await import("@/db");
  await withEnvAsync(
    {
      NODE_ENV: "production",
      CONTEXT: "production",
      VERCEL_ENV: "production",
      NEXT_PUBLIC_USE_MOCK_API: "true",
      ALLOW_TEST_AUTH: undefined,
      E2E_ALLOW_TEST_AUTH: undefined,
    },
    async () => {
      const { POST: requestOtp } = await import("@/app/api/auth/otp/request/route");
      const res = await requestOtp(
        fakeAuthReq({ phone: "09350000042", register: false })
      );
      const body = await res.json();
      check(
        "production OTP request NEVER returns _dev_otp (even with NEXT_PUBLIC mock=true)",
        (body as Record<string, unknown>)._dev_otp === undefined,
        body
      );
      check(
        "production OTP request keeps the generic enumeration-safe envelope",
        body.error !== "REGISTRATION_REQUIRED" && body.error !== "ALREADY_REGISTERED",
        body
      );
    }
  );

  // ── module-level baseline (process was started without NODE_ENV=production) ─
  check("baseline module flag is not accidentally production", DEV_TOOLS_ENABLED === isDevToolsEnabled(), {
    DEV_TOOLS_ENABLED,
    runtime: isProductionRuntime(),
  });

  console.log(`\n🔐 Dev-mode/test-auth production gate: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("❌ dev-mode security suite crashed:", err);
  process.exit(1);
});
