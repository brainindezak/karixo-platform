import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { storedFiles } from "@/db/schema";
import { isStaffRole } from "@/core/security/accountStatus";
import { bucketForFolder, type StorageBucket } from "@/services/storage/storage-provider";

export const PRIVATE_FOLDERS = new Set([
  "verification",
  "documents",
  "document",
  "files",
]);

export function isPrivateFolder(folder: string): boolean {
  return PRIVATE_FOLDERS.has(folder.trim().toLowerCase());
}

export function randomObjectKey(folder: string, ext: string): string {
  const token = randomBytes(16).toString("hex");
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
  return `${folder}/${token}.${safeExt}`;
}

export function accessUrlForFile(id: string): string {
  return `/api/files/${id}`;
}

export async function recordStoredFile(input: {
  ownerUserId: string;
  bucket: StorageBucket | string;
  objectKey: string;
  folder: string;
  contentType: string;
  byteSize: number;
  visibility: "public" | "private";
}): Promise<{ id: string }> {
  const [row] = await db
    .insert(storedFiles)
    .values({
      ownerUserId: input.ownerUserId,
      bucket: String(input.bucket),
      objectKey: input.objectKey,
      folder: input.folder,
      contentType: input.contentType,
      byteSize: input.byteSize,
      visibility: input.visibility,
    })
    .returning({ id: storedFiles.id });
  return { id: row.id };
}

export async function authorizeStoredFile(
  fileId: string,
  caller: { id: string; role: string }
): Promise<typeof storedFiles.$inferSelect | null> {
  const [file] = await db.select().from(storedFiles).where(eq(storedFiles.id, fileId)).limit(1);
  if (!file) return null;
  if (file.visibility === "public") return file;
  if (file.ownerUserId === caller.id) return file;
  if (isStaffRole(caller.role)) return file;
  return null;
}

const FILE_ACCESS_PATH = /^\/api\/files\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

/**
 * KYC / verification documents may only reference a private object the
 * caller already uploaded. Public https:// URLs and other users' files
 * are rejected so a specialist cannot persist a publicly reachable KYC image.
 */
export async function resolveOwnedPrivateDocumentUrl(
  fileUrl: string,
  ownerUserId: string
): Promise<string | null> {
  const match = FILE_ACCESS_PATH.exec(fileUrl.trim());
  if (!match) return null;
  const [file] = await db.select().from(storedFiles).where(eq(storedFiles.id, match[1])).limit(1);
  if (!file) return null;
  if (file.ownerUserId !== ownerUserId) return null;
  if (file.visibility !== "private" && !isPrivateFolder(file.folder)) return null;
  return accessUrlForFile(file.id);
}

export { bucketForFolder };
