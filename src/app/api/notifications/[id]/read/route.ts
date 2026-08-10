import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../../_lib/slice";
import { markNotificationRead } from "../../../_lib/notify";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const marked = await markNotificationRead(auth.callerUser.user.id, id);
  if (!marked) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "اعلان یافت نشد" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, data: { id, isRead: true } });
}
