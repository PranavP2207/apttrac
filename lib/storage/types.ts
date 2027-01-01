import "server-only";

export type AllowedUploadExtension =
  | "pdf"
  | "docx"
  | "txt"
  | "png"
  | "jpg"
  | "jpeg"
  | "webp";

export type StoredFile = {
  storageKey: string;
  sizeBytes: number;
  sha256: string;
};

export interface StorageAdapter {
  saveBuffer(
    buffer: Buffer,
    ext: AllowedUploadExtension,
  ): Promise<StoredFile>;
  readFile(storageKey: string): Promise<Buffer>;
  deleteFile(storageKey: string): Promise<void>;
}
