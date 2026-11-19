import { activeMigrationCount } from "./active-migration-count.mjs";
import assert from "node:assert/strict";
import { realpathSync, statSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;
const database = "karixo_payable_writes_suite";

test("payable writers share the account lock and never partially reverse or release a balance", { skip: !socket, timeout: 20_000 }, async () => {
  assert.ok(socket && /^\/tmp\/karixo-pg\.[A-Za-z0-9]+\/sock$/.test(socket));
  assert.equal(realpathSync(socket), socket);
  assert.equal(statSync(socket).uid, process.getuid?.());
  assert.equal(statSync(socket).mode & 0o077, 0);
  assert.ok(statSync(`${socket}/.s.PGSQL.5432`).isSocket());
  assert.equal(process.env.DATABASE_URL, undefined);
  assert.equal(process.env.NODE_ENV, "test");
  process.env.DATABASE_URL = `postgresql://karixo_test@localhost/${database}?host=${encodeURIComponent(socket)}`;
  process.env.DATABASE_SSL = "false";
  const { db, pool } = await import("../../src/db");
  const { requests } = await import("../../src/db/schema");
  const { walletService: service } = await import("../../src/services/wallet/wallet-service");
  try {
    const { rows: [identity] } = await pool.query(`SELECT current_database() AS db, current_user AS role,
      inet_server_addr() IS NULL AS unix, (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM public._karixo_migrations) AS tags`);
    assert.deepEqual(identity, { db: database, role: "karixo_test", unix: true, users: 0, tags: activeMigrationCount });
    await pool.query(`INSERT INTO users (id,phone,role) VALUES
      ('subject','00000000001','specialist'), ('other','00000000002','specialist'), ('mixed','00000000003','specialist'), ('negative','00000000004','specialist')`);
    await pool.query(`INSERT INTO users (id,phone,role) VALUES ('customer','00000000005','client');
      INSERT INTO client_profiles (id,user_id) VALUES ('client','customer');
      INSERT INTO categories (id,name,slug) VALUES ('fixture','Fixture','fixture')`);
    const cache = async (id: string) => (await pool.query("SELECT available_balance, locked_balance FROM wallets WHERE user_id=$1", [id])).rows;
    assert.equal((await service.getBalance("subject")).lockedBalance, 0);
    assert.deepEqual(await cache("subject"), [], "display does not create a wallet");
    const fixture = (userId: string, amountMinor: bigint) => ({ userId, amountMinor, paymentId: crypto.randomUUID(),
      requestId: crypto.randomUUID(), captureTransactionId: crypto.randomUUID() });
    const record = (capture: ReturnType<typeof fixture>) => db.transaction(async (tx) => {
      await tx.insert(requests).values({ id: capture.requestId, userId: "customer", clientId: "client", categoryId: "fixture", title: "Fixture", description: "Fixture" })
        .onConflictDoNothing();
      return service.recordCapture(capture, tx);
    });
    const captured = fixture("subject", 75_000n);
    const refundId = crypto.randomUUID();
    const release = (capture = captured) => db.transaction((tx) => service.release(capture, tx));
    const refund = (capture = captured) => db.transaction((tx) => service.refund(capture, refundId, tx));
    await record(captured);
    await record(fixture("subject", 25_000n));
    await assert.rejects(record(captured), /PAYABLE_CAPTURE_ALREADY_RECORDED/);
    assert.equal(await refund({ ...captured, paymentId: "missing" }), null);
    assert.equal(await release({ ...captured, amountMinor: 74_999n }), null);
    assert.equal(await release({ ...captured, requestId: "different-request" }), null);
    assert.equal(await release({ ...captured, userId: "other" }), null);

    await pool.query(`CREATE FUNCTION fail_payable_fixture() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'synthetic credit failure'; END; $$;
      CREATE TRIGGER fail_payable_fixture BEFORE INSERT ON ledger_entries FOR EACH ROW
      WHEN (NEW.entry_type='settlement_completed' AND NEW.direction='credit') EXECUTE FUNCTION fail_payable_fixture()`);
    await assert.rejects(release());
    assert.deepEqual(await cache("subject"), [{ available_balance: "0.00", locked_balance: "100000.00" }]);
    assert.equal((await service.getBalance("subject")).lockedBalance, 100_000, "the first line rolled back with the second");
    await pool.query(`DROP TRIGGER fail_payable_fixture ON ledger_entries; DROP FUNCTION fail_payable_fixture()`);

    const locker = await pool.connect();
    let competing: Array<Promise<unknown>> = [];
    try {
      await locker.query("BEGIN");
      await locker.query("SELECT id FROM wallets WHERE user_id='subject' FOR UPDATE");
      competing = [release(), refund()];
      let waiting = false;
      for (let i = 0; i < 100; i++) {
        const { rows: [activity] } = await pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database()
          AND wait_event_type='Lock' AND lower(query) LIKE '%from "wallets"%for update%'`);
        if (activity.n >= 2) { waiting = true; break; }
        await delay(10);
      }
      assert.ok(waiting, "both operations must wait at the wallet read lock, not a later cache update");
      assert.equal((await record(fixture("other", 10n))).lockedBalance, 10, "lock is per subject");
      await locker.query("COMMIT");
    } finally {
      await locker.query("ROLLBACK");
      locker.release();
      await Promise.allSettled(competing);
    }
    const outcomes = await Promise.all(competing);
    assert.equal(outcomes.filter(Boolean).length, 1);
    const balance = await service.getBalance("subject");
    assert.equal(balance.lockedBalance, 25_000);
    assert.equal(balance.availableBalance, outcomes[0] ? 75_000 : 0);
    assert.equal(await release(), null, "captured amount cannot be consumed again");
    assert.equal(await refund(), null);

    await Promise.all(Array.from({ length: 8 }, () => record(fixture("subject", 5n))));
    assert.deepEqual(await cache("subject"), [{ available_balance: `${balance.availableBalance}.00`, locked_balance: "25040.00" }]);

    // Do not use a seemingly healthy cache, coerce foreign currency to Toman,
    // or clamp a negative legacy ledger and then permit another posting.
    await pool.query(`INSERT INTO wallets (id,user_id,available_balance) VALUES ('old','mixed',500000)`);
    await pool.query(`INSERT INTO ledger_entries (transaction_id,actor_id,entry_type,direction,amount_minor,amount,currency,account)
      VALUES (gen_random_uuid(),'mixed','fixture','credit',50,50,'IRR','specialist_payable_settled'),
             (gen_random_uuid(),'negative','fixture','debit',50,50,'TOMAN','specialist_payable_pending')`);
    await assert.rejects(service.getBalance("mixed"), /PAYABLE_LEDGER_INVALID/);
    await assert.rejects(service.debit("mixed", 1), /PAYABLE_LEDGER_INVALID/);
    await assert.rejects(record(fixture("negative", 51n)), /PAYABLE_LEDGER_NEGATIVE/);
    assert.deepEqual(await cache("negative"), [], "failed write rolls back the new cache row");
    assert.deepEqual(await cache("mixed"), [{ available_balance: "500000.00", locked_balance: "0.00" }]);
  } finally {
    await pool.end();
  }
});
