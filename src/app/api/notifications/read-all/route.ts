import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { markAllNotificationsRead } from "../../_lib/notify";

export async function PATCH(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  await markAllNotificationsRead(auth.callerUser.user.id);
  return NextResponse.json({ success: true, message: "تمام اعلان‌ها خوانده شدند" });
}
