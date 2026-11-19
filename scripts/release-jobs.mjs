import { safePgCode } from './managed-postgres.mjs';

export function enqueueReleaseProbe(tx, key) {
  if (typeof key !== 'string' || !/^probe:[a-z0-9][a-z0-9_-]{7,95}$/.test(key)) throw new Error('INVALID_JOB_KEY');
  // Use the caller's transaction as an outbox. Conflict does not reset a
  // completed/dead job or alter its delivery time.
  return tx.query(`INSERT INTO public.release_jobs(kind, dedupe_key) VALUES ('release_probe',$1)
    ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`, [key]);
}

export async function deliverOne(pool, proof) {
  const tx = await pool.connect();
  let discard = false;
  try {
    await tx.query('BEGIN');
    await tx.query("SET LOCAL statement_timeout = '5s'");
    if (proof && !(await tx.query(proof)).rows[0]?.matched) throw new Error("WORKER_TARGET_NOT_APPROVED");
    const { rows: [job] } = await tx.query(`SELECT id, kind, attempts FROM public.release_jobs
      WHERE status='pending' AND run_after <= clock_timestamp() ORDER BY run_after,id LIMIT 1 FOR UPDATE SKIP LOCKED`);
    if (!job) { await tx.query('COMMIT'); return 'idle'; }
    await tx.query('SAVEPOINT effect');
    let outcome = 'succeeded';
    try {
      if (job.kind !== 'release_probe') throw new Error('UNKNOWN_JOB');
      // DB-only handler. The receipt and completion commit atomically. Never
      // put an external payment or SMS here without provider reconciliation.
      await tx.query(`INSERT INTO public.release_job_receipts(job_id) VALUES ($1) ON CONFLICT (job_id) DO NOTHING`, [job.id]);
      await tx.query(`UPDATE public.release_jobs SET status='succeeded', attempts=attempts+1,
        completed_at=clock_timestamp(),last_error_code=NULL WHERE id=$1`, [job.id]);
    } catch (error) {
      await tx.query('ROLLBACK TO SAVEPOINT effect');
      const attempts = job.attempts + 1;
      outcome = attempts === 5 ? 'dead' : 'retry';
      await tx.query(`UPDATE public.release_jobs SET status=$2, attempts=$3, last_error_code=$4,
        run_after=clock_timestamp()+make_interval(secs => $5), completed_at=CASE WHEN $2='dead' THEN clock_timestamp() ELSE NULL END
        WHERE id=$1`, [job.id, attempts === 5 ? 'dead' : 'pending', attempts, safePgCode(error), 5 * 2 ** (attempts - 1)]);
    }
    await tx.query('COMMIT');
    return outcome;
  } catch (error) {
    discard = true;
    await tx.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { tx.release(discard); }
}

export async function writeWorkerHeartbeat(pool, sha) {
  if (typeof sha !== 'string' || !/^[a-f0-9]{40}$/.test(sha)) throw new Error('INVALID_RELEASE_SHA');
  await pool.query(`INSERT INTO public.release_worker_heartbeat(singleton,release_sha,seen_at) VALUES (true,$1,clock_timestamp())
    ON CONFLICT(singleton) DO UPDATE SET release_sha=excluded.release_sha, seen_at=excluded.seen_at`, [sha]);
}

// Explicit recovery for an operator; never deletes a receipt or replays success.
export function retryDeadProbe(tx, key) {
  return tx.query(`UPDATE public.release_jobs SET status='pending', attempts=0, last_error_code=NULL, completed_at=NULL,
    run_after=clock_timestamp() WHERE kind='release_probe' AND dedupe_key=$1 AND status='dead'
    AND NOT EXISTS (SELECT 1 FROM public.release_job_receipts r WHERE r.job_id=release_jobs.id) RETURNING id`, [key]);
}
