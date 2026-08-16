import { NextRequest, NextResponse } from "next/server";
import { desc, eq, and, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentAuditLogs, users } from "@/db/schema";
import { requireAdmin } from "../../_lib/authorization";
import { ensureAuthSchema } from "@/db/ensure-auth-schema";
import { parseLimit } from "../../_lib/pagination";

export async function GET(req: NextRequest) {
  const staff = await requireAdmin(req, "system.status.view");
  if (!staff.ok) return staff.res;

  try {
    await ensureAuthSchema();

    const { searchParams } = new URL(req.url);
    const actionType = searchParams.get("actionType");
    const status = searchParams.get("status");
    const limit = parseLimit(searchParams.get("limit"), 50, 100);

    const conditions = [];
    if (actionType) conditions.push(eq(agentAuditLogs.actionType, actionType));
    if (status) conditions.push(eq(agentAuditLogs.status, status));

    const rows = await db
      .select({
        log: agentAuditLogs,
        userName: sql<string>`concat(${users.firstName}, ' ', ${users.lastName})`,
        userPhone: users.phone,
      })
      .from(agentAuditLogs)
      .leftJoin(users, eq(agentAuditLogs.userId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(agentAuditLogs.createdAt))
      .limit(limit);

    // Summary metrics
    const [stats] = await db
      .select({
        totalActions: sql<number>`count(*)`,
        avgConfidence: sql<number>`round(coalesce(avg(${agentAuditLogs.confidenceScore}), 90))`,
        flaggedCount: sql<number>`count(*) filter (where ${agentAuditLogs.status} = 'flagged_for_review')`,
        autoExecuted: sql<number>`count(*) filter (where ${agentAuditLogs.status} = 'auto_executed')`,
      })
      .from(agentAuditLogs);

    return NextResponse.json({
      success: true,
      data: {
        stats: {
          totalActions: Number(stats?.totalActions ?? 0),
          avgConfidence: Number(stats?.avgConfidence ?? 90),
          flaggedCount: Number(stats?.flaggedCount ?? 0),
          autoExecuted: Number(stats?.autoExecuted ?? 0),
        },
        logs: rows.map((r) => ({
          id: r.log.id,
          actionType: r.log.actionType,
          userId: r.log.userId,
          userName: r.userName || r.userPhone || "سیستم / ناشناس",
          entityType: r.log.entityType,
          entityId: r.log.entityId,
          inputSummary: r.log.inputSummary,
          outputSummary: r.log.outputSummary,
          reasoning: r.log.reasoning,
          confidenceScore: r.log.confidenceScore,
          status: r.log.status,
          reviewedBy: r.log.reviewedBy,
          reviewNote: r.log.reviewNote,
          metadata: r.log.metadata,
          createdAt: r.log.createdAt.toISOString(),
          updatedAt: r.log.updatedAt.toISOString(),
        })),
      },
    });
  } catch (err) {
    console.error("[api/agent/logs] error:", err);
    return NextResponse.json(
      { error: "AGENT_LOGS_ERROR", message: "خطا در دریافت گزارشات لاگ ایجنت" },
      { status: 500 }
    );
  }
}
