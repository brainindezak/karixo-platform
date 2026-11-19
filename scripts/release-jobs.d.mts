import type { Pool, PoolClient, QueryResult } from 'pg';
export function enqueueReleaseProbe(tx: Pool | PoolClient, key: string): Promise<QueryResult<{ id: string }>>;
export function deliverOne(pool: Pool): Promise<'idle' | 'succeeded' | 'retry' | 'dead'>;
export function retryDeadProbe(tx: Pool | PoolClient, key: string): Promise<QueryResult<{ id: string }>>;
export function writeWorkerHeartbeat(pool: Pool, sha: string): Promise<void>;
