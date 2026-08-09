import { NextResponse } from "next/server";

const MOCK_NOTIFICATIONS = [
  { id: "n1", type: "offer", title: "پیشنهاد جدید دریافت شد", body: "متخصص مهدی کریمی برای درخواست نظافت منزل پیشنهاد ارسال کرد", isRead: false, link: "/client/requests/req_002", createdAt: new Date(Date.now() - 300000).toISOString() },
  { id: "n2", type: "payment", title: "پرداخت با موفقیت انجام شد", body: "مبلغ ۹۵۰,۰۰۰ تومان در صندوق امانت ذخیره شد", isRead: false, link: "/client/requests/req_003", createdAt: new Date(Date.now() - 3600000).toISOString() },
  { id: "n3", type: "chat", title: "پیام جدید دارید", body: "حسین رضایی: بله، فردا ساعت ۱۰ صبح خدمتتون میرسم", isRead: true, link: "/chat", createdAt: new Date(Date.now() - 7200000).toISOString() },
  { id: "n4", type: "verification", title: "احراز هویت تایید شد", body: "مدارک شما توسط تیم کاریکسو تایید شد", isRead: true, link: "/specialist/verification", createdAt: new Date(Date.now() - 86400000).toISOString() },
  { id: "n5", type: "system", title: "به کاریکسو خوش آمدید", body: "حساب کاربری شما با موفقیت ایجاد شد", isRead: true, link: "/", createdAt: new Date(Date.now() - 259200000).toISOString() },
];

export async function GET() {
  return NextResponse.json({ success: true, data: MOCK_NOTIFICATIONS });
}
