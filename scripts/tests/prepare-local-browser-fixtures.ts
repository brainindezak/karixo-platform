// Strictly local fixture preparation. The app never imports this module.
import assert from "node:assert/strict";
import { lstat, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { generate } from "otplib";

async function main() {
  const [socket, secretPath] = process.argv.slice(2);
  assert.match(socket ?? "", /^\/tmp\/karixo-qa\.[A-Za-z0-9]{8}\/sock$/);
  const root = join(socket, "..");
  assert.equal(secretPath, join(root, "staff-totp"));
  assert.equal(process.env.DATABASE_URL, `postgresql://karixo_qa@localhost/postgres?host=${socket}`);
  for (const dir of [root, socket]) {
    const stat = await lstat(dir);
    assert.ok(stat.isDirectory() && stat.uid === process.getuid?.() && (stat.mode & 0o077) === 0);
    assert.equal(await realpath(dir), dir);
  }
  assert.ok((await lstat(join(socket, ".s.PGSQL.5432"))).isSocket());
  const { pool } = await import("../../src/db/index");
  try {
    const { rows: [target] } = await pool.query(`SELECT current_user AS role, inet_server_addr() IS NULL AS unix,
      current_setting('listen_addresses') AS listen, current_setting('unix_socket_directories') AS socket,
      (SELECT count(*)::int FROM payments) AS payments`);
    assert.deepEqual(target, { role: "karixo_qa", unix: true, listen: "", socket, payments: 0 });
    // Model a reviewed fixture for this service without changing risk policy,
    // real data, or the unqualified neighboring services.
    const result = await pool.query(`UPDATE specialist_service_qualifications SET status = 'approved',
      reviewed_at = now(), review_note = 'synthetic browser fixture'
      WHERE specialist_id = 'spc_verified_dev' AND service_id = 'svc_ac_repair'
      AND EXISTS (SELECT 1 FROM specialist_profiles p JOIN users u ON u.id = p.user_id
        WHERE p.id = 'spc_verified_dev' AND u.id = 'usr_verified_specialist_dev' AND u.role = 'specialist')`);
    assert.equal(result.rowCount, 1);
    const { enrollTotp, isTotpEnrolled, verifyTotpCode } = await import("../../src/services/otp/totp");
    assert.equal(await isTotpEnrolled("usr_superadmin_dev"), false);
    const { secret } = await enrollTotp("usr_superadmin_dev", "isolated browser fixture");
    assert.equal(await verifyTotpCode("usr_superadmin_dev", await generate({ secret })), true);
    await writeFile(secretPath, secret, { mode: 0o600, flag: "wx" });
  } finally { await pool.end(); }
}

main().catch((error) => { console.error("Could not prepare isolated browser fixtures", error?.code ?? error?.name); process.exitCode = 1; });
