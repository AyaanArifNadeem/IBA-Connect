import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { badRequest, forbidden, notFound } from "@/lib/api/errors";
import { db } from "@/lib/db";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ALLOWED_FILE_TYPES_TEXT, FILE_MAX_BYTES, cleanFileName, detectFile, kindFromName } from "@/lib/storage/file-check";
import { GROUP_FILE_BUCKET, createDownloadLink, createUploadTarget, readObject, removeObject } from "@/lib/storage/group-files";

export const FILE_NOT_FOUND = "This file could not be found.";

export const startUploadSchema = z.object({
  name: z.string().trim().min(1, "Choose a file").max(300, "The file name is too long"),
  size: z.number({ error: "Choose a file" }).int().min(1, "The file is empty").max(FILE_MAX_BYTES, "Files can be at most 25 MB"),
});

/**
 * Step 1 of an upload (US6.1): check the name and size, remember the file, and hand the browser a
 * one-time token to upload straight to storage (files are too big to pass through the server).
 * The file is not listed until step 2 has checked its real content.
 */
export async function startUpload(groupId: string, uploaderId: string, input: z.infer<typeof startUploadSchema>) {
  await enforceRateLimit({
    key: `groups:upload:${uploaderId}`,
    limit: 30,
    windowMs: 60 * 60 * 1000,
    message: "You have uploaded a lot of files. Please try again later.",
    userId: uploaderId,
  });
  const name = cleanFileName(input.name);
  const kind = kindFromName(name);
  if (!name || !kind) throw badRequest(`Files must be ${ALLOWED_FILE_TYPES_TEXT}.`);

  const id = randomUUID();
  const storagePath = `${groupId}/${id}.${kind.ext}`;
  await db.groupFile.create({
    data: { id, groupId, uploaderId, name, mimeType: kind.mime, sizeBytes: input.size, storagePath },
  });
  const { token } = await createUploadTarget(storagePath);
  return { id, bucket: GROUP_FILE_BUCKET, path: storagePath, token, contentType: kind.mime };
}

/**
 * Step 2: read the uploaded bytes and check them. The type comes from the content, not from the
 * name, and must match what the name claimed. A bad file is deleted from storage at once.
 */
export async function completeUpload(groupId: string, uploaderId: string, fileId: string) {
  const file = await db.groupFile.findFirst({ where: { id: fileId, groupId, uploaderId, readyAt: null, deletedAt: null } });
  if (!file) throw notFound(FILE_NOT_FOUND);

  const refuse = async (message: string): Promise<never> => {
    await removeObject(file.storagePath);
    await db.groupFile.delete({ where: { id: file.id } });
    throw badRequest(message);
  };

  const bytes = await readObject(file.storagePath);
  if (!bytes) {
    await db.groupFile.delete({ where: { id: file.id } });
    throw badRequest("The upload did not finish. Please try again.");
  }
  if (bytes.length === 0 || bytes.length > FILE_MAX_BYTES) return refuse("Files must not be empty and can be at most 25 MB.");
  const real = detectFile(bytes);
  if (!real || real.mime !== file.mimeType) {
    return refuse(`This file is not a real ${kindFromName(file.name)?.ext.toUpperCase() ?? "allowed"} file. Files must be ${ALLOWED_FILE_TYPES_TEXT}.`);
  }
  const ready = await db.groupFile.update({ where: { id: file.id }, data: { readyAt: new Date(), sizeBytes: bytes.length } });
  return toView(ready, null, uploaderId, false);
}

type FileRow = { id: string; name: string; mimeType: string; sizeBytes: number; createdAt: Date; uploaderId: string };

function toView(row: FileRow, uploaderName: string | null, viewerId: string, isAdmin: boolean) {
  return {
    id: row.id,
    name: row.name,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
    uploadedBy: uploaderName,
    canDelete: isAdmin || row.uploaderId === viewerId,
    mine: row.uploaderId === viewerId,
  };
}

/** The group's files, newest first. Call only after the membership check (US6.2). */
export async function listFiles(groupId: string, viewerId: string, isAdmin: boolean) {
  const rows = await db.groupFile.findMany({
    where: { groupId, readyAt: { not: null }, deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, mimeType: true, sizeBytes: true, createdAt: true, uploaderId: true, uploader: { select: { name: true, deletedAt: true } } },
  });
  return rows.map((r) => toView(r, r.uploader.deletedAt ? "Deleted member" : r.uploader.name, viewerId, isAdmin));
}

async function findReadyFile(groupId: string, fileId: string) {
  if (!z.uuid().safeParse(fileId).success) throw notFound(FILE_NOT_FOUND);
  // Scoped to the group in the URL, so a file of another group is "not found" here
  const file = await db.groupFile.findFirst({ where: { id: fileId, groupId, readyAt: { not: null }, deletedAt: null } });
  if (!file) throw notFound(FILE_NOT_FOUND);
  return file;
}

/** A short-lived signed link to download one file (US6.3). */
export async function downloadLink(groupId: string, fileId: string) {
  const file = await findReadyFile(groupId, fileId);
  return { url: await createDownloadLink(file.storagePath, file.name), expiresInSeconds: 60 };
}

/** The uploader or the group admin deletes a file (soft delete, US6.4). */
export async function deleteFile(groupId: string, fileId: string, viewerId: string, isAdmin: boolean) {
  const file = await findReadyFile(groupId, fileId);
  if (!isAdmin && file.uploaderId !== viewerId) throw forbidden("Only the person who uploaded this file or the group admin can delete it.");
  await db.groupFile.update({ where: { id: file.id }, data: { deletedAt: new Date() } });
}
