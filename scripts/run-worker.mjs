import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { managedPgConfig, safePgCode } from './managed-postgres.mjs';
import { managedTargetQuery, matchesManagedEndpoint, parseManagedTargetId } from './managed-target.mjs';
import { deliverOne, enqueueMaintenance, enqueueReleaseProbe, readQueueHealth, retryDeadProbe, writeWorkerHeartbeat } from './release-jobs.mjs';

const controller = new AbortController();
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => controller.abort());
const log = (event, other = {}) => console.log(JSON.stringify({ component: 'worker', event, ...other }));
async function run() {
  const injectedSha = process.env.KARIXO_RELEASE_SHA?.trim();
  const imageSha = process.env.KARIXO_MANAGED_RUNTIME === 'true'
    ? (await readFile('/app/image-release-sha', 'utf8')).trim()
    : null;
  if (imageSha && injectedSha && injectedSha !== imageSha) throw new Error('WORKER_IMAGE_MISMATCH');
  const sha = injectedSha || imageSha;
  if (sha) process.env.KARIXO_RELEASE_SHA = sha;
  const target = parseManagedTargetId(process.env.KARIXO_MANAGED_TARGET_ID);
  if (process.env.KARIXO_MANAGED_RUNTIME === 'true' && (process.env.DATABASE_SSL !== 'verify-full' || process.env.MIGRATION_DATABASE_URL)) throw new Error('INVALID_WORKER_CONFIG');
  const config = managedPgConfig(process.env.DATABASE_URL ?? '');
  if (!target || !/^[a-f0-9]{40}$/.test(sha ?? '') || process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0' ||
      !matchesManagedEndpoint(config, process.env.KARIXO_MANAGED_TARGET_ENDPOINT)) throw new Error('INVALID_WORKER_CONFIG');
  const pool = new pg.Pool({ ...config, max: 1, query_timeout: 7000, statement_timeout: 6000 });
  pool.on('error', (error) => log('idle_connection_lost', { code: safePgCode(error) }));
  try {
    const identity = managedTargetQuery(target, config.database, config.user);
    const { rows: [proof] } = await pool.query(identity.text,identity.values);
    if (!proof?.matched) throw new Error('WORKER_TARGET_NOT_APPROVED');
    const { rows: [role] } = await pool.query(`SELECT NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)
      AND coalesce(pg_has_role(current_user,to_regrole('karixo_worker'),'USAGE'),false)
      AND NOT has_schema_privilege(current_user,'public','CREATE')
      AND NOT has_table_privilege(current_user,'public.payments','INSERT, UPDATE, DELETE, TRUNCATE') AS safe
      FROM pg_roles WHERE rolname=current_user`);
    if (!role?.safe) throw new Error('WORKER_ROLE_NOT_APPROVED');
    const [command, key, ...extra] = process.argv.slice(2);
    if (command) {
      if (!['enqueue-probe','retry-probe'].includes(command) || !key || extra.length) throw new Error('INVALID_WORKER_COMMAND');
      const result = await (command === 'enqueue-probe' ? enqueueReleaseProbe : retryDeadProbe)(pool, key);
      log(command, { changed: result.rowCount === 1 });
      return;
    }
    const { runMaintenanceEffect } = (await import('../worker-build/maintenance.cjs')).default;
    if (typeof runMaintenanceEffect !== 'function') throw new Error('MISSING_WORKER_BUNDLE');
    log('starting', { release: sha });
    let lastBeat = 0, lastSchedule = 0, lastReport = 0;
    while (!controller.signal.aborted) {
      try {
        if (Date.now() - lastSchedule >= 60000) { await enqueueMaintenance(pool, identity); lastSchedule = Date.now(); }
        if (controller.signal.aborted) break;
        const status = await deliverOne(pool, identity, runMaintenanceEffect);
        if (status === 'retry' || status === 'dead') log('delivery', { status });
        if (status !== 'busy' && Date.now() - lastBeat >= 10000) {
          const health = await readQueueHealth(pool);
          await writeWorkerHeartbeat(pool, sha, health); lastBeat = Date.now();
          if (Date.now() - lastReport >= 60000) { log('queue_health', health); lastReport = Date.now(); }
        }
      } catch (error) { log('temporarily_unavailable', { code: safePgCode(error) }); }
      await delay(1000, undefined, { signal: controller.signal }).catch((error) => { if (error.name !== 'AbortError') throw error; });
    }
    log('stopped');
  } finally { await pool.end(); }
}
run().catch((error) => { log('startup_failed', { code: safePgCode(error) }); process.exitCode = 1; });
