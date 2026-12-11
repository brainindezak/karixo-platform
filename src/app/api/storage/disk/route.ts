import { NextRequest, NextResponse } from "next/server";
import { Readable } from "node:stream";
import { diskReadStream, openDiskObject, verifyDiskAccess } from "@/services/storage/disk";
import { enforceRateLimit } from "../../_lib/rate-limit";
import { RATE_LIMITS } from "@/core/security/rateLimiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
} as const;

function errorResponse(status: number): NextResponse {
  return NextResponse.json(
    { error: status === 404 ? "NOT_FOUND" : status === 416 ? "RANGE_NOT_SATISFIABLE" : "FILE_UNAVAILABLE" },
    { status, headers: PRIVATE_HEADERS }
  );
}

type ByteRange = { start: number; end: number };

/** Single-range parser; multiple ranges are rejected rather than merged. */
function parseRange(value: string | null, size: number): ByteRange | "invalid" | null {
  if (!value) return null;
  const match = /^bytes=(\d{0,15})-(\d{0,15})$/.exec(value.trim());
  if (!match || (!match[1] && !match[2]) || size < 1) return "invalid";
  let start: number;
  let end: number;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix < 1) return "invalid";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) return "invalid";
    if (start >= size) return "invalid";
    end = Math.min(end, size - 1);
  }
  return { start, end };
}

async function serve(req: NextRequest, headOnly: boolean): Promise<NextResponse> {
  const limited = await enforceRateLimit(req, "storage:disk", RATE_LIMITS.fileAccess);
  if (limited) return limited;

  const params = req.nextUrl.searchParams;
  const access = verifyDiskAccess(params.get("key"), params.get("exp"), params.get("sig"));
  if (!access) return errorResponse(404);

  const opened = await openDiskObject(access.key);
  if (!opened.ok) return errorResponse(opened.reason === "not_found" ? 404 : 503);

  const range = parseRange(req.headers.get("range"), opened.size);
  if (range === "invalid") {
    await opened.handle.close().catch(() => {});
    return NextResponse.json(
      { error: "RANGE_NOT_SATISFIABLE" },
      { status: 416, headers: { ...PRIVATE_HEADERS, "Content-Range": `bytes */${opened.size}` } }
    );
  }

  const headers: Record<string, string> = {
    ...PRIVATE_HEADERS,
    "Content-Type": opened.contentType,
    "Content-Length": String(range ? range.end - range.start + 1 : opened.size),
    "Content-Disposition": `${opened.contentType === "application/pdf" ? "attachment" : "inline"}; filename="${access.key.split("/").at(-1)}"`,
    "Accept-Ranges": "bytes",
  };
  if (range) headers["Content-Range"] = `bytes ${range.start}-${range.end}/${opened.size}`;
  const status = range ? 206 : 200;

  if (headOnly) {
    await opened.handle.close().catch(() => {});
    return new NextResponse(null, { status, headers });
  }

  try {
    const stream = diskReadStream(opened.handle, range?.start, range?.end);
    const body = Readable.toWeb(stream) as unknown as ReadableStream;
    return new NextResponse(body, { status, headers });
  } catch {
    await opened.handle.close().catch(() => {});
    return errorResponse(503);
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  return serve(req, false);
}

export async function HEAD(req: NextRequest): Promise<NextResponse> {
  return serve(req, true);
}
