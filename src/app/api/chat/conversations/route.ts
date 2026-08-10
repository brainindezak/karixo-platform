import { NextRequest, NextResponse } from "next/server";

export const MOCK_CONVERSATIONS = [
  {
    id: "conv_001",
    participantIds: ["usr_client_1", "usr_specialist_1"],
    participantName: "حسین رضایی",
    participantRole: "specialist",
    participantAvatar: null,
    lastMessagePreview: "بله، فردا ساعت ۱۰ صبح خدمتتون میرسم",
    lastMessageAt: new Date(Date.now() - 300000).toISOString(),
    unreadCount: 2,
    relatedRequestId: "req_001",
    relatedRequestTitle: "تعمیر کولر گازی",
  },
  {
    id: "conv_002",
    participantIds: ["usr_client_1", "usr_spc_2"],
    participantName: "مهدی کریمی",
    participantRole: "specialist",
    participantAvatar: null,
    lastMessagePreview: "قیمت نهایی چقدر میشه؟",
    lastMessageAt: new Date(Date.now() - 3600000).toISOString(),
    unreadCount: 0,
    relatedRequestId: "req_002",
    relatedRequestTitle: "نظافت منزل",
  },
  {
    id: "conv_003",
    participantIds: ["usr_client_1", "usr_spc_3"],
    participantName: "رضا احمدی",
    participantRole: "specialist",
    participantAvatar: null,
    lastMessagePreview: "گوشی رو تحویل دادم. با تشکر",
    lastMessageAt: new Date(Date.now() - 86400000).toISOString(),
    unreadCount: 0,
    relatedRequestId: "req_003",
    relatedRequestTitle: "تعمیر موبایل",
  },
];

export async function GET() {
  return NextResponse.json({
    success: true,
    data: MOCK_CONVERSATIONS,
  });
}
