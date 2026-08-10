// ─── KARIXO SERVER-SIDE SESSION HELPER ─────────────────────────────────────
// Derives the caller identity from the app's session token
// (karixo_token_{userId}_{ts}) exactly like /api/auth/session does.
//
// This is the mock seam for a real auth architecture: in production this
// would verify a signed JWT/session cookie. Every mutation endpoint must
// derive identity from THIS helper and never trust identity fields sent by
// the client.
//
// NOTE (honest limitation): the token itself is client-constructible in the
// current mock layer. These checks enforce the API's ownership/trust model
// so a client cannot spoof identity via request BODY fields; full token
// integrity requires the real auth architecture (see M4 report — deferred).

import { NextRequest } from "next/server";
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";

export interface Caller {
  id: string;
  role: string;
}

export function getCaller(req: NextRequest): Caller | null {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.replace("Bearer ", "");

  if (!token || !token.startsWith("karixo_token_")) return null;

  // Token format: karixo_token_{userId}_{timestamp}. User ids may contain
  // underscores (e.g. usr_client_1), so parse via prefix + last separator
  // rather than split("_") — split() would truncate the id to "usr".
  const rest = token.slice("karixo_token_".length);
  const lastSep = rest.lastIndexOf("_");
  const userId = lastSep > 0 ? rest.slice(0, lastSep) : rest;
  if (!userId) return null;

  const account = TEST_ACCOUNTS.find((a) => a.id === userId);
  // Mirrors /api/auth/session: unknown ids default to the client role.
  return { id: userId, role: account?.role ?? "client" };
}
