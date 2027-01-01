import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { del, get, put } from "@vercel/blob";
import { DomainError } from "@/lib/errors";
import type { AllowedUploadExtension, StorageAdapter, StoredFile } from "./types";

const SAFE_BLOB_KEY =
  /^(?:uploads\/)?[a-zA-Z0-9][a-zA-Z0-9._-]*\.(pdf|docx|txt|png|jpg|jpeg|webp)$/;

const CONTENT_TYPE_BY_EXT: Record<AllowedUploadExtension, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

function assertSafeBlobKey(storageKey: string): string {
  if (
    !storageKey ||
    storageKey.includes("..") ||
    storageKey.includes("\\") ||
    storageKey.includes("\0") ||
    !SAFE_BLOB_KEY.test(storageKey)
  ) {
    throw new Error("Invalid storage key.");
  }
  return storageKey;
}

export async function saveBuffer(
  buffer: Buffer,
  ext: AllowedUploadExtension,
): Promise<StoredFile> {
  if (!(ext in CONTENT_TYPE_BY_EXT)) {
    throw new Error("Unsupported file extension.");
  }
  const storageKey = `uploads/${randomUUID()}.${ext}`;
  const sha256 = createHash("sha256").update(buffer).digest("hex");

  await put(storageKey, buffer, {
    access: "private",
    addRandomSuffix: false,
    contentType: CONTENT_TYPE_BY_EXT[ext],
  });

  return { storageKey, sizeBytes: buffer.byteLength, sha256 };
}

export async function readFile(storageKey: string): Promise<Buffer> {
  const key = assertSafeBlobKey(storageKey);
  const result = await get(key, { access: "private" });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new DomainError(404, "File not found.");
  }
  return Buffer.from(await new Response(result.stream).arrayBuffer());
}

export async function deleteFile(storageKey: string): Promise<void> {
  const key = assertSafeBlobKey(storageKey);
  try {
    await del(key);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/not found|404/i.test(message)) return;
    throw error;
  }
}

export const blobStorage: StorageAdapter = {
  saveBuffer,
  readFile,
  deleteFile,
};
