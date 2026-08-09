import { NextRequest, NextResponse } from "next/server";

interface TicketMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: "user" | "support";
  content: string;
  createdAt: string;
}

interface TicketDetail {
  id: string;
  subject: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  createdAt: string;
  messages: TicketMessage[];
}

const TICKETS: Record<string, TicketDetail> = {
  "TIC-001": {
    id: "TIC-001",
    subject: "مشکل در پرداخت",
    description: "پرداخت انجام شد اما وضعیت درخواست تغییر نکرده است.",
    status: "resolved",
    priority: "high",
    category: "financial",
    createdAt: new Date(Date.now() - 604800000).toISOString(),
    messages: [
      {
        id: "tm_1",
        senderId: "usr_client_1",
        senderName: "علی محمدی",
        senderRole: "user",
        content: "سلام، من مبلغ ۴۵۰ هزار تومان پرداخت کردم اما وضعیت درخواستم هنوز «در انتظار پرداخت» است.",
        createdAt: new Date(Date.now() - 604800000).toISOString(),
      },
      {
        id: "tm_2",
        senderId: "support_1",
        senderName: "پشتیبانی کاریکسو",
        senderRole: "support",
        content: "سلام وقت بخیر. لطفا شناسه تراکنش را ارسال کنید تا بررسی کنیم.",
        createdAt: new Date(Date.now() - 590000000).toISOString(),
      },
      {
        id: "tm_3",
        senderId: "usr_client_1",
        senderName: "علی محمدی",
        senderRole: "user",
        content: "شناسه تراکنش: TXN-001",
        createdAt: new Date(Date.now() - 580000000).toISOString(),
      },
      {
        id: "tm_4",
        senderId: "support_1",
        senderName: "پشتیبانی کاریکسو",
        senderRole: "support",
        content: "بررسی شد. مشکل از تاخیر درگاه بود و اکنون وضعیت درخواست به‌روزرسانی شد. با تشکر از صبوری شما.",
        createdAt: new Date(Date.now() - 259200000).toISOString(),
      },
    ],
  },
  "TIC-002": {
    id: "TIC-002",
    subject: "سوال درباره کمیسیون",
    description: "کمیسیون کاریکسو چگونه محاسبه می‌شود؟",
    status: "waiting_user",
    priority: "normal",
    category: "financial",
    createdAt: new Date(Date.now() - 259200000).toISOString(),
    messages: [
      {
        id: "tm_5",
        senderId: "usr_specialist_1",
        senderName: "حسین رضایی",
        senderRole: "user",
        content: "سلام، کمیسیون از مبلغ کل کسر می‌شود یا از سهم من؟",
        createdAt: new Date(Date.now() - 259200000).toISOString(),
      },
      {
        id: "tm_6",
        senderId: "support_1",
        senderName: "پشتیبانی کاریکسو",
        senderRole: "support",
        content: "کمیسیون از مبلغ کل تراکنش محاسبه و از سهم متخصص کسر می‌شود. نرخ پیش‌فرض ۱۰٪ است که بسته به دسته‌بندی متفاوت است.",
        createdAt: new Date(Date.now() - 86400000).toISOString(),
      },
    ],
  },
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const ticket = TICKETS[id];

  if (!ticket) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "تیکت یافت نشد" },
      { status: 404 }
    );
  }

  return NextResponse.json({ success: true, data: ticket });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { content } = await req.json();
    const ticket = TICKETS[id];

    if (!ticket) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "تیکت یافت نشد" },
        { status: 404 }
      );
    }

    if (!content || String(content).trim().length < 2) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "متن پیام نمی‌تواند خالی باشد" },
        { status: 400 }
      );
    }

    const message: TicketMessage = {
      id: `tm_${Date.now()}`,
      senderId: "usr_client_1",
      senderName: "شما",
      senderRole: "user",
      content: String(content).trim(),
      createdAt: new Date().toISOString(),
    };

    ticket.messages.push(message);
    ticket.status = "open";

    return NextResponse.json({
      success: true,
      message: "پیام شما ارسال شد",
      data: message,
    });
  } catch {
    return NextResponse.json(
      { error: "TICKET_ERROR", message: "خطا در ارسال پیام" },
      { status: 500 }
    );
  }
}
