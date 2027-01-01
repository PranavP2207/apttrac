import "server-only";
import { blobStorage } from "./blob";
import { localStorage } from "./local";
import type { AllowedUploadExtension, StorageAdapter, StoredFile } from "./types";

export const useBlobStorage = Boolean(
  process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID,
);

export const storage: StorageAdapter = useBlobStorage
  ? blobStorage
  : localStorage;

export function saveBuffer(
  buffer: Buffer,
  ext: AllowedUploadExtension,
): Promise<StoredFile> {
  return storage.saveBuffer(buffer, ext);
}

export function readFile(storageKey: string): Promise<Buffer> {
  return storage.readFile(storageKey);
}

export function deleteFile(storageKey: string): Promise<void> {
  return storage.deleteFile(storageKey);
}
