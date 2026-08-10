import { NextRequest, NextResponse } from "next/server";
import { guardSystemStatus } from "../../_lib/guards";
import { pool } from "@/db";

export async function GET(req: NextRequest) {
  const guard = await guardSystemStatus(req);
  if (!guard.ok) return guard.res;

  const startedAt = Date.now();
  let database = { ok: false, latencyMs: 0, message: "اتصال برقرار نشد" };

  try {
    const dbStart = Date.now();
    await pool.query("select 1 as ok");
    database = {
      ok: true,
      latencyMs: Date.now() - dbStart,
      message: "اتصال پایگاه داده سالم است",
    };
  } catch (error) {
    database = {
      ok: false,
      latencyMs: Date.now() - startedAt,
      message: error instanceof Error ? error.message : "خطای نامشخص پایگاه داده",
    };
  }

  return NextResponse.json({
    success: true,
    data: {
      status: database.ok ? "operational" : "degraded",
      checkedAt: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      services: {
        api: { ok: true, latencyMs: Date.now() - startedAt, message: "API سالم است" },
        database,
        auth: { ok: true, message: "OTP mock provider فعال است" },
        payment: { ok: true, message: "درگاه پرداخت mock فعال است" },
        chat: { ok: true, message: "چت mock realtime فعال است" },
        storage: { ok: true, message: "ذخیره‌سازی mock فعال است" },
      },
    },
  });
}
