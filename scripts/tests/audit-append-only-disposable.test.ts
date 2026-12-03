import assert from "node:assert/strict";
import { realpathSync, statSync } from "node:fs";
import { test } from "node:test";
import { Client } from "pg";

// Intentionally separate from npm test. No supplied DB URL is accepted. The
// disposable cluster must use a private Unix socket and the dedicated DB/role.
// This suite proves migration 0101_audit_activity_runtime_append_only on a
// real PostgreSQL: the web runtime role stays append+read on the audit trail
// and activity logs, cannot rewrite or erase evidence (UPDATE/DELETE/TRUNCATE
// fail closed at the database boundary), and the owner-side retention lane
// still works.
const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;

const EVIDENCE_TABLES = [
  "public.audit_logs",
  "public.admin_activity_logs",
  "public.user_activity_logs",
] as const;

const FIXTURE_INSERTS: Record<(typeof EVIDENCE_TABLES)[number], string> = {
  "public.audit_logs":
    `INSERT INTO public.audit_logs (action, entity_type) VALUES ('fixture:append-only-boundary', 'fixture') RETURNING id::text`,
  "public.admin_activity_logs":
    `INSERT INTO public.admin_activity_logs (user_name, role_name, action, module) VALUES ('fixture', 'fixture', 'fixture:append-only-boundary', 'fixture') RETURNING id::text`,
  "public.user_activity_logs":
    `INSERT INTO public.user_activity_logs (user_id, action, entity_type) VALUES ('fixture-audit-append-only', 'fixture:append-only-boundary', 'fixture') RETURNING id::text`,
};

test("append-only audit and activity logs are enforced at the runtime boundary on a disposable PostgreSQL", { skip: !socket }, async () => {
  assert.ok(socket && /^\/tmp\/karixo-pg\.[A-Za-z0-9]+\/sock$/.test(socket));
  assert.equal(realpathSync(socket), socket);
  assert.equal(statSync(socket).uid, process.getuid?.());
  assert.equal(statSync(socket).mode & 0o077, 0);
  assert.ok(statSync(`${socket}/.s.PGSQL.5432`).isSocket());
  assert.equal(process.env.DATABASE_URL, undefined, "Do not inherit any DATABASE_URL");

  const owner = new Client({ host: socket, user: "karixo_test", database: "karixo_audit_append_only_suite", ssl: false });
  await owner.connect();
  const runtime = new Client({ host: socket, user: "karixo_runtime", database: "karixo_audit_append_only_suite", ssl: false });
  await runtime.connect();
  const inserted = new Map<string, string>();
  try {
    // The fixture database must have applied the full journal, including 0101.
    const { rows: [ledger] } = await owner.query(
      `SELECT count(*)::int AS applied FROM public._karixo_migrations WHERE tag='0101_audit_activity_runtime_append_only'`);
    assert.equal(ledger.applied, 1, "migration 0101 must be applied in the disposable fixture");

    // user_activity_logs.user_id references users; a dedicated fixture user
    // keeps the foreign key honest without touching shared suite databases.
    await owner.query(
      `INSERT INTO public.users (id, phone, role) VALUES ('fixture-audit-append-only', '09120000001', 'client')
       ON CONFLICT (id) DO NOTHING`);

    for (const table of EVIDENCE_TABLES) {
      // Privilege matrix as seen by the owner: the runtime keeps read+append
      // and loses every mutation path, including TRUNCATE.
      const { rows: [privileges] } = await owner.query(
        `SELECT has_table_privilege('karixo_runtime', $1, 'SELECT')   AS can_read,
                has_table_privilege('karixo_runtime', $1, 'INSERT')   AS can_append,
                has_table_privilege('karixo_runtime', $1, 'UPDATE')   AS can_update,
                has_table_privilege('karixo_runtime', $1, 'DELETE')   AS can_delete,
                has_table_privilege('karixo_runtime', $1, 'TRUNCATE') AS can_truncate`,
        [table]);
      assert.deepEqual(privileges, {
        can_read: true, can_append: true,
        can_update: false, can_delete: false, can_truncate: false,
      }, `${table} runtime privilege matrix`);

      // The append+read lane really works end to end for the runtime role.
      const { rows: [appended] } = await runtime.query(FIXTURE_INSERTS[table]);
      assert.ok(appended.id, `${table} runtime insert returns an id`);
      inserted.set(table, appended.id);
      const { rows: [readBack] } = await runtime.query(
        `SELECT count(*)::int AS seen FROM ${table} WHERE id = $1::uuid`, [appended.id]);
      assert.equal(readBack.seen, 1, `${table} runtime read-back`);

      // Every mutation path fails closed at the database boundary (42501),
      // not merely by application convention.
      await assert.rejects(
        runtime.query(`UPDATE ${table} SET action = 'tampered' WHERE id = $1::uuid`, [appended.id]),
        (error: unknown) => (error as { code?: string }).code === "42501",
        `${table} runtime UPDATE must be denied`);
      await assert.rejects(
        runtime.query(`DELETE FROM ${table} WHERE id = $1::uuid`, [appended.id]),
        (error: unknown) => (error as { code?: string }).code === "42501",
        `${table} runtime DELETE must be denied`);
      await assert.rejects(
        runtime.query(`TRUNCATE ${table}`),
        (error: unknown) => (error as { code?: string }).code === "42501",
        `${table} runtime TRUNCATE must be denied`);

      // The evidence row is untouched after the denied mutations.
      const { rows: [untouched] } = await owner.query(
        `SELECT action FROM ${table} WHERE id = $1::uuid`, [appended.id]);
      assert.match(untouched.action, /fixture:append-only-boundary/);
    }

    // The retention lane (owner/worker side) still deletes expired rows —
    // 0101 narrows only the web runtime role.
    for (const table of EVIDENCE_TABLES) {
      const id = inserted.get(table)!;
      const { rowCount } = await owner.query(`DELETE FROM ${table} WHERE id = $1::uuid`, [id]);
      assert.equal(rowCount, 1, `${table} owner retention delete`);
    }
  } finally {
    await owner.end();
    await runtime.end();
  }
});
