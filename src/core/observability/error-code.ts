// Driver errors (including nested Drizzle errors) can contain bound SQL values.
// Only emit a known transport code or a five-character PostgreSQL SQLSTATE.
const TRANSPORT_CODES = new Set([
  "ECONNREFUSED", "ECONNRESET", "ENETUNREACH", "EHOSTUNREACH", "ETIMEDOUT",
  "EPIPE", "ENOTFOUND", "EAI_AGAIN", "CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID",
  "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
]);

export function safeServiceErrorCode(error: unknown): string {
  let current = error;
  for (let depth = 0; depth < 3 && typeof current === "object" && current !== null; depth++) {
    const { code, cause } = current as { code?: unknown; cause?: unknown };
    if (typeof code === "string" && (TRANSPORT_CODES.has(code) || /^[A-Z0-9]{5}$/.test(code))) return code;
    current = cause;
  }
  return "unavailable";
}

const SQLSTATE_PATTERN = /^[A-Z0-9]{5}$/;
// Double-quoted spans in PostgreSQL messages are either identifiers
// (column/function names — safe and diagnostically valuable) or offending
// VALUES (e.g. invalid uuid input). Keep short bare identifiers; redact
// anything value-shaped (contains a digit/dash, or is long).
function redactQuotedValues(text: string): string {
  return text
    .replace(/"([^"\n]*)"/g, (whole, inner: string) =>
      /^[a-z_][a-z0-9_]*$/.test(inner) && inner.length <= 40 ? whole : '"…"')
    .replace(/'[^'\n]*'/g, "'…'");
}

/**
 * Extracts { sqlstate, detail } from a (possibly Drizzle-wrapped) database
 * error for structured logging. Walks the cause chain to the node carrying a
 * real SQLSTATE and uses THAT node's message — never the wrapper's, whose
 * text embeds the SQL statement and bound parameters. Quoted values are
 * redacted and the result truncated; messages mentioning credentials are
 * dropped entirely. Returns sqlstate "unavailable" + empty detail when no
 * coded database error is present.
 */
export function safeDbErrorDetail(error: unknown): { sqlstate: string; detail: string } {
  const sqlstate = safeServiceErrorCode(error);
  let current = error;
  for (let depth = 0; depth < 4 && typeof current === "object" && current !== null; depth++) {
    const { code, message, cause } = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (typeof code === "string" && SQLSTATE_PATTERN.test(code) && typeof message === "string" && message) {
      const firstLine = message.split("\n")[0] ?? "";
      if (/password|secret|token|credential/i.test(firstLine)) return { sqlstate, detail: "" };
      return { sqlstate, detail: redactQuotedValues(firstLine).slice(0, 160) };
    }
    current = cause;
  }
  return { sqlstate, detail: "" };
}
