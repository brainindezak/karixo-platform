// ─── KARIXO REGISTRATION PERSISTENCE TEST ─────────────────────────────────
// End-to-end check that a fresh registration (OTP request → verify) persists
// a verified user row with the submitted profile fields. This guards the
// exact symptom reported by Supabase users: "registration succeeds in the UI
// but the user is never saved".
//
// Requires DATABASE_URL (like provider-failures.test.ts).
// Run with: DATABASE_URL=… npx tsx src/tests/registration-flow.test.ts

import { POST as requestOtp } from "@/app/api/auth/otp/request/route";
import { POST as verifyOtp } from "@/app/api/auth/otp/verify/route";
import { db } from "@/db";
import { users } from "@/db/schema";
import { otpChallenges } from "@/db/otp-schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { CURRENT_TERMS_VERSION } from "@/core/legal/terms";
import { eq } from "drizzle-orm";

function fakeReq(body: unknown, headers: Record<string, string> = {}): any {
  return {
    json: async () => body,
    headers: {
      get: (name: string) => headers[name.toLowerCase()] ?? null,
    },
  } as any;
}

const PHONE = "09120001111";

async function main() {
  let passed = 0;
  let failed = 0;
  const check = (name: string, ok: boolean, extra?: unknown) => {
    if (ok) {
      passed++;
      console.log(`✅ ${name}`);
    } else {
      failed++;
      console.log(`❌ ${name}`, extra ?? "");
    }
  };

  // Self-heal first: this also verifies the runtime schema bootstrap creates
  // the auth tables on a fresh database (e.g. Supabase with no migrations).
  await ensureAuthSchema();

  // Clean slate for a deterministic run.
  await db.delete(users).where(eq(users.phone, PHONE));
  await db.delete(otpChallenges).where(eq(otpChallenges.phone, PHONE));

  // 1. Request OTP for registration.
  const reqRes = await requestOtp(fakeReq({ phone: PHONE, register: true }, { "x-forwarded-for": "1.2.3.4" }));
  const reqBody = await reqRes.json();
  check("OTP request returns 200", reqRes.status === 200, reqBody);

  // 2. The OTP is stored ONLY as an HMAC digest in otp_challenges — the
  //    plaintext code is available exclusively through the dev-only echo
  //    (`_dev_otp`, absent in production builds).
  const [challenge] = await db.select().from(otpChallenges).where(eq(otpChallenges.phone, PHONE)).limit(1);
  check("otp challenge persisted before verify", !!challenge);
  check(
    "otp is NOT stored in plaintext",
    !!challenge && !!reqBody._dev_otp && challenge.code !== reqBody._dev_otp
  );

  // 3. Verify (register) with profile fields.
  const verRes = await verifyOtp(
    fakeReq(
      {
        phone: PHONE,
        code: reqBody._dev_otp,
        register: true,
        firstName: "علی",
        lastName: "محمدی",
        role: "client",
        acceptedTerms: true,
        termsVersion: CURRENT_TERMS_VERSION,
      },
      { "x-forwarded-for": "1.2.3.4" }
    )
  );
  const verBody = await verRes.json();
  check("OTP verify returns 200", verRes.status === 200, verBody);

  // 4. Assert the user row is fully persisted and verified.
  const [row] = await db.select().from(users).where(eq(users.phone, PHONE)).limit(1);
  check("user row exists after registration", !!row);
  check("user is verified", row?.isVerified === true);
  check("first name persisted", row?.firstName === "علی", row?.firstName);
  check("last name persisted", row?.lastName === "محمدی", row?.lastName);
  check("role persisted", row?.role === "client", row?.role);
  check("terms accepted persisted", row?.acceptedTerms === true);
  check("phone normalized to 09 form", row?.phone === PHONE, row?.phone);

  // Cleanup so repeated runs stay deterministic.
  await db.delete(users).where(eq(users.phone, PHONE));
  await db.delete(otpChallenges).where(eq(otpChallenges.phone, PHONE));

  console.log(`\n📊 نتایج: ${passed} موفق، ${failed} ناموفق از ${passed + failed} تست`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
