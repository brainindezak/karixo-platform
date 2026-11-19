import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { deliverOne, enqueueReleaseProbe, retryDeadProbe } from '../release-jobs.mjs';

const socket = process.env.KARIXO_DISPOSABLE_TEST_SOCKET;
test('queue: transaction rollback, dedupe, parallel worker, retry/dead/recovery', { skip: !socket }, async () => {
  assert.match(socket!, /^\/tmp\/karixo-pg\.[a-zA-Z0-9]+\/sock$/);
  const pool = new pg.Pool({ host: socket, database: 'karixo_disposable', user: 'karixo_test', max: 4 });
  try {
    const proof = await pool.query("SELECT inet_server_addr() IS NULL AND current_setting('listen_addresses')='' AS local");
    assert.equal(proof.rows[0].local, true);
    const tx = await pool.connect();
    try {
      await tx.query('BEGIN');
      await enqueueReleaseProbe(tx, 'probe:rollback1');
      await tx.query('ROLLBACK');
    } finally { tx.release(); }
    assert.equal(await deliverOne(pool), 'idle');
    const key = 'probe:parallel1';
    const first = await enqueueReleaseProbe(pool, key);
    assert.equal((await enqueueReleaseProbe(pool, key)).rowCount, 0);
    assert.deepEqual((await Promise.all([deliverOne(pool), deliverOne(pool)])).sort(), ['idle','succeeded']);
    assert.equal((await pool.query('SELECT 1 FROM release_job_receipts WHERE job_id=$1', [first.rows[0].id])).rowCount, 1);
    assert.equal((await retryDeadProbe(pool, key)).rowCount, 0);
    const retry = 'probe:retrying1';
    await enqueueReleaseProbe(pool, retry);
    // Only the disposable DB gets an injected handler failure.
    await pool.query('ALTER TABLE release_job_receipts ADD CONSTRAINT injected CHECK(false) NOT VALID');
    for (let n = 1; n <= 5; n++) {
      assert.equal(await deliverOne(pool), n === 5 ? 'dead' : 'retry');
      const { rows: [row] } = await pool.query('SELECT attempts, last_error_code, extract(epoch FROM (run_after - clock_timestamp())) AS wait FROM release_jobs WHERE dedupe_key=$1', [retry]);
      assert.equal(row.attempts, n); assert.equal(row.last_error_code, '23514'); assert(Number(row.wait) > 0);
      if (n < 5) {
        assert.equal(await deliverOne(pool), 'idle');
        await pool.query('UPDATE release_jobs SET run_after=now() WHERE dedupe_key=$1', [retry]);
      }
    }
    await pool.query('ALTER TABLE release_job_receipts DROP CONSTRAINT injected');
    assert.equal((await retryDeadProbe(pool, retry)).rowCount, 1);
    assert.equal(await deliverOne(pool), 'succeeded');
    assert.equal(await deliverOne(pool), 'idle');
  } finally { await pool.end(); }
});
