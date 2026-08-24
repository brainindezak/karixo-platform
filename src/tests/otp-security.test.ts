// ─── KARIXO OTP SECURITY SUITE ─────────────────────────────────────────────
// Regression tests for the hardened OTP challenge service:
//   - the code is stored ONLY as an HMAC digest (never plaintext)
//   - a consumed challenge can never be replayed
//   - two CONCURRENT verifications of the same code cannot both succeed
//   - expiration is enforced
//   - the attempt budget holds even under concurrent wrong guesses
//   - a phone/purpose mismatch never validates
//
// Requires DATABASE_URL (real Postgres — concurrency semantics are the point).

import { db } from "@/db";
import { otpChallenges } from "@/db/otp-schema";
import {
  createOtpChallenge,
  verifyOtpChallenge,
  invalidateOtpChallenges,
  hashOtpCode,
} from "@/services/otp/otp-challenge-service";
import { and, eq } from "drizzle-orm";

const PHONE = "09129998877";
const PHONE_B = "09129998878";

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

async function cleanup() {
  await db.delete(otpChallenges).where(eq(otpChallenges.phone, PHONE));
  await db.delete(otpChallenges).where(eq(otpChallenges.phone, PHONE_B));
}

async function main() {
  console.log("\n🔐 Karixo OTP Security Tests");
  console.log("==================================================");

  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL is not set — this suite requires a real database.");
    process.exit(1);
  }

  await cleanup();

  // ── 1. Hashed at rest ─────────────────────────────────────────────────
  await createOtpChallenge({ phone: PHONE, code: "123456", purpose: "login" });
  const [stored] = await db
    .select()
    .from(otpChallenges)
    .where(and(eq(otpChallenges.phone, PHONE), eq(otpChallenges.purpose, "login")));
  check("code column never contains the plaintext OTP", stored.code !== "123456");
  check(
    "code column contains the HMAC digest",
    stored.code === hashOtpCode(PHONE, "login", "123456")
  );

  // ── 2. Correct code verifies exactly once (replay) ───────────────────
  const first = await verifyOtpChallenge({ phone: PHONE, code: "123456", purpose: "login" });
  check("correct code verifies", first.valid === true);
  const replay = await verifyOtpChallenge({ phone: PHONE, code: "123456", purpose: "login" });
  check("replaying a consumed code fails", replay.valid === false);

  // ── 3. Concurrent verification: only ONE wins ────────────────────────
  await cleanup();
  await createOtpChallenge({ phone: PHONE, code: "654321", purpose: "login" });
  const racers = await Promise.all(
    Array.from({ length: 8 }, () =>
      verifyOtpChallenge({ phone: PHONE, code: "654321", purpose: "login" })
    )
  );
  const wins = racers.filter((r) => r.valid).length;
  check("exactly one concurrent verification succeeds", wins === 1, { wins });

  // ── 4. Wrong purpose / wrong phone never validate ─────────────────────
  await cleanup();
  await createOtpChallenge({ phone: PHONE, code: "111222", purpose: "register" });
  const wrongPurpose = await verifyOtpChallenge({ phone: PHONE, code: "111222", purpose: "login" });
  check("code issued for register does not validate for login", wrongPurpose.valid === false);
  const wrongPhone = await verifyOtpChallenge({ phone: PHONE_B, code: "111222", purpose: "register" });
  check("code issued for one phone does not validate for another", wrongPhone.valid === false);

  // ── 5. Attempt budget holds under concurrent wrong guesses ───────────
  await cleanup();
  await createOtpChallenge({ phone: PHONE, code: "999999", purpose: "login" });
  await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      verifyOtpChallenge({ phone: PHONE, code: String(100000 + i), purpose: "login" })
    )
  );
  const [afterStorm] = await db
    .select()
    .from(otpChallenges)
    .where(and(eq(otpChallenges.phone, PHONE), eq(otpChallenges.purpose, "login")));
  check(
    "attempts never exceed max_attempts under concurrency",
    afterStorm.attempts <= afterStorm.maxAttempts,
    { attempts: afterStorm.attempts, max: afterStorm.maxAttempts }
  );
  const exhausted = await verifyOtpChallenge({ phone: PHONE, code: "999999", purpose: "login" });
  check(
    "correct code is rejected after the attempt budget is exhausted",
    exhausted.valid === false
  );

  // ── 6. Invalidation kills an active challenge ─────────────────────────
  await cleanup();
  await createOtpChallenge({ phone: PHONE, code: "424242", purpose: "login" });
  await invalidateOtpChallenges(PHONE, "login");
  const afterInvalidate = await verifyOtpChallenge({ phone: PHONE, code: "424242", purpose: "login" });
  check("invalidated challenge does not verify", afterInvalidate.valid === false);

  // ── 7. Expiration is enforced ─────────────────────────────────────────
  await cleanup();
  await createOtpChallenge({ phone: PHONE, code: "313131", purpose: "login" });
  await db
    .update(otpChallenges)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(otpChallenges.phone, PHONE));
  const expired = await verifyOtpChallenge({ phone: PHONE, code: "313131", purpose: "login" });
  check("expired challenge does not verify", expired.valid === false && expired.reason === "expired");

  // ── 8. A fresh challenge invalidates the previous one ────────────────
  await cleanup();
  await createOtpChallenge({ phone: PHONE, code: "555111", purpose: "login" });
  await createOtpChallenge({ phone: PHONE, code: "555222", purpose: "login" });
  const oldOne = await verifyOtpChallenge({ phone: PHONE, code: "555111", purpose: "login" });
  check("issuing a new code invalidates the previous one", oldOne.valid === false);
  const newOne = await verifyOtpChallenge({ phone: PHONE, code: "555222", purpose: "login" });
  check("the newest code still verifies", newOne.valid === true);

  await cleanup();

  console.log("==================================================");
  console.log(`📊 نتایج: ${passed} موفق، ${failed} ناموفق از ${passed + failed} تست`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("❌ suite crashed:", err);
  process.exit(1);
});
