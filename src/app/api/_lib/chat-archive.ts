// ─── CONVERSATION ARCHIVE (0139) ────────────────────────────────────────────
// When a project reaches finalization, its conversation leaves BOTH
// participants' active lists automatically. Nothing is deleted or moved:
// messages, attachments, history and event timestamps stay exactly where
// they are. The conversation row gains archived_at + archive_meta, and the
// RLS/API layers stop serving it to participants (see migration 0139 and
// chat-access). Permission-scoped staff retrieval (admin/support, always
// audit-logged) keeps the record reviewable for disputes and support.
//
// If a dispute/support case is still open at finalization, archival is
// DEFERRED (archive_meta.pendingArchive) and completed lazily the first
// time a participant would read the thread after the case closed — the
// dispute-decision hook applies the same check eagerly.
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type ChatTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface ArchiveConversationInput {
  requestId?: string | null;
  bookingId?: string | null;
  contractId?: string | null;
  reason: string;
}

const META = (pending: boolean, input: ArchiveConversationInput) =>
  JSON.stringify({
    reason: input.reason,
    requestId: input.requestId ?? null,
    bookingId: input.bookingId ?? null,
    contractId: input.contractId ?? null,
    pendingArchive: pending,
  });

/** True while any dispute for this request is not closed. */
export async function hasOpenDisputeForRequest(
  tx: ChatTx,
  requestId: string | null | undefined,
): Promise<boolean> {
  if (!requestId) return false;
  const rows = await tx.execute(sql`
    SELECT 1 FROM public.disputes d
     WHERE d.request_id = ${requestId} AND d.status <> 'closed'
     LIMIT 1`);
  return rows.rows.length > 0;
}

/**
 * Archives EVERY conversation linked to a finalized project (in the caller's
 * transaction): a request can own both the request conversation
 * (`conv_<requestId>`) and a booking conversation (`conv_<bookingId>`), and
 * archiving only one of them left the other visible in participants' lists.
 * Idempotent: already-archived conversations are untouched. Returns
 * "archived" | "deferred" | "already" | "none" aggregated over all matches
 * (deferred wins over archived so callers know a dispute still holds it).
 */
export async function archiveConversationForCompletion(
  tx: ChatTx,
  input: ArchiveConversationInput,
): Promise<"archived" | "deferred" | "already" | "none"> {
  const rows = await tx.execute(sql`
    SELECT c.id, c.archived_at
      FROM public.conversations c
     WHERE (c.request_id = ${input.requestId ?? null}::text AND ${input.requestId ?? null}::text IS NOT NULL)
        OR (c.booking_id = ${input.bookingId ?? null}::text AND ${input.bookingId ?? null}::text IS NOT NULL)`);
  const matches = rows.rows as Array<{ id: string; archived_at: string | null }>;
  if (!matches.length) return "none";

  const pending = await hasOpenDisputeForRequest(tx, input.requestId);
  const live = matches.filter((row) => !row.archived_at);
  if (!live.length) return "already";

  if (pending) {
    await tx.execute(sql`
      UPDATE public.conversations
         SET archive_meta = ${META(true, input)}::jsonb, updated_at = now()
       WHERE archived_at IS NULL
         AND ((request_id = ${input.requestId ?? null}::text AND ${input.requestId ?? null}::text IS NOT NULL)
           OR (booking_id = ${input.bookingId ?? null}::text AND ${input.bookingId ?? null}::text IS NOT NULL))`);
    return "deferred";
  }

  await tx.execute(sql`
    UPDATE public.conversations
       SET status = 'archived', archived_at = now(),
           archive_meta = ${META(false, input)}::jsonb, updated_at = now()
     WHERE archived_at IS NULL
       AND ((request_id = ${input.requestId ?? null}::text AND ${input.requestId ?? null}::text IS NOT NULL)
         OR (booking_id = ${input.bookingId ?? null}::text AND ${input.bookingId ?? null}::text IS NOT NULL))`);
  return "archived";
}

