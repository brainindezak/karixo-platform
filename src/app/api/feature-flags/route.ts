import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "../_lib/authorization";
import { SEED_FEATURE_FLAGS } from "@/db/seed";

interface FlagState {
  key: string;
  enabled: boolean;
  description: string;
  rolloutPercent: number;
  updatedAt: string;
}

const flags: FlagState[] = SEED_FEATURE_FLAGS.map((flag) => ({
  key: flag.key,
  enabled: flag.enabled,
  description: flag.description,
  rolloutPercent: 100,
  updatedAt: new Date().toISOString(),
}));

export async function GET() {
  return NextResponse.json({ success: true, data: flags });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireStaffAccess(req, "system.features.manage");
  if (!auth.ok) return auth.res;
  try {
    const { key, enabled, rolloutPercent } = await req.json();
    const flag = flags.find((f) => f.key === key);

    if (!flag) {
      return NextResponse.json(
        { error: "NOT_FOUND", message: "قابلیت مورد نظر یافت نشد" },
        { status: 404 }
      );
    }

    if (typeof enabled === "boolean") flag.enabled = enabled;
    if (typeof rolloutPercent === "number") {
      flag.rolloutPercent = Math.min(100, Math.max(0, rolloutPercent));
    }
    flag.updatedAt = new Date().toISOString();

    return NextResponse.json({
      success: true,
      message: `وضعیت «${flag.description}» به‌روزرسانی شد`,
      data: flag,
    });
  } catch {
    return NextResponse.json(
      { error: "FLAG_ERROR", message: "خطا در به‌روزرسانی قابلیت" },
      { status: 500 }
    );
  }
}
