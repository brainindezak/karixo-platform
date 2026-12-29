import { activeMigrationCount } from "./active-migration-count.mjs";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import { seedCompletedSpecialistOnboardingFixture } from "./specialist-onboarding-fixture";

const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;
const database = "karixo_avatar_suite";

// Regression for the live profile-photo upload failure: the whole staging
// chain (folder=avatar private upload -> personnel-photo profile bind)
// must succeed for a completed specialist, every refusal must carry a
// Persian user-facing message, and a forged browser origin must be refused
// WITH a message (never a messageless response clients render as a
// generic "server unavailable" toast).
test("specialist avatar staging upload chain and refusal messages", { skip: !socket, timeout: 30_000 }, async (t) => {
  assert.ok(socket && /^\/tmp\/karixo-pg\.[A-Za-z0-9]+\/sock$/.test(socket));
  assert.equal(realpathSync(socket), socket);
  assert.equal(statSync(socket).uid, process.getuid?.());
  assert.equal(statSync(socket).mode & 0o077, 0);
  assert.ok(statSync(`${socket}/.s.PGSQL.5432`).isSocket());
  assert.equal(process.env.DATABASE_URL, undefined);
  process.env.DATABASE_URL = `postgresql://karixo_test@localhost/${database}?host=${encodeURIComponent(socket)}`;
  process.env.DATABASE_SSL = "false";
  process.env.STORAGE_PROVIDER = "disk";
  process.env.KARIXO_STORAGE_ROOT = mkdtempSync(join(tmpdir(), "karixo-avatar-upload-"));
  process.env.KARIXO_UPLOAD_SCAN_POLICY = "allow-unscanned";
  // Disk signed URLs are HMAC'd with this secret (production falls back to
  // AUTH_PASSWORD_PEPPER); without it getSignedUrl returns null and the
  // file endpoint answers 503 even for an authorized owner.
  process.env.KARIXO_STORAGE_URL_SECRET = "avatar-suite-disk-url-secret";

  const { db, pool } = await import("../../src/db");
  const schema = await import("../../src/db/schema");
  const { createSession } = await import("../../src/app/api/_lib/session-manager");
  const { POST: uploadPOST } = await import("../../src/app/api/files/upload/route");
  const { GET: personnelPhotoGET, POST: personnelPhotoPOST } = await import("../../src/app/api/specialists/me/personnel-photo/route");
  const { default: sharp } = await import("sharp");
  const jpeg = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#888888" } }).jpeg().toBuffer();

  try {
    const { rows: [identity] } = await pool.query(`SELECT current_database() AS db, current_user AS role,
      inet_server_addr() IS NULL AS unix, (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM public._karixo_migrations) AS tags`);
    assert.deepEqual(identity, { db: database, role: "karixo_test", unix: true, users: 0, tags: activeMigrationCount });

    await db.insert(schema.users).values([
      { id: "c", phone: "00000000011", role: "client" },
      { id: "s", phone: "00000000012", role: "specialist" },
      { id: "inc", phone: "00000000013", role: "specialist" },
      { id: "admin", phone: "00000000014", role: "admin" },
    ]);
    await db.insert(schema.clientProfiles).values({ id: "cp", userId: "c" });
    await db.insert(schema.specialistProfiles).values([
      { id: "sp", userId: "s" },
      { id: "sp-inc", userId: "inc" },
    ]);
    await seedCompletedSpecialistOnboardingFixture(db, { specialistId: "sp", userId: "s", reviewerId: "admin" });

    const cookies = new Map<string, string>();
    for (const user of ["c", "s", "inc"]) cookies.set(user, `karixo_session=${(await createSession({ userId: user })).token}`);

    function uploadRequest(user: string, folder: string, origin = "https://fixture.invalid") {
      const form = new FormData();
      form.append("folder", folder);
      form.append("file", new Blob([jpeg], { type: "image/jpeg" }), "photo.jpg");
      return new NextRequest("https://fixture.invalid/api/files/upload", {
        method: "POST",
        headers: { cookie: cookies.get(user)!, origin },
        body: form,
      });
    }
    const personnelRequest = (user: string, body?: object) =>
      new NextRequest("https://fixture.invalid/api/specialists/me/personnel-photo", {
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
        headers: { cookie: cookies.get(user)!, "content-type": "application/json", origin: "https://fixture.invalid" },
      });

    // Forged cross-site origin: refused WITH a Persian message.
    const forged = await uploadPOST(uploadRequest("s", "avatar", "https://evil.example"));
    const forgedBody = await forged.json();
    assert.equal(forged.status, 403);
    assert.equal(forgedBody.error, "ORIGIN_FORBIDDEN");
    assert.equal(forgedBody.message, "origin درخواست مجاز نیست");

    // Clients use the avatars bucket for their instant public profile photo.
    const clientAttempt = await uploadPOST(uploadRequest("c", "avatar"));
    const clientBody = await clientAttempt.json();
    assert.equal(clientAttempt.status, 200, JSON.stringify(clientBody));
    assert.equal(clientBody.data.bucket, "avatars");

    // A specialist without a configured service cannot stage avatars yet.
    const incompleteAttempt = await uploadPOST(uploadRequest("inc", "avatar"));
    const incompleteBody = await incompleteAttempt.json();
    assert.equal(incompleteAttempt.status, 403);
    assert.equal(incompleteBody.error, "ONBOARDING_REQUIRED");
    assert.ok(typeof incompleteBody.message === "string" && incompleteBody.message.length > 0);

    // The completed specialist staging chain used by the profile page.
    const staged = await uploadPOST(uploadRequest("s", "avatar"));
    const stagedBody = await staged.json();
    assert.equal(staged.status, 200, JSON.stringify(stagedBody));
    assert.equal(stagedBody.data.private, true);
    assert.equal(stagedBody.data.bucket, "avatars");
    assert.match(stagedBody.data.url, /^\/api\/files\/[0-9a-f-]{36}$/i);

    const bound = await personnelPhotoPOST(personnelRequest("s", { fileUrl: stagedBody.data.url, photoKind: "profile" }));
    const boundBody = await bound.json();
    assert.equal(bound.status, 201, JSON.stringify(boundBody));
    assert.equal(boundBody.data.status, "pending");
    assert.equal(boundBody.data.fileUrl, stagedBody.data.url);

    const current = await personnelPhotoGET(personnelRequest("s"));
    const currentBody = await current.json();
    assert.equal(current.status, 200);
    assert.equal(currentBody.data.profile?.status, "pending");

    // The pending profile photo must be previewable by its owner at the
    // returned fileUrl (private avatars staging), while another account is
    // refused. Before the authorizeStoredFile avatars branch, the owner
    // got 403 on their own just-uploaded photo and reviewers saw a broken
    // image — the upload looked lost on both sides.
    const { GET: fileGET } = await import("../../src/app/api/files/[id]/route");
    const fileRequest = (user: string) => new NextRequest(`https://fixture.invalid${stagedBody.data.url}?format=json`, {
      headers: { cookie: cookies.get(user)!, origin: "https://fixture.invalid" },
    });
    const ownPreview = await fileGET(fileRequest("s"), { params: Promise.resolve({ id: stagedBody.data.id }) });
    const ownPreviewBody = await ownPreview.json().catch(() => null);
    assert.equal(ownPreview.status, 200, `owner must preview the pending profile photo (${JSON.stringify(ownPreviewBody)})`);
    assert.equal(ownPreviewBody?.success, true);
    assert.ok(typeof ownPreviewBody?.data?.url === "string" && ownPreviewBody.data.url.length > 0, "owner preview must resolve to a signed URL");
    const strangerPreview = await fileGET(fileRequest("inc"), { params: Promise.resolve({ id: stagedBody.data.id }) });
    assert.equal(strangerPreview.status, 403, `another account must not read the private pending photo (status ${strangerPreview.status})`);
  } finally {
    await pool.end();
  }
});
