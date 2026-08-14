import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { appeals } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { requireCallerUser } from "../_lib/slice";

// ─── APPEAL SYSTEM — Trust without Appeal is incomplete ───────────────────

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const url = new URL(req.url);
  const relatedId = url.searchParams.get("relatedId");

  let conditions: any[] = [eq(appeals.userId, auth.callerUser.user.id)];
  if (auth.callerUser.user.role === "admin" || auth.callerUser.user.role === "super_admin") {
    conditions = [];
    if (relatedId) conditions.push(eq(appeals.relatedId, relatedId));
  }

  const rows = await db.select().from(appeals)
    .where(conditions.length ? (conditions[0] as any) : undefined)
    .orderBy(desc(appeals.createdAt))
    .limit(50);

  return NextResponse.json({ success: true, data: rows });
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const body = await req.json().catch(() => ({}));
  const { relatedId, relatedType, reason, evidence } = body;

  if (!relatedId || !relatedType || !reason) {
    return NextResponse.json({ error: "VALIDATION", message: "relatedId, relatedType, reason الزامی است" }, { status: 400 });
  }

  // Check existing pending appeal for same relatedId
  const [existing] = await db.select().from(appeals)
    .where(eq(appeals.relatedId, relatedId))
    .limit(1);
  if (existing && existing.status === "PENDING") {
    return NextResponse.json({ error: "DUPLICATE", message: "برای این مورد قبلاً درخواست تجدیدنظر ثبت شده است" }, { status: 400 });
  }

  const [inserted] = await db.insert(appeals).values({
    userId: auth.callerUser.user.id,
    relatedId,
    relatedType,
    reason,
    evidence: Array.isArray(evidence) ? evidence : [],
    status: "PENDING" as any,
  } as any).returning();

  return NextResponse.json({ success: true, data: inserted, message: "درخواست تجدیدنظر ثبت شد — وضعیت فعلی محدودیت حذف نمی‌شود تا بررسی شود" }, { status: 201 });
}
