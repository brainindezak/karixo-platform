import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireCallerUser(req);
    if (!auth.ok) return auth.res;
    const { requestId, reason, description } = await req.json();

    if (!requestId || !reason) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه درخواست و دلیل الزامی هستند" },
        { status: 400 }
      );
    }

    if (!description || String(description).trim().length < 20) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شرح درخواست باید حداقل ۲۰ کاراکتر باشد" },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "درخواست بازگشت وجه ثبت شد",
      data: {
        refundId: `REF_${Date.now()}`,
        requestId,
        reason,
        status: "under_review",
        estimatedDays: 2,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "REFUND_ERROR", message: "خطا در ثبت درخواست بازگشت وجه" },
      { status: 500 }
    );
  }
}
