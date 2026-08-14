import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { autoReleaseExpiredConfirmations } from "@/core/booking/autoRelease";

// POST /api/bookings/auto-release — system cron or admin triggers auto-release after safety window
export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const role = auth.callerUser.user.role;
  if (role !== "admin" && role !== "super_admin") {
    return NextResponse.json({ error: "FORBIDDEN", message: "فقط ادمین" }, { status: 403 });
  }

  const result = await autoReleaseExpiredConfirmations();
  return NextResponse.json({ success: true, data: result, message: `${result.processed} رزرو به صورت خودکار تایید شد` });
}

// GET for monitoring
export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  if (auth.callerUser.user.role !== "admin" && auth.callerUser.user.role !== "super_admin") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const result = await autoReleaseExpiredConfirmations();
  return NextResponse.json({ success: true, data: result });
}
