import { NextRequest, NextResponse } from "next/server";

interface FavoriteRecord {
  id: string;
  userId: string;
  specialistId: string;
  createdAt: string;
}

// In-memory store for the mock layer.
const favorites: FavoriteRecord[] = [
  {
    id: "fav_1",
    userId: "usr_client_1",
    specialistId: "spc_001",
    createdAt: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: "fav_2",
    userId: "usr_client_1",
    specialistId: "spc_002",
    createdAt: new Date(Date.now() - 172800000).toISOString(),
  },
];

function resolveUserId(req: NextRequest): string {
  const token = req.headers.get("authorization")?.replace("Bearer ", "");
  if (token?.startsWith("karixo_token_")) {
    const parts = token.split("_");
    if (parts[2]) return parts.slice(2, parts.length - 1).join("_") || parts[2];
  }
  return "usr_client_1";
}

export async function GET(req: NextRequest) {
  const userId = resolveUserId(req);
  const items = favorites.filter((f) => f.userId === userId);
  return NextResponse.json({
    success: true,
    data: { favorites: items, specialistIds: items.map((f) => f.specialistId) },
  });
}

export async function POST(req: NextRequest) {
  try {
    const { specialistId } = await req.json();
    if (!specialistId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه متخصص الزامی است" },
        { status: 400 }
      );
    }

    const userId = resolveUserId(req);
    const existing = favorites.find(
      (f) => f.userId === userId && f.specialistId === specialistId
    );

    if (existing) {
      return NextResponse.json({
        success: true,
        message: "این متخصص از قبل در علاقه‌مندی‌ها بود",
        data: existing,
      });
    }

    const record: FavoriteRecord = {
      id: `fav_${Date.now()}`,
      userId,
      specialistId,
      createdAt: new Date().toISOString(),
    };
    favorites.push(record);

    return NextResponse.json({
      success: true,
      message: "به علاقه‌مندی‌ها اضافه شد",
      data: record,
    });
  } catch {
    return NextResponse.json(
      { error: "FAVORITE_ERROR", message: "خطا در افزودن به علاقه‌مندی‌ها" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const url = new URL(req.url);
  const specialistId = url.searchParams.get("specialistId");

  if (!specialistId) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "شناسه متخصص الزامی است" },
      { status: 400 }
    );
  }

  const userId = resolveUserId(req);
  const index = favorites.findIndex(
    (f) => f.userId === userId && f.specialistId === specialistId
  );

  if (index === -1) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "این متخصص در علاقه‌مندی‌ها نبود" },
      { status: 404 }
    );
  }

  favorites.splice(index, 1);

  return NextResponse.json({
    success: true,
    message: "از علاقه‌مندی‌ها حذف شد",
  });
}
