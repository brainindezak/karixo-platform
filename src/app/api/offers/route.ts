import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { randomBytes } from "crypto";
import { db } from "@/db";
import { offers, requests } from "@/db/schema";
import { createNotification } from "../_lib/notify";
import { logActivity } from "../_lib/activity";
import {
  eligibilityFromEvaluation,
  evaluateQualificationForSpecialist,
} from "@/core/trust/qualification-db";

/** Rollback sentinels: qualification denial (403, distinct per-cause code)
 *  vs evaluation infrastructure failure (503, fail-closed, no offer). */
class OfferDeniedSignal extends Error {
  readonly body: Record<string, unknown>;
  constructor(body: Record<string, unknown>) {
    super("OFFER_DENIED");
    this.body = body;
  }
}
class EvaluationUnavailableSignal extends Error {
  constructor() {
    super("EVALUATION_UNAVAILABLE");
  }
}
import { requireCapability } from "../_lib/capability";
import {
  fetchOffersForCaller,
  getSpecialistProfileForUser,
  withCallerUser,
} from "../_lib/slice";

type OfferRequestContext = {
  id: string;
  userId: string;
  title: string;
  serviceId: string | null;
  status: string;
};
type OfferContextExecutor = Pick<typeof db, "select" | "execute">;

/**
 * Loads the request row for offer submission under the caller's RLS
 * identity. Rows already visible through the base-table policy (owner,
 * permitted staff, selected specialist, own-offer) come back directly.
 * Open marketplace requests are invisible in the base table to a bidding
 * specialist by design — private columns (street address, account ids)
 * stay owner/participant-scoped and discovery goes through the safe
 * projection view — so fall back to the narrow definer accessor
 * (0129) that returns only the columns the server needs. The base-table
 * policy itself is never widened.
 */
async function loadOfferRequestContext(
  executor: OfferContextExecutor,
  requestId: string,
): Promise<OfferRequestContext | null> {
  const [base] = await executor
    .select({
      id: requests.id,
      userId: requests.userId,
      title: requests.title,
      serviceId: requests.serviceId,
      status: requests.status,
    })
    .from(requests)
    .where(eq(requests.id, requestId))
    .limit(1);
  if (base) return base;
  const result = await executor.execute(sql`
    SELECT id, user_id AS "userId", title, service_id AS "serviceId", status
    FROM public.karixo_rls_request_offer_context(${requestId})`);
  const row = (result as unknown as { rows: Array<Record<string, unknown>> })
    .rows[0];
  if (!row?.id) return null;
  return {
    id: String(row.id),
    userId: String(row.userId),
    title: String(row.title ?? ""),
    serviceId: row.serviceId == null ? null : String(row.serviceId),
    status: String(row.status),
  };
}

export async function GET(req: NextRequest) {
  return withCallerUser(req, async (auth) => {

  const url = new URL(req.url);
  const result = await fetchOffersForCaller(auth.callerUser, {
    requestId: url.searchParams.get("requestId") ?? undefined,
    specialistId: url.searchParams.get("specialistId") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
  });

  if ("error" in result) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status }
    );
  }

  return NextResponse.json({ success: true, data: { offers: result.offers } });
  });
}

