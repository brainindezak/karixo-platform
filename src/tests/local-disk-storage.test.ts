import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  diskContentType,
  isDiskKey,
  LocalDiskStorageProvider,
  openDiskObject,
  signDiskKey,
  verifyDiskAccess,
} from "@/services/storage/disk";

const SECRET = "test-disk-url-secret-with-enough-entropy";
const ORIGIN = "https://karixo.example";
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

let root = "";

before(async () => {
  root = await mkdtemp(path.join(tmpdir(), "karixo-disk-test-"));
});

after(async () => {
  await rm(root, { recursive: true, force: true });
});

function provider(overrides: Partial<ConstructorParameters<typeof LocalDiskStorageProvider>[0]> = {}) {
  return new LocalDiskStorageProvider({
    root,
    secret: SECRET,
    origin: ORIGIN,
    production: false,
    requireMount: false,
    minFreeBytes: 0,
    ...overrides,
  });
}

function key(folder = "requests", hex = "a".repeat(32), ext = "png") {
  return `${folder}/${hex}.${ext}`;
}

test("disk keys are random flat names inside an allowlisted folder", () => {
  assert.equal(isDiskKey(key()), true);
  assert.equal(isDiskKey(key("avatars", "b".repeat(32), "jpg")), true);
  assert.equal(isDiskKey(key("chat", "c".repeat(32), "pdf")), true);
  assert.equal(isDiskKey(key("personnel-photo", "d".repeat(32), "jpg")), true);
  assert.equal(isDiskKey("requests/../../etc/passwd"), false);
  assert.equal(isDiskKey("requests\\aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png"), false);
  assert.equal(isDiskKey("unknown/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png"), false);
  assert.equal(isDiskKey("requests/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.png"), false);
  assert.equal(isDiskKey("requests/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.exe"), false);
  assert.equal(diskContentType(key()), "image/png");
});

