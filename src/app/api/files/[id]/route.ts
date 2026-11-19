import { NextRequest, NextResponse } from "next/server";
import { requireCallerUser } from "../../_lib/slice";
import { authorizeStoredFile } from "../../_lib/files";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";
import { storageService } from "@/services/storage/storage-service";
import { isUuid } from "@/core/validation/identifiers";

const SIGNED_TTL_SECONDS = 60;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireCallerUser(req);
  if (!auth.ok) {
    for (const [key, value] of Object.entries(PRIVATE_HEADERS)) auth.res.headers.set(key, value);
    return auth.res;
  }

  const limited = await enforceRateLimit(
    req,
    "file:access",
    RATE_LIMITS.fileAccess,
    auth.callerUser.user.id
  );
  if (limited) return limited;

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "NOT_FOUND", message: "فایل یافت نشد" }, { status: 404, headers: PRIVATE_HEADERS });
  }

  const file = await authorizeStoredFile(id, auth.callerUser.user);
  if (!file) {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "دسترسی به این فایل مجاز نیست" },
      { status: 403, headers: PRIVATE_HEADERS }
    );
  }

  const signed = await storageService.getSignedUrl(file.objectKey, SIGNED_TTL_SECONDS, file.bucket);
  if (!signed || (signed.startsWith("/mock-storage/") && file.folder.toLowerCase() === "chat")) {
    return NextResponse.json({ error: "FILE_UNAVAILABLE" }, { status: 503, headers: PRIVATE_HEADERS });
  }
  const url = signed;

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
    }, { headers: PRIVATE_HEADERS });
  }

  if (signed && !signed.startsWith("/mock-storage/")) {
    return NextResponse.redirect(signed, { status: 302, headers: PRIVATE_HEADERS });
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
  }, { headers: PRIVATE_HEADERS });
}
