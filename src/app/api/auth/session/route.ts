import { NextRequest, NextResponse } from "next/server";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.replace("Bearer ", "");

  if (!token || !token.startsWith("karixo_token_")) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "لطفا وارد شوید" },
      { status: 401 }
    );
  }

  // Mock session: parse user from token.
  // Token format: karixo_token_{userId}_{timestamp}. User ids may contain
  // underscores (e.g. usr_client_1), so parse via prefix + last separator —
  // split("_") would truncate the id to "usr" and resolve the wrong user.
  const rest = token.slice("karixo_token_".length);
  const lastSep = rest.lastIndexOf("_");
  const userId = lastSep > 0 ? rest.slice(0, lastSep) : rest;

  // Built from the shared TEST_ACCOUNTS registry (covers all 7 roles).
  const mockUsers: Record<string, unknown> = Object.fromEntries(
    TEST_ACCOUNTS.map((a) => [
      a.id,
      {
        id: a.id,
        phone: a.phone,
        firstName: a.firstName,
        lastName: a.lastName,
        role: a.role,
        isActive: true,
        isVerified: true,
      },
    ])
  );

  const user = mockUsers[userId] || {
    id: userId,
    phone: "09xxxxxxxxx",
    firstName: "کاربر",
    lastName: "کاریکسو",
    role: "client",
    isActive: true,
    isVerified: true,
  };

  return NextResponse.json({ success: true, data: { user } });
}
