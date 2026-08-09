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

  // Mock session: parse user from token
  const parts = token.split("_");
  const userId = parts[2];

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
