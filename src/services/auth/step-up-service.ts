// ─── KARIXO SENSITIVE-ACTION STEP-UP SERVICE (PHASE 7) ────────────────────
// Server-enforced freshness/assurance. No client timestamp is every consulted:
// a protected mutation reads this table from the DB and only proceeds when a
// row created by a verified second factor exists and has not expired.

import { randomUUID } from "crypto";
import { and, desc, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import { authStepUps } from "@/db/stepup-schema";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";

const FALLBACK_WINDOW_MS = 5 * 60 * 1000;

export function stepUpWindowMs(): number {
  const raw = Number(process.env.STEP_UP_WINDOW_SECONDS);
  if (Number.isFinite(raw) && raw >= 60 && raw <= 3600) return raw * 1000;
  return FALLBACK_WINDOW_MS;
}

export type StepUpMethod = "webauthn" | "totp" | "recovery";

export interface StepUpRecord {
  id: string;
  userId: string;
  method: StepUpMethod;
  assurance: StepUpMethod;
  expiresAt: Date;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: Date;
}

export async function recordStepUp(input: {
  userId: string;
  method: StepUpMethod;
  ip?: string;
  userAgent?: string;
}): Promise<StepUpRecord> {
  await ensureAuthSchema();
  const now = new Date();
  const [row] = await db
    .insert(authStepUps)
    .values({
      id: `step_${randomUUID()}`,
      userId: input.userId,
      method: input.method,
      assurance: input.method,
      expiresAt: new Date(now.getTime() + stepUpWindowMs()),
      ipAddress: input.ip ?? null,
      userAgent: input.userAgent ?? null,
      createdAt: now,
    })
    .returning();
  return row as unknown as StepUpRecord;
}

export async function getFreshStepUp(userId: string): Promise<StepUpRecord | null> {
  await ensureAuthSchema();
  const [row] = await db
    .select()
    .from(authStepUps)
    .where(and(eq(authStepUps.userId, userId), gt(authStepUps.expiresAt, new Date())))
    .orderBy(desc(authStepUps.createdAt))
    .limit(1);
  return (row as unknown as StepUpRecord) ?? null;
}

export async function isStepUpFresh(userId: string): Promise<boolean> {
  const row = await getFreshStepUp(userId);
  return !!row;
}

export async function cleanupExpiredStepUps(): Promise<number> {
  const result = await db.delete(authStepUps).where(lt(authStepUps.expiresAt, new Date())).catch(() => null);
  return result?.rowCount ?? 0;
}