test("a disk-shaped key is not hijacked while another provider is configured", async () => {
  const names = ["STORAGE_PROVIDER", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"] as const;
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  process.env.STORAGE_PROVIDER = "supabase";
  process.env.SUPABASE_URL = "https://storage.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture";
  try {
    const { storageService } = await import("@/services/storage/storage-service");
    const url = storageService.getPublicUrl(key("avatar", "d".repeat(32), "png"), "avatars");
    assert.match(
      url ?? "",
      /^https:\/\/storage\.invalid\/storage\/v1\/object\/public\/avatars\//,
      "legacy flat keys must stay on the configured provider"
    );
  } finally {
    for (const name of names) {
      const value = previous[name];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("upload persists bytes with restrictive mode and never overwrites", async () => {
  const storage = provider();
  const objectKey = key("avatars", "d".repeat(32), "png");
  const first = await storage.upload({ key: objectKey, data: PNG, contentType: "image/png", public: true });
  assert.equal(first.success, true);
  assert.equal(first.errorCode, "none");
  assert.equal(first.publicUrl, undefined);
  assert.equal(storage.getPublicUrl(), null);

  const onDisk = path.join(root, objectKey);
  assert.deepEqual(await readFile(onDisk), PNG);
  if (process.platform !== "win32") {
    assert.equal((await stat(onDisk)).mode & 0o777, 0o600);
    assert.equal((await stat(path.dirname(onDisk))).mode & 0o777, 0o700);
  }

  const second = await storage.upload({ key: objectKey, data: Buffer.from("different bytes"), contentType: "image/png" });
  assert.equal(second.success, false);
  assert.equal(second.errorCode, "invalid_file");
  assert.deepEqual(await readFile(onDisk), PNG);
});

test("delete is always denied and leaves the object in place", async () => {
  const storage = provider();
  const objectKey = key("portfolios", "e".repeat(32), "jpg");
  assert.equal((await storage.upload({ key: objectKey, data: PNG, contentType: "image/jpeg" })).success, true);
  const result = await storage.delete(objectKey);
  assert.equal(result.success, false);
  assert.equal(result.errorCode, "permission_denied");
  assert.deepEqual(await readFile(path.join(root, objectKey)), PNG);
});

test("signed URLs verify, expire, and reject tampering", async () => {
  const storage = provider();
  const objectKey = key("documents", "f".repeat(32), "pdf");
  assert.equal((await storage.upload({ key: objectKey, data: PNG, contentType: "application/pdf" })).success, true);

  const signed = await storage.getSignedUrl(objectKey, 60);
  assert.ok(signed?.startsWith(`${ORIGIN}/api/storage/disk?`));
  const url = new URL(signed!);
  const verified = verifyDiskAccess(
    url.searchParams.get("key"),
    url.searchParams.get("exp"),
    url.searchParams.get("sig"),
    { AUTH_PASSWORD_PEPPER: SECRET }
  );
  assert.equal(verified?.key, objectKey);

  const sig = url.searchParams.get("sig")!;
  const tampered = `${sig.slice(0, -1)}${sig.endsWith("0") ? "1" : "0"}`;
  assert.equal(verifyDiskAccess(objectKey, url.searchParams.get("exp"), tampered, { AUTH_PASSWORD_PEPPER: SECRET }), null);
  assert.equal(verifyDiskAccess(key("documents", "0".repeat(32), "pdf"), url.searchParams.get("exp"), sig, { AUTH_PASSWORD_PEPPER: SECRET }), null);

  const now = Math.floor(Date.now() / 1000);
  assert.equal(verifyDiskAccess(objectKey, String(now - 1), signDiskKey(objectKey, now - 1, SECRET), { AUTH_PASSWORD_PEPPER: SECRET }), null);
  assert.equal(verifyDiskAccess(objectKey, String(now + 301), signDiskKey(objectKey, now + 301, SECRET), { AUTH_PASSWORD_PEPPER: SECRET }), null);
});

test("a missing signing secret or origin fails closed", async () => {
  const objectKey = key("documents", "1".repeat(32), "pdf");
  const noSecret = provider({ secret: "" });
  assert.equal((await noSecret.upload({ key: objectKey, data: PNG, contentType: "application/pdf" })).success, true);
  assert.equal(await noSecret.getSignedUrl(objectKey, 60), null);

  const noOrigin = provider({ origin: "" });
  assert.equal(await noOrigin.getSignedUrl(objectKey, 60), null);
});

test("missing roots and oversized free-space floors refuse writes", async () => {
  const missing = provider({ root: path.join(root, "does-not-exist") });
  const missingResult = await missing.upload({ key: key("avatars", "2".repeat(32), "png"), data: PNG, contentType: "image/png" });
  assert.equal(missingResult.success, false);
  assert.equal(missingResult.errorCode, "provider_unavailable");

  const full = provider({ minFreeBytes: Number.MAX_SAFE_INTEGER });
  const fullResult = await full.upload({ key: key("avatars", "3".repeat(32), "png"), data: PNG, contentType: "image/png" });
  assert.equal(fullResult.success, false);
  assert.equal(fullResult.errorCode, "provider_unavailable");
});

test("production requires a real mount point", { skip: process.platform !== "linux" }, async () => {
  const storage = provider({ production: true, requireMount: true });
  const result = await storage.upload({ key: key("avatars", "4".repeat(32), "png"), data: PNG, contentType: "image/png" });
  assert.equal(result.success, false);
  assert.equal(result.errorCode, "provider_unavailable");
});

test("concurrent writes are unique and a duplicate key has exactly one winner", async () => {
  const storage = provider();
  const keys = Array.from({ length: 6 }, (_, index) => key("requests", String(index).padStart(32, "0"), "png"));
  const results = await Promise.all(keys.map((objectKey) => storage.upload({ key: objectKey, data: PNG, contentType: "image/png" })));
  assert.equal(results.filter((result) => result.success).length, keys.length);

  const duplicateKey = key("requests", "9".repeat(32), "png");
  const duplicates = await Promise.all(
    Array.from({ length: 6 }, () => storage.upload({ key: duplicateKey, data: PNG, contentType: "image/png" }))
  );
  assert.equal(duplicates.filter((result) => result.success).length, 1);
  assert.equal(duplicates.filter((result) => result.errorCode === "invalid_file").length, 5);
  assert.deepEqual(await readFile(path.join(root, duplicateKey)), PNG);
});

test("the read boundary rejects traversal, unknown keys, and symlinks", async () => {
  assert.equal((await openDiskObject("../etc/passwd", { KARIXO_STORAGE_ROOT: root })).ok, false);
  assert.equal((await openDiskObject("requests/../x.png", { KARIXO_STORAGE_ROOT: root })).ok, false);
  assert.equal((await openDiskObject("unknown/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png", { KARIXO_STORAGE_ROOT: root })).ok, false);

  const storage = provider();
  const objectKey = key("documents", "5".repeat(32), "png");
  assert.equal((await storage.upload({ key: objectKey, data: PNG, contentType: "image/png" })).success, true);
  const opened = await openDiskObject(objectKey, { KARIXO_STORAGE_ROOT: root, KARIXO_STORAGE_REQUIRE_MOUNT: "false" });
  assert.equal(opened.ok, true);
  if (opened.ok) {
    assert.equal(opened.size, PNG.length);
    assert.deepEqual(await opened.handle.readFile(), PNG);
    await opened.handle.close();
  }

  if (process.platform !== "win32") {
    const outside = path.join(root, "outside.txt");
    await writeFile(outside, "outside");
    const linkKey = key("documents", "6".repeat(32), "png");
    await symlink(outside, path.join(root, linkKey));
    const linked = await openDiskObject(linkKey, { KARIXO_STORAGE_ROOT: root, KARIXO_STORAGE_REQUIRE_MOUNT: "false" });
    assert.equal(linked.ok, false);
    const folderLink = path.join(root, "profile");
    await symlink(root, folderLink);
    const folderLinked = await openDiskObject(key("profile", "7".repeat(32), "png"), { KARIXO_STORAGE_ROOT: root, KARIXO_STORAGE_REQUIRE_MOUNT: "false" });
    assert.equal(folderLinked.ok, false);
  }
});