export async function POST(req: NextRequest) {
  return withCallerUser(req, async (auth) => {

  // ── Central capability gate (F-1 remediation) ─────────────────────────
  // The gate is the OUTER authorization check and runs BEFORE the request
  // body is parsed. The gate reads only the SESSION (cookies) and the
  // database (specialist profile, qualifications, claims), so it does not
  // need the body. Running it first means an unauthorized caller cannot
  // consume server resources to parse a malicious body (large payload,
  // deeply nested JSON, etc.) before being refused.
  //
  // The `offers` capability is the registry's single source of truth for
  // "may this caller create offers?". `requireCapability` re-runs on
  // every request (§I.3.4, fixes F-13 staleness) and folds:
  //   - role check (specialist-only)
  //   - account-blocked check (suspended / deleted / inactive)
  //   - identity check (verificationStatus ∈ APPROVED)
  //   - service eligibility (any ONE claimed service being OK)
  // The per-service CENTRAL EVALUATION inside the write transaction below is INTENTIONALLY KEPT because
  // it answers a different question: "is THIS specialist eligible for
  // THIS request's service?" The resolver iterates the specialist's
  // claimed services, so a specialist qualified for service A could
  // otherwise slip through step 7 with an offer on a request for service
  // B that they cannot legally bid on. See `resolveCapabilities` step 7.
  let capGate = await requireCapability(auth.callerUser, "offers");
  if (!capGate.ok) {
    // Mission 8 freshness on the decision path: the capability resolver
    // reads STORED rows. Evidence writers normally drain the outbox
    // synchronously, but if a drain failed (pending row) a genuinely
    // qualified specialist would be blocked by a stale row — the exact
    // production incident shape. So on a gate denial ONLY, run the central
    // evaluator for the exact request service (explicit, controlled,
    // idempotent) and re-resolve the gate once. Still denied → the fresh
    // canonical 403. Evaluation infrastructure failure → distinct 503.
    let refreshed = false;
    try {
      const probeBody = await req.clone().json().catch(() => null) as { requestId?: unknown } | null;
      const requestId = probeBody?.requestId != null ? String(probeBody.requestId) : null;
      const profile = auth.callerUser.user.role === "specialist"
        ? await getSpecialistProfileForUser(auth.callerUser.user.id)
        : null;
      if (requestId && profile) {
        const probeRequest = await loadOfferRequestContext(db, requestId);
        if (probeRequest?.serviceId) {
          await evaluateQualificationForSpecialist(db, profile.id, probeRequest.serviceId);
          refreshed = true;
        }
      }
    } catch {
      return NextResponse.json(
        {
          error: "EVALUATION_UNAVAILABLE",
          message: "ارزیابی صلاحیت موقتاً در دسترس نیست؛ لطفاً چند لحظه دیگر تلاش کنید",
          reasonCode: "evaluation_unavailable",
        },
        { status: 503 }
      );
    }
    if (!refreshed) return capGate.res;
    capGate = await requireCapability(auth.callerUser, "offers");
    if (!capGate.ok) return capGate.res;
  }
  const profileId = capGate.specialistId;

  try {
    const body = await req.json();

    // Input validation (same rules as the previous layer).
    const price = Number(body.price);
    const estimatedDays = Number(body.estimatedDays) || 1;
    if (!Number.isFinite(price) || price < 10000 || price > 1000000000) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "قیمت پیشنهاد نامعتبر است" },
        { status: 400 }
      );
    }
    if (!Number.isFinite(estimatedDays) || estimatedDays < 1 || estimatedDays > 365) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "زمان انجام باید بین ۱ تا ۳۶۵ روز باشد" },
        { status: 400 }
      );
    }
    if (!body.description || String(body.description).trim().length < 10) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "توضیحات پیشنهاد باید حداقل ۱۰ کاراکتر باشد" },
        { status: 400 }
      );
    }
    if (!body.requestId) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", message: "شناسه درخواست الزامی است" },
        { status: 400 }
      );
    }

    // Optional attachments: URLs produced by the global upload endpoint.
    const attachments = Array.isArray(body.attachments)
      ? body.attachments
          .map((a: unknown) => String(a).trim())
          .filter((a: string) => a.startsWith("/mock-storage/") || a.startsWith("https://") || a.startsWith("http://"))
          .slice(0, 10)
      : [];

    // The request must exist and be open for offers. The read runs under
    // the caller's RLS identity (base policy first, narrow offer-context
    // accessor for open marketplace rows) — see loadOfferRequestContext.
    let request: OfferRequestContext | null;
    try {
      request = await loadOfferRequestContext(db, String(body.requestId));
    } catch {
      // Technical lookup failure (DB/RLS accessor unavailable): surface a
      // distinct 503, never a misleading NOT_FOUND or VALIDATION_ERROR.
      return NextResponse.json(
        {
          error: "SERVICE_UNAVAILABLE",
          message: "بررسی درخواست موقتاً امکان‌پذیر نیست؛ لطفاً چند لحظه دیگر تلاش کنید",
          reasonCode: "request_lookup_unavailable",
        },
        { status: 503 }
      );
    }
    if (!request) {
      // Distinguish a genuinely missing/invisible request (404, no
      // existence leak) from a broken RLS identity binding. With the
      // context adapter enabled the pool hooks must bind the signed
      // session identity on this very query; if the database cannot echo
      // the caller subject the failure is technical, not NOT_FOUND.
      if (process.env.DATABASE_RLS_CONTEXT_ENABLED === "true") {
        let identityBound = false;
        try {
          const probe = await db.execute(
            sql`SELECT public.karixo_rls_user_id() AS "uid"`,
          );
          const uid = (
            probe as unknown as { rows: Array<{ uid: string | null }> }
          ).rows[0]?.uid;
          identityBound = uid === auth.callerUser.user.id;
        } catch {
          identityBound = false;
        }
        if (!identityBound) {
          return NextResponse.json(
            {
              error: "RLS_CONTEXT_UNAVAILABLE",
              message: "احراز هویت داخلی درخواست موقتاً در دسترس نیست؛ لطفاً چند لحظه دیگر تلاش کنید",
              reasonCode: "rls_context_unavailable",
            },
            { status: 503 }
          );
        }
      }
      return NextResponse.json(
        { error: "NOT_FOUND", message: "درخواست یافت نشد" },
        { status: 404 }
      );
    }
    if (!["waiting_for_offers", "offers_received"].includes(request.status)) {
      return NextResponse.json(
        { error: "REQUEST_CLOSED", message: "این درخواست دیگر امکان دریافت پیشنهاد ندارد" },
        { status: 409 }
      );
    }

    // ── Per-service qualification gate (identity ≠ qualification) ──────────
    // The identity gate above answers "who you are"; this gate answers "may
    // you do THIS service", evaluated EXPLICITLY inside the write
    // transaction below via the central evaluator (fresh DB evidence,
    // qualification row locked, distinct per-cause error codes, evaluation
    // failures surface as 503 — never as a fake qualification denial and
    // never as a pass). The service id comes from the REQUEST ROW in the
    // DB; the specialist id comes from the capability gate's session
    // profile. Nothing client-supplied participates. Requests without a
    // service (generic) remain gated by identity only.

    const newOffer = {
      // FORENSIC FIX (audit round 2): `Date.now()` alone could collide for
      // two offers created in the same millisecond. Adopt the repo's
      // established timestamp + random-bytes pattern (sessions,
      // bookings) so two concurrent submissions never collide on the
      // primary key.
      id: `off_${Date.now()}_${randomBytes(4).toString("hex")}`,
      requestId: request.id,
      specialistId: profileId,
      userId: auth.callerUser.user.id,
      price: price.toFixed(2),
      estimatedDays,
      description: String(body.description).trim(),
      attachments,
      status: "pending" as const,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    try {
      const inserted = await db.transaction(async (tx) => {
        // Serialize against request expiry. Do not insert an offer using a
        // status that was only checked before this transaction. The base
        // row cannot be locked here: open marketplace rows are invisible
        // to the bidding specialist under the base-table policy (0129), so
        // serialize per request with a transaction advisory lock (same
        // pattern as bookings) and re-read the status through the same
        // offer-context accessor inside this transaction. The offers
        // INSERT policy re-checks the accepting status at statement time
        // as the final backstop (42501 → 409 below).
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(hashtext(${'offer-request:' + request.id}))`,
        );
        const current = await loadOfferRequestContext(
          tx as unknown as OfferContextExecutor,
          request.id,
        );
        if (!current || !["waiting_for_offers", "offers_received"].includes(current.status)) return null;
        if (request.serviceId) {
          let evaluation: Awaited<ReturnType<typeof evaluateQualificationForSpecialist>>;
          try {
            evaluation = await evaluateQualificationForSpecialist(
              tx as unknown as Parameters<typeof evaluateQualificationForSpecialist>[0],
              profileId,
              request.serviceId,
              { lockRow: true }
            );
          } catch {
            // Infrastructure failure while determining eligibility: fail
            // CLOSED with a distinct 503. The stale row is never presented
            // as a fresh decision and no offer is written.
            throw new EvaluationUnavailableSignal();
          }
          const eligibility = eligibilityFromEvaluation(evaluation);
          if (!eligibility.allowed) {
            throw new OfferDeniedSignal({
              error: eligibility.code,
              message: eligibility.messageFa,
              reasonCode: evaluation.reasonCode,
              decisionSource: evaluation.decisionSource,
              evaluatedAt: evaluation.evaluatedAt?.toISOString() ?? null,
            });
          }
        }
        const [row] = await tx.insert(offers).values(newOffer).returning();
        return row;
      });
      if (!inserted) {
        return NextResponse.json(
          { error: "REQUEST_UNAVAILABLE", message: "این درخواست دیگر پیشنهاد نمی‌پذیرد" },
          { status: 409 },
        );
      }

      // Notify the request owner that a new offer arrived.
      await createNotification({
        userId: request.userId,
        actorUserId: auth.callerUser.user.id,
        operation: "offer_event",
        type: "offer",
        title: "پیشنهاد جدید دریافت شد",
        body: `متخصص ${auth.callerUser.user.firstName ?? ""} ${auth.callerUser.user.lastName ?? ""} برای درخواست «${request.title}» پیشنهاد ارسال کرد`,
        link: `/client/requests/${request.id}`,
      });
      await logActivity({
        userId: auth.callerUser.user.id,
        action: "offer_created",
        entityType: "offer",
        entityId: inserted.id,
        metadata: { requestId: request.id, price },
      });

      return NextResponse.json({
        success: true,
        message: "پیشنهاد شما با موفقیت ثبت شد",
        data: {
          ...inserted,
          price: Number(inserted.price),
          specialistName: `${auth.callerUser.user.firstName ?? ""} ${auth.callerUser.user.lastName ?? ""}`.trim(),
        },
      });
    } catch (err) {
      if (err instanceof OfferDeniedSignal) {
        return NextResponse.json(err.body, { status: 403 });
      }
      if (err instanceof EvaluationUnavailableSignal) {
        return NextResponse.json(
          {
            error: "EVALUATION_UNAVAILABLE",
            message: "ارزیابی صلاحیت موقتاً در دسترس نیست؛ لطفاً چند لحظه دیگر تلاش کنید",
            reasonCode: "evaluation_unavailable",
          },
          { status: 503 }
        );
      }
      // The DB partial unique index backstops the application-level duplicate
      // check (race-safe): one active offer per specialist per request.
      // Drizzle wraps pg errors — the SQLSTATE code lives on err.cause.
      const dbErr = err as { code?: string; cause?: { code?: string } };
      const sqlstates = [dbErr.code, dbErr.cause?.code];
      const isUniqueViolation = sqlstates.includes("23505");
      if (sqlstates.includes("42501")) {
        // RLS backstop: the request stopped accepting offers (or otherwise
        // left the admissible set) between the in-transaction re-check and
        // the INSERT policy evaluation. The offer was not written.
        return NextResponse.json(
          { error: "REQUEST_UNAVAILABLE", message: "این درخواست دیگر پیشنهاد نمی‌پذیرد" },
          { status: 409 }
        );
      }
      if (isUniqueViolation) {
        return NextResponse.json(
          { error: "DUPLICATE_OFFER", message: "شما قبلاً برای این درخواست پیشنهاد ثبت کرده‌اید" },
          { status: 409 }
        );
      }
      throw err;
    }
  } catch {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "اطلاعات پیشنهاد معتبر نیست" },
      { status: 400 }
    );
  }
  });
}
