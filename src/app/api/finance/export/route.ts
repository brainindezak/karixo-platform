import { NextResponse } from "next/server";

const rows = [
  { id: "TXN-001", user: "علی محمدی", type: "payment", amount: 450000, commission: 45000, status: "settled", date: "1404/02/10" },
  { id: "TXN-002", user: "مریم حسینی", type: "payment", amount: 1200000, commission: 120000, status: "held_in_escrow", date: "1404/02/09" },
  { id: "TXN-003", user: "حسین رضایی", type: "settlement", amount: 405000, commission: 0, status: "completed", date: "1404/02/08" },
  { id: "TXN-004", user: "سارا احمدی", type: "refund", amount: 300000, commission: 0, status: "refunded", date: "1404/02/07" },
];

export async function GET() {
  // Persian-friendly CSV with BOM so Excel renders RTL text correctly.
  const header = "شناسه,کاربر,نوع,مبلغ (تومان),کمیسیون (تومان),وضعیت,تاریخ";
  const body = rows
    .map((r) => [r.id, r.user, r.type, r.amount, r.commission, r.status, r.date].join(","))
    .join("\n");
  const csv = "\uFEFF" + header + "\n" + body;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="karixo-transactions-${Date.now()}.csv"`,
    },
  });
}
