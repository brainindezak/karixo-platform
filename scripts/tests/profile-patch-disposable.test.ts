import { activeMigrationCount } from "./active-migration-count.mjs";
import assert from "node:assert/strict";
import { realpathSync, statSync } from "node:fs";
import test from "node:test";
import { NextRequest } from "next/server";
import { seedCompletedSpecialistOnboardingFixture } from "./specialist-onboarding-fixture";

const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;
const database = "karixo_profile_patch_suite";

// Live defect: saving the specialist profile (bio section) fails with the
// generic VALIDATION_ERROR «اطلاعات پروفایل معتبر نیست». The PATCH handler's
// catch-all maps EVERY exception — including post-commit derived-score
// refresh and the in-transaction qualification outbox enqueue — to that
// validation message. This suite drives the real handler under the RLS
// runtime identity with the exact client payload, and probes each
// post-validation step separately so the throwing step (if any) is named
// with its PostgreSQL error code instead of being masked.
test("specialist profile PATCH (bio save) succeeds under RLS identity", { skip: !socket, timeout: 60_000 }, async (t) => {
  assert.ok(socket && /^\/tmp\/karixo-pg\.[A-Za-z0-9]+\/sock$/.test(socket));
  assert.equal(realpathSync(socket), socket);
  assert.equal(statSync(socket).uid, process.getuid?.());
  assert.equal(statSync(socket).mode & 0o077, 0);
  assert.ok(statSync(`${socket}/.s.PGSQL.5432`).isSocket());
  assert.equal(process.env.DATABASE_URL, undefined);
  process.env.DATABASE_URL = `postgresql://karixo_test@localhost/${database}?host=${encodeURIComponent(socket)}`;
  process.env.DATABASE_SSL = "false";

  const { db, pool } = await import("../../src/db");
  const schema = await import("../../src/db/schema");
  const { createSession } = await import("../../src/app/api/_lib/session-manager");
  const { PATCH } = await import("../../src/app/api/specialists/me/route");
  const { requireCallerUser } = await import("../../src/app/api/_lib/slice");
  const { getSpecialistContext, fetchSpecialistProfile } = await import("../../src/app/api/_lib/specialist");
  const { withRlsUserTransaction } = await import("../../src/db/rls-identity");
  const { enqueueQualificationReEvaluation } = await import("../../src/core/trust/qualification-db");
  const { refreshProfileCompletionScore } = await import("../../src/core/specialist/profileCompletion-db");
  const { eq } = await import("drizzle-orm");

  const diag = (label: string, err: unknown) => {
    const e = err as { code?: string; message?: string; cause?: { code?: string; message?: string } };
    console.log(`PROBE ${label} FAILED code=${e?.code ?? e?.cause?.code ?? "-"} message=${String(e?.cause?.message ?? e?.message ?? err).slice(0, 300)}`);
  };

  try {
    const { rows: [identity] } = await pool.query(`SELECT current_database() AS db, current_user AS role,
      inet_server_addr() IS NULL AS unix, (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM public._karixo_migrations) AS tags`);
    assert.deepEqual(identity, { db: database, role: "karixo_test", unix: true, users: 0, tags: activeMigrationCount });

    await db.insert(schema.users).values([
      { id: "s", phone: "00000000021", role: "specialist" },
      { id: "s2", phone: "00000000023", role: "specialist" },
      { id: "admin", phone: "00000000022", role: "admin" },
    ]);
    await db.insert(schema.provinces).values([
      { id: "prov-tehran", name: "تهران", slug: "tehran" },
      { id: "prov-isfahan", name: "اصفهان", slug: "isfahan" },
    ]);
    await db.insert(schema.cities).values([
      { id: "city-tehran", provinceId: "prov-tehran", name: "تهران", slug: "tehran" },
      { id: "city-isfahan", provinceId: "prov-isfahan", name: "اصفهان", slug: "isfahan" },
    ]);
    await db.insert(schema.specialistProfiles).values({ id: "sp", userId: "s", provinceId: "prov-tehran", cityId: "city-tehran" });
    await seedCompletedSpecialistOnboardingFixture(db, { specialistId: "sp", userId: "s", reviewerId: "admin" });
    // A self-registered specialist: profile exists but geo was never picked
    // (NULL province/city) — the state every real account starts in.
    await db.insert(schema.specialistProfiles).values({ id: "sp2", userId: "s2" });
    await seedCompletedSpecialistOnboardingFixture(db, { specialistId: "sp2", userId: "s2", reviewerId: "admin" });

    const cookie = `karixo_session=${(await createSession({ userId: "s" })).token}`;
    const [profileRow] = await db.select().from(schema.specialistProfiles).where(eq(schema.specialistProfiles.id, "sp"));
    const { rows: cityRows } = await pool.query(`SELECT id, slug FROM public.cities LIMIT 3`);
    console.log(`PROBE geography cities=${JSON.stringify(cityRows)} profileProvince=${profileRow?.provinceId ?? "-"} profileCity=${profileRow?.cityId ?? "-"} experienceYears=${profileRow?.experienceYears ?? "-"}`);

    const patchRequest = (body: unknown, sessionCookie: string = cookie) => new NextRequest("https://fixture.invalid/api/specialists/me", {
      method: "PATCH",
      headers: { cookie: sessionCookie, origin: "https://fixture.invalid", "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    // Exact client payload shape from specialist/profile handleSave.
    const clientPayload = {
      bio: "متخصص تعمیرات با بیش از پنج سال تجربه در تعمیر کولر گازی و پکیج.",
      experienceYears: 5,
      minProjectPrice: 500000,
      hourlyRate: 150000,
      isAvailable: true,
      workHours: { days: ["شنبه", "یکشنبه"], start: "09:00", end: "17:00" },
      workHistory: [{ title: "تعمیرکار کولر گازی", period: "۱۴۰۰ تا ۱۴۰۲", description: "تعمیرات تخصصی" }],
      provinceId: "prov-tehran",
      cityId: "city-tehran",
      maxTravelDistance: 25,
      address: "تهران، خیابان مثال، پلاک ۱",
    };

    // PATCH FIRST (no preceding probes contaminating pooled-connection state).
    const res = await PATCH(patchRequest(clientPayload));
    const body = await res.json().catch(() => null);
    console.log(`PROBE PATCH status=${res.status} body=${JSON.stringify(body).slice(0, 400)}`);
    assert.equal(res.status, 200, `profile PATCH failed: ${JSON.stringify(body)}`);
    assert.equal(body?.success, true);
    const [afterPatch] = await db.select().from(schema.specialistProfiles).where(eq(schema.specialistProfiles.id, "sp"));
    assert.equal(afterPatch?.bio, clientPayload.bio, "bio must persist after PATCH");
    assert.equal(afterPatch?.experienceYears, 5, "declared experience years must persist");
    assert.equal(Array.isArray(afterPatch?.workHistory) && afterPatch.workHistory.length, 1, "work history entry must persist");
    assert.equal((afterPatch?.workHistory as Array<{ title?: string }>)[0]?.title, "تعمیرکار کولر گازی");
    const [privateRow] = await db.select().from(schema.specialistPrivateProfiles)
      .where(eq(schema.specialistPrivateProfiles.specialistId, "sp"));
    assert.equal(privateRow?.address, clientPayload.address, "private address upsert must persist");

    // Regression: the no-location specialist saving a bio. The form's empty
    // geo state used to reach the FK columns as "" and roll back the whole
    // save. The current client sends explicit nulls; a legacy client may
    // still send "" — both must persist the bio and keep geo NULL.
    const cookie2 = `karixo_session=${(await createSession({ userId: "s2" })).token}`;
    const noGeoPayload = (bioText: string, provinceId: unknown, cityId: unknown) => ({
      bio: bioText,
      experienceYears: 2,
      isAvailable: true,
      workHours: { days: ["saturday"], start: "09:00", end: "17:00" },
      workHistory: [],
      provinceId,
      cityId,
      maxTravelDistance: 0,
      address: "",
    });
    const noGeoRes = await PATCH(patchRequest(noGeoPayload("بیوگرافی متخصص بدون موقعیت.", null, null), cookie2));
    const noGeoBody = await noGeoRes.json().catch(() => null);
    assert.equal(noGeoRes.status, 200, `no-geo bio save (null shape) failed: ${JSON.stringify(noGeoBody)}`);
    const [sp2AfterNull] = await db.select().from(schema.specialistProfiles).where(eq(schema.specialistProfiles.id, "sp2"));
    assert.equal(sp2AfterNull?.bio, "بیوگرافی متخصص بدون موقعیت.", "bio must persist for a specialist without geo");
    assert.equal(sp2AfterNull?.provinceId ?? null, null, "empty province must normalize to NULL, not \"\"");
    assert.equal(sp2AfterNull?.cityId ?? null, null, "empty city must normalize to NULL, not \"\"");

    const legacyEmptyRes = await PATCH(patchRequest(noGeoPayload("بیوگرافی دوم با مقدار خالی قدیمی.", "", ""), cookie2));
    const legacyEmptyBody = await legacyEmptyRes.json().catch(() => null);
    assert.equal(legacyEmptyRes.status, 200, `no-geo bio save (legacy \"\" shape) failed: ${JSON.stringify(legacyEmptyBody)}`);
    const [sp2AfterLegacy] = await db.select().from(schema.specialistProfiles).where(eq(schema.specialistProfiles.id, "sp2"));
    assert.equal(sp2AfterLegacy?.bio, "بیوگرافی دوم با مقدار خالی قدیمی.", "bio must persist for the legacy empty-string shape too");

    // A mismatched province/city pair is a clean 400 (never a 500/FK) and
    // must not partially persist the bio from the same payload.
    const mismatchRes = await PATCH(patchRequest({ ...noGeoPayload("این بیو نباید ذخیره شود.", "prov-isfahan", "city-tehran") }));
    const mismatchBody = await mismatchRes.json().catch(() => null);
    assert.equal(mismatchRes.status, 400, `mismatched geo pair must be rejected: ${JSON.stringify(mismatchBody)}`);
    assert.equal(mismatchBody?.error, "VALIDATION_ERROR");
    const [spAfterMismatch] = await db.select().from(schema.specialistProfiles).where(eq(schema.specialistProfiles.id, "sp"));
    assert.equal(spAfterMismatch?.bio, clientPayload.bio, "rejected geo pair must roll back the whole patch");

    // Probe E: in-transaction qualification outbox enqueue (runs whenever
    // experienceYears is present in the patch — i.e. on every UI save).
    try {
      await withRlsUserTransaction(db, { kind: "user", subject: "s" }, async (tx) => {
        await enqueueQualificationReEvaluation(
          tx as unknown as Parameters<typeof enqueueQualificationReEvaluation>[0],
          { specialistId: "sp", reason: "profile_evidence_changed" },
        );
      });
      console.log("PROBE enqueue OK");
    } catch (err) { diag("enqueue", err); }

    // Probe R: post-commit completion-score refresh (own transaction).
    try {
      const score = await refreshProfileCompletionScore(db, "sp", { kind: "user", subject: "s" });
      console.log(`PROBE refreshCompletion OK score=${score}`);
    } catch (err) { diag("refreshCompletion", err); }

    // Probe F: fresh-context profile fetch used for the response body.
    try {
      const auth = await requireCallerUser(patchRequest({}));
      assert.ok(auth.ok, "probe auth");
      const ctx = await getSpecialistContext(auth.callerUser);
      assert.ok(ctx, "probe ctx");
      const data = await fetchSpecialistProfile(ctx);
      console.log(`PROBE fetchProfile OK bio=${JSON.stringify(data?.bio ?? null)}`);
    } catch (err) { diag("fetchProfile", err); }

  } finally {
    await pool.end();
  }
  void t;
});
