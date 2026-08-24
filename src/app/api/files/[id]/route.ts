import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { authorizeStoredFile } from "../../_lib/files";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";
import { storageService } from "@/services/storage/storage-service";
import { isUuid } from "@/core/validation/identifiers";

const SIGNED_TTL_SECONDS = 60;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) return auth.res;

  const limited = await enforceRateLimit(
    req,
    "file:access",
    RATE_LIMITS.fileAccess,
    auth.callerUser.user.id
  );
  if (limited) return limited;

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "فایل یافت نشد" }, { status: 404 });
  }

  const file = await authorizeStoredFile(id, {
    id: auth.callerUser.user.id,
    role: auth.callerUser.user.role,
  });
  if (!file) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "دسترسی به این فایل مجاز نیست" },
      { status: 403 }
    );
  }

  const signed = await storageService.getSignedUrl(file.objectKey, SIGNED_TTL_SECONDS, file.bucket);
  const url = signed ?? `/api/files/${file.id}`;

  const wantsJson =
    req.nextUrl.searchParams.get("format") === "json" ||
    (req.headers.get("accept") ?? "").includes("application/json");

  if (wantsJson) {
    return NextResponse.json({
      success: true,
      data: {
        id: file.id,
        contentType: file.contentType,
        size: file.byteSize,
        url,
        expiresIn: SIGNED_TTL_SECONDS,
      },
    });
  }

  if (signed && !signed.startsWith("/mock-storage/")) {
    return NextResponse.redirect(signed, 302);
  }

  return NextResponse.json({
    success: true,
    data: {
      id: file.id,
      contentType: file.contentType,
      size: file.byteSize,
      url,
      expiresIn: SIGNED_TTL_SECONDS,
    },
  });
}
