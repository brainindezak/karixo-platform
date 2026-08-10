import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../_lib/slice";
import { getUserNotifications } from "../_lib/notify";

// Notifications are now read from PostgreSQL — a user only ever sees their
// own notifications (ownership enforced by userId from the session).

export async function GET(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const data = await getUserNotifications(auth.callerUser.user.id);
  return NextResponse.json({ success: true, data });
}
