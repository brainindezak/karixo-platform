import { createHash } from "node:crypto";
import { db } from "@/db";
import { paymentWebhookReceipts } from "@/db/schema";

/** Claims a provider event exactly once. Signature validation remains provider-specific. */
export async function claimWebhookEvent(input: { provider: string; providerEventId: string; rawPayload: string }): Promise<{ claimed: boolean; payloadHash: string }> {
  if (!input.provider || !input.providerEventId || input.providerEventId.length > 255) throw new Error("INVALID_WEBHOOK_ID");
  const payloadHash = createHash("sha256").update(input.rawPayload, "utf8").digest("hex");
  const inserted = await db.insert(paymentWebhookReceipts).values({ provider: input.provider, providerEventId: input.providerEventId, payloadHash, status: "received" }).onConflictDoNothing().returning({ id: paymentWebhookReceipts.id });
  return { claimed: inserted.length === 1, payloadHash };
}
