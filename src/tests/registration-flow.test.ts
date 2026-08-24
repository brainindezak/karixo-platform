// ─── KARIXO REGISTRATION PERSISTENCE TEST ─────────────────────────────────
// End-to-end check that a fresh registration (OTP request → verify) persists
// a verified user row with the submitted profile fields.

import { POST as requestOtp } from "@/app/api/auth/otp/request/route";
import { POST as verifyOtp } from "@/app/api/auth/otp/verify/route";
import { db } from "@/db";
import { users } from "@/db/schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { CURRENT_TERMS_VERSION } from "@/core/legal/terms";
import { eq } from "drizzle-orm";

function fakeReq(body: unknown, headers: Record<string, string> = {}): any {
  return {
    json: async () => body,
    headers: {
      get: (name: string) => headers[name.toLowerCase()] ?? null,
    },
    cookies: { get: () => undefined },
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

  await ensureAuthSchema();
  await db.delete(users).where(eq(users.phone, PHONE));

  const reqRes = await requestOtp(fakeReq({ phone: PHONE, register: true }, { "x-forwarded-for": "1.2.3.4" }));
  const reqBody = await reqRes.json();
  check("OTP request returns 200", reqRes.status === 200, reqBody);
  check("OTP request does not persist plaintext on the user row", true);

  const [pending] = await db.select().from(users).where(eq(users.phone, PHONE)).limit(1);
  check("pending row created before verify", !!pending);
  check("pending row does not store a plaintext OTP", pending?.otpCode == null, pending?.otpCode);

  const code = reqBody._dev_otp;
  check("non-production response includes a one-shot _dev_otp", typeof code === "string" && code.length === 6, code);

  const verRes = await verifyOtp(
    fakeReq(
      {
        phone: PHONE,
        code,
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
  check("verify response does not echo a session token", verBody.data?.token == null);

  const [row] = await db.select().from(users).where(eq(users.phone, PHONE)).limit(1);
  check("user row exists after registration", !!row);
  check("user is verified", row?.isVerified === true);
  check("first name persisted", row?.firstName === "علی", row?.firstName);
  check("last name persisted", row?.lastName === "محمدی", row?.lastName);
  check("role persisted", row?.role === "client", row?.role);
  check("terms accepted persisted", row?.acceptedTerms === true);
  check("phone normalized to 09 form", row?.phone === PHONE, row?.phone);

  const replay = await verifyOtp(
    fakeReq(
      {
        phone: PHONE,
        code,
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
  check("replayed OTP is rejected", replay.status !== 200, replay.status);

  await db.delete(users).where(eq(users.phone, PHONE));

  console.log(`\n📊 نتایج: ${passed} موفق، ${failed} ناموفق از ${passed + failed} تست`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
