import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../_lib/slice";

const MOCK_TICKETS = [
  { id: "TIC-001", subject: "مشکل در پرداخت", status: "resolved", priority: "high", category: "financial", createdAt: new Date(Date.now() - 604800000).toISOString(), lastReplyAt: new Date(Date.now() - 259200000).toISOString() },
  { id: "TIC-002", subject: "سوال درباره کمیسیون", status: "waiting_user", priority: "normal", category: "financial", createdAt: new Date(Date.now() - 259200000).toISOString(), lastReplyAt: new Date(Date.now() - 86400000).toISOString() },
];

export async function GET() {
  return NextResponse.json({ success: true, data: MOCK_TICKETS });
}

export async function POST(req: NextRequest) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;
  const body = await req.json();
  const newTicket = {
    id: `TIC-${String(Date.now()).slice(-6)}`,
    ...body,
    status: "open",
    createdAt: new Date().toISOString(),
    lastReplyAt: new Date().toISOString(),
  };
  MOCK_TICKETS.unshift(newTicket);
  return NextResponse.json({ success: true, message: "تیکت شما ثبت شد", data: newTicket });
}
