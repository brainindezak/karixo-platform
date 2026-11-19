import { NextRequest } from 'next/server';
import { timingSafeEqual, createHash } from 'node:crypto';
import { pool } from '@/db';
import { configuredS3Provider, isS3WriteProvider } from '@/services/storage/arvan-s3';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
const digest = (s: string) => createHash('sha256').update(s).digest();
export async function GET(req: NextRequest) {
  const secret = process.env.KARIXO_HEALTH_TOKEN;
  const auth = req.headers.get('authorization');
  if (process.env.KARIXO_GERDOO !== 'true' || !secret || secret.length < 32 || !auth || auth.length > 512 || !timingSafeEqual(digest(`Bearer ${secret}`), digest(auth))) {
    return Response.json({ ok: false }, { status: 404, headers });
  }
  const release = process.env.KARIXO_RELEASE_SHA;
  const [storage, state] = await Promise.all([
    isS3WriteProvider(process.env.STORAGE_PROVIDER) && configuredS3Provider().ready(),
    pool.query(`SELECT EXISTS (SELECT 1 FROM public.release_worker_heartbeat
          WHERE release_sha=$1 AND seen_at > clock_timestamp() - interval '40 seconds') AS worker`, [release])
      .then(({ rows }) => rows[0] as { worker: boolean }).catch(() => null),
  ]);
  const ok = !!state?.worker && storage;
  return Response.json({ ok, database: !!state, storage, worker: !!state?.worker, release }, { status: ok ? 200 : 503, headers });
}
