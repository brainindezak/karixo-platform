import { NextRequest } from "next/server";
import { chatError, chatMembership, chatNotFound, isChatId, requireChatCaller } from "../../../../_lib/chat-access";

// Retire legacy shared deletion: one participant must not be able to erase
// another participant's messages or marketplace/dispute evidence.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireChatCaller(req);
  if (!auth.ok) return auth.res;
  const { id } = await params;
  if (!isChatId(id) || !await chatMembership(id, auth.callerUser.user)) return chatNotFound();
  return chatError(409, "SHARED_HISTORY_RETAINED", "تاریخچهٔ مشترک از این مسیر حذف نمی‌شود");
}
