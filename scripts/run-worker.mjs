import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { managedPgConfig, safePgCode } from './managed-postgres.mjs';
import { managedTargetQuery, matchesManagedEndpoint, parseManagedTargetId } from './managed-target.mjs';
import { deliverOne, enqueueReleaseProbe, retryDeadProbe, writeWorkerHeartbeat } from './release-jobs.mjs';

const controller = new AbortController();
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => controller.abort());
const log = (event, other = {}) => console.log(JSON.stringify({ component: 'worker', event, ...other }));
async function run() {
  const sha = process.env.KARIXO_RELEASE_SHA;
  if (!process.argv[2] && process.env.KARIXO_GERDOO === 'true' && sha !== await readFile('/app/image-release-sha', 'utf8')) throw new Error('WORKER_IMAGE_MISMATCH');
  const target = parseManagedTargetId(process.env.KARIXO_MANAGED_TARGET_ID);
  const config = managedPgConfig(process.env.DATABASE_URL ?? '');
  if (!target || !/^[a-f0-9]{40}$/.test(sha ?? '') || process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0' ||
      !matchesManagedEndpoint(config, process.env.KARIXO_MANAGED_TARGET_ENDPOINT)) throw new Error('INVALID_WORKER_CONFIG');
  const pool = new pg.Pool({ ...config, max: 1, query_timeout: 7000, statement_timeout: 6000 });
  pool.on('error', (error) => log('idle_connection_lost', { code: safePgCode(error) }));
  try {
    const identity = managedTargetQuery(target, config.database, config.user);
    const { rows: [proof] } = await pool.query(identity);
    if (!proof?.matched) throw new Error('WORKER_TARGET_NOT_APPROVED');
    const [command, key, ...extra] = process.argv.slice(2);
    if (command) {
      if (!['enqueue-probe','retry-probe'].includes(command) || !key || extra.length) throw new Error('INVALID_WORKER_COMMAND');
      const result = await (command === 'enqueue-probe' ? enqueueReleaseProbe : retryDeadProbe)(pool, key);
      log(command, { changed: result.rowCount === 1 });
      return;
    }
    log('starting', { release: sha });
    let lastBeat = 0;
    while (!controller.signal.aborted) {
      try {
        const status = await deliverOne(pool, identity);
        if (status === 'retry' || status === 'dead') log('delivery', { status });
        if (Date.now() - lastBeat >= 10000) { await writeWorkerHeartbeat(pool, sha); lastBeat = Date.now(); }
      } catch (error) { log('temporarily_unavailable', { code: safePgCode(error) }); }
      await delay(1000, undefined, { signal: controller.signal }).catch((error) => { if (error.name !== 'AbortError') throw error; });
    }
    log('stopped');
  } finally { await pool.end(); }
}
run().catch((error) => { log('startup_failed', { code: safePgCode(error) }); process.exitCode = 1; });
