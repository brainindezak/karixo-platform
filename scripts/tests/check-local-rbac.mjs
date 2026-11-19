// Invoked only from the fixture runner. Proves preservation, idempotence and
// failure semantics against real PostgreSQL, with independent CLI processes.
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { statSync, realpathSync } from "node:fs";
import pg from "pg";

const socket = process.env.KARIXO_RBAC_TEST_SOCKET;
assert.match(socket ?? "", /^\/tmp\/karixo-qa\.[A-Za-z0-9]+\/sock$/);
assert.equal(realpathSync(socket), socket);
assert.equal(statSync(socket).uid, process.getuid?.());
assert.equal(statSync(socket).mode & 0o077, 0);
assert.ok(statSync(`${socket}/.s.PGSQL.5432`).isSocket());
const db = new pg.Client({ host: socket, user: "karixo_qa", database: "postgres", port: 5432, ssl: false });
const run = (mode, status) => {
  const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/sync-rbac.mjs", mode, "--local-test"], { encoding: "utf8", timeout: 30_000 });
  assert.equal(result.status, status, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
};
async function snapshot() {
  const { rows: [row] } = await db.query(`SELECT
    ARRAY(SELECT id FROM roles ORDER BY id) AS roles,
    ARRAY(SELECT id FROM permissions ORDER BY id) AS permissions,
    ARRAY(SELECT id FROM role_permissions ORDER BY id) AS links,
    ARRAY(SELECT id FROM user_roles ORDER BY id) AS grants`);
  return row;
}
await db.connect();
try {
  const { rows: [identity] } = await db.query("SELECT current_user AS role, inet_server_addr() IS NULL AS local, current_setting('listen_addresses') AS listen");
  assert.deepEqual(identity, { role: "karixo_qa", local: true, listen: "" });
  const { rows: [fixture] } = await db.query("INSERT INTO roles(key,name) VALUES('fixture_custom','fixture') RETURNING id");
  const first = await snapshot();
  assert.ok(first.links.length, "include seeded legacy route permissions in the preservation check");
  assert.equal(run("--check", 3).status, "drift");
  assert.deepEqual(await snapshot(), first, "check never writes");
  const applied = run("--apply", 0);
  assert.ok(applied.linksAdded > 0);
  assert.ok(applied.preservedOtherLinks > 0);
  const after = await snapshot();
  for (const bucket of ["roles", "permissions", "links"]) assert.ok(first[bucket].every((id) => after[bucket].includes(id)));
  assert.deepEqual(after.grants, first.grants);
  assert.equal(run("--check", 0).status, "current");
  assert.equal(run("--apply", 0).linksAdded, 0);
  assert.deepEqual(await snapshot(), after, "replay changes no row IDs or assignments");
  await db.query("UPDATE roles SET is_active=false WHERE key='guest'");
  const blocked = run("--apply", 3);
  assert.deepEqual(blocked.conflicts, ["guest"]);
  assert.equal((await db.query("SELECT is_active FROM roles WHERE key='guest'")).rows[0].is_active, false);
  assert.deepEqual(await snapshot(), after);
  await db.query("UPDATE roles SET is_active=true WHERE key='guest'");
  await db.query("DELETE FROM roles WHERE id=$1", [fixture.id]);
  console.log("RBAC rehearsal: read-only check, insertion-only replay and conflict refusal verified");
} finally { await db.end(); }
