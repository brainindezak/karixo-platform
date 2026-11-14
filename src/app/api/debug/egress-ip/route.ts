import { isIP } from "node:net";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  Pragma: "no-cache",
};

function jsonResponse(body: unknown, status: number): Response {
  return Response.json(body, {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export async function GET(request: Request): Promise<Response> {
  const token = process.env.EGRESS_IP_CHECK_TOKEN;
  const authorization = request.headers.get("authorization");

  if (!token || authorization !== `Bearer ${token}`) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  try {
    const upstream = await fetch("https://api.ipify.org?format=json", {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });

    if (!upstream.ok) {
      return jsonResponse({ error: "Unable to determine egress IP" }, 502);
    }

    const result: unknown = await upstream.json();
    const ip =
      typeof result === "object" && result !== null && "ip" in result
        ? result.ip
        : undefined;

    if (typeof ip !== "string" || isIP(ip) === 0) {
      return jsonResponse({ error: "Unable to determine egress IP" }, 502);
    }

    return jsonResponse({ ip }, 200);
  } catch {
    // Do not expose or log upstream errors, request details, or credentials.
    return jsonResponse({ error: "Unable to determine egress IP" }, 502);
  }
}
