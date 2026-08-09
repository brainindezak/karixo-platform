import { NextResponse } from "next/server";

export async function PATCH() {
  return NextResponse.json({ success: true, message: "تمام اعلان‌ها خوانده شدند" });
}
