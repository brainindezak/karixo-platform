import { NextRequest, NextResponse } from "next/server";
import { MOCK_CONVERSATIONS } from "../conversations/route";
import { getCaller } from "../../_lib/session";

const MOCK_MESSAGES: Record<string, Array<{ id: string; senderId: string; content: string; createdAt: string; isRead: boolean }>> = {
  conv_001: [
    { id: "m1", senderId: "usr_specialist_1", content: "سلام، درخواست شما رو دیدم. چند سوال دارم.", createdAt: new Date(Date.now() - 7200000).toISOString(), isRead: true },
    { id: "m2", senderId: "usr_client_1", content: "سلام، بفرمایید", createdAt: new Date(Date.now() - 7000000).toISOString(), isRead: true },
    { id: "m3", senderId: "usr_specialist_1", content: "کولر شما چند سال کار کرده؟", createdAt: new Date(Date.now() - 6900000).toISOString(), isRead: true },
    { id: "m4", senderId: "usr_client_1", content: "حدود ۵ سال میشه", createdAt: new Date(Date.now() - 6800000).toISOString(), isRead: true },
    { id: "m5", senderId: "usr_specialist_1", content: "خب، احتمالا نیاز به شارژ گاز و سرویس کامل داره. ۳۵۰ تومن تمام شده و ۶ ماه گارانتی دارم", createdAt: new Date(Date.now() - 6700000).toISOString(), isRead: true },
    { id: "m6", senderId: "usr_client_1", content: "خیلی خوبه. کی می‌تونید بیایید؟", createdAt: new Date(Date.now() - 900000).toISOString(), isRead: true },
    { id: "m7", senderId: "usr_specialist_1", content: "بله، فردا ساعت ۱۰ صبح خدمتتون میرسم", createdAt: new Date(Date.now() - 300000).toISOString(), isRead: false },
  ],
  conv_002: [
    { id: "m8", senderId: "usr_spc_2", content: "سلام، متراژ منزل چقدر بود؟", createdAt: new Date(Date.now() - 10000000).toISOString(), isRead: true },
    { id: "m9", senderId: "usr_client_1", content: "۱۲۰ متر", createdAt: new Date(Date.now() - 9000000).toISOString(), isRead: true },
    { id: "m10", senderId: "usr_spc_2", content: "قیمت نهایی چقدر میشه؟", createdAt: new Date(Date.now() - 3600000).toISOString(), isRead: true },
  ],
  conv_003: [
    { id: "m11", senderId: "usr_spc_3", content: "گوشی شما آماده تحویل هست", createdAt: new Date(Date.now() - 172800000).toISOString(), isRead: true },
    { id: "m12", senderId: "usr_client_1", content: "ممنون، الان میام", createdAt: new Date(Date.now() - 90000000).toISOString(), isRead: true },
    { id: "m13", senderId: "usr_spc_3", content: "گوشی رو تحویل دادم. با تشکر", createdAt: new Date(Date.now() - 86400000).toISOString(), isRead: true },
  ],
};

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const conversationId = url.searchParams.get("conversationId");
  if (!conversationId) {
    return NextResponse.json({ success: true, data: [] });
  }
  return NextResponse.json({
    success: true,
    data: MOCK_MESSAGES[conversationId] || [],
  });
}

export async function POST(req: NextRequest) {
  const caller = getCaller(req);
  if (!caller) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "لطفا وارد شوید" },
      { status: 401 }
    );
  }

  const { conversationId, content } = await req.json();
  if (!conversationId || !content || !String(content).trim()) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "شناسه گفتگو و متن پیام الزامی هستند" },
      { status: 400 }
    );
  }

  // A user may only send into a conversation they are a participant of —
  // a client-supplied senderId/conversationId is never trusted.
  const conversation = MOCK_CONVERSATIONS.find((c) => c.id === conversationId);
  if (!conversation) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "گفتگو یافت نشد" },
      { status: 404 }
    );
  }
  if (!conversation.participantIds.includes(caller.id)) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "شما عضو این گفتگو نیستید" },
      { status: 403 }
    );
  }

  const newMsg = {
    id: `m_${Date.now()}`,
    // Sender identity always comes from the session, never the body.
    senderId: caller.id,
    content: String(content),
    createdAt: new Date().toISOString(),
    isRead: false,
  };
  if (!MOCK_MESSAGES[conversationId]) MOCK_MESSAGES[conversationId] = [];
  MOCK_MESSAGES[conversationId].push(newMsg);
  return NextResponse.json({ success: true, data: newMsg });
}