/**
 * Completes a deferred archive once no dispute remains open. Called lazily
 * from participant read paths and eagerly by the dispute-decision hook.
 * Safe to call for any conversation id; no-ops unless pendingArchive is set
 * and every linked dispute is closed.
 */
export async function maybeArchivePendingConversation(
  tx: ChatTx,
  conversationId: string,
): Promise<boolean> {
  const rows = await tx.execute(sql`
    SELECT c.request_id, c.booking_id, c.archived_at,
           c.archive_meta->>'reason' AS reason,
           c.archive_meta->>'contractId' AS contract_id
      FROM public.conversations c
     WHERE c.id = ${conversationId}
     LIMIT 1`);
  const row = rows.rows[0] as {
    request_id: string | null;
    booking_id: string | null;
    archived_at: string | null;
    reason: string | null;
    contract_id: string | null;
  } | undefined;
  if (!row || row.archived_at) return false;

  const pending = await tx.execute(sql`
    SELECT 1 FROM public.conversations c
     WHERE c.id = ${conversationId}
       AND c.archived_at IS NULL
       AND coalesce((c.archive_meta->>'pendingArchive')::boolean, false)
     LIMIT 1`);
  if (!pending.rows.length) return false;
  if (await hasOpenDisputeForRequest(tx, row.request_id)) return false;

  await tx.execute(sql`
    UPDATE public.conversations
       SET status = 'archived', archived_at = now(),
           archive_meta = ${META(false, {
             requestId: row.request_id,
             bookingId: row.booking_id,
             contractId: row.contract_id,
             reason: row.reason ?? "project_finalized",
           })}::jsonb,
           updated_at = now()
     WHERE id = ${conversationId} AND archived_at IS NULL`);
  return true;
}

/** Minimal structural connection (db pool or transaction) for raw SQL. */
export interface ChatSqlConnection {
  execute: (query: ReturnType<typeof sql>) => Promise<{ rows: unknown[] }>;
}

/**
 * Participant-read gate with lazy deferred-archive completion.
 *
 * Participant reads must not silently serve a conversation whose project
 * finalized while a dispute was open. This helper (run inside the caller's
 * transaction, row-locked) first establishes RELATIONAL membership with raw
 * SQL — deliberately bypassing the conversations SELECT policy, which would
 * hide the row — then completes a pending archive when no dispute remains
 * open, and finally reports:
 *   "ok"        — participant (or staff reader) may proceed with the read;
 *   "archived"  — the conversation is (now) archived: hide it (404);
 *   "not_found" — no such conversation or the caller is not a participant.
 * Staff readers keep access (support/dispute review) and never trigger the
 * participant 404; their access is separately permission-gated + audited at
 * the admin endpoints.
 */
export async function gateParticipantConversationRead(
  conn: ChatSqlConnection,
  conversationId: string,
  callerUserId: string,
  callerRole: string,
): Promise<"ok" | "archived" | "not_found"> {
  const rows = await conn.execute(sql`
    SELECT c.id, c.archived_at, c.archive_meta, c.request_id
      FROM public.conversations c
      LEFT JOIN public.specialist_profiles sp ON sp.id = c.specialist_id
     WHERE c.id = ${conversationId}
       AND (c.customer_id = ${callerUserId} OR sp.user_id = ${callerUserId})
     FOR UPDATE OF c`);
  const row = rows.rows[0] as {
    id: string;
    archived_at: string | null;
    archive_meta: { pendingArchive?: boolean } | null;
    request_id: string | null;
  } | undefined;
  const isStaff = ["support_agent", "admin", "super_admin"].includes(callerRole);
  if (!row) {
    // Staff may read any conversation by id (RLS staff-reader path); a
    // non-participant staff caller still gets the generic not_found here so
    // this gate never becomes an existence oracle for participants.
    return "not_found";
  }
  if (row.archived_at) return isStaff ? "ok" : "archived";

  if (row.archive_meta?.pendingArchive && !isStaff) {
    // Reuse the deferred-archive completer on this same connection.
    const done = await maybeArchivePendingConversation(
      conn as unknown as ChatTx,
      conversationId,
    );
    if (done) return "archived";
  }
  return "ok";
}
