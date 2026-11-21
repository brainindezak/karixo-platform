import { NextRequest, NextResponse } from "next/server";
import { CHAT_PRIVATE, requireChatCaller } from "../../../_lib/chat-access";
import { markNotificationRead } from "../../../_lib/notify";
import { isUuid } from "@/core/validation/identifiers";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireChatCaller(req);
  if (!auth.ok) return auth.res;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "اعلان یافت نشد" }, { status: 404 });
  }

  const marked = await markNotificationRead(auth.callerUser.user.id, id);
  if (!marked) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "اعلان یافت نشد" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, data: { id, isRead: true } }, { headers: CHAT_PRIVATE });
}
