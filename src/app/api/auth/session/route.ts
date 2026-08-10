import { NextRequest, NextResponse } from "next/server";
import { validateSession, getSessionToken } from "../../_lib/session-manager";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";

export async function GET(req: NextRequest) {
  const token = getSessionToken(req);
  if (!token) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "لطفا وارد شوید" },
      { status: 401 }
    );
  }

  // The session must resolve against the sessions table (hashed lookup) —
  // a forged karixo_token_* header no longer works.
  const sessionUser = await validateSession(token);
  if (!sessionUser) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "نشست معتبر نیست" },
      { status: 401 }
    );
  }

  // Build the user payload (id/role from the DB session, details from the
  // test-account registry for demo names).
  const account = TEST_ACCOUNTS.find((a) => a.id === sessionUser.id);
  const user = {
    id: sessionUser.id,
    phone: account?.phone ?? "09xxxxxxxxx",
    firstName: account?.firstName ?? "کاربر",
    lastName: account?.lastName ?? "کاریکسو",
    role: sessionUser.role,
    isActive: true,
    isVerified: true,
  };

  return NextResponse.json({ success: true, data: { user } });
}
