import "server-only";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  readFile as fsReadFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import type {
  AllowedUploadExtension,
  StorageAdapter,
  StoredFile,
} from "./types";

const SAFE_STORAGE_KEY =
  /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.(pdf|docx|txt|png|jpg|jpeg|webp)$/;
const ALLOWED_EXTENSIONS = new Set<AllowedUploadExtension>([
  "pdf",
  "docx",
  "txt",
  "png",
  "jpg",
  "jpeg",
  "webp",
]);

export function getUploadRoot(): string {
  return path.resolve(
    process.env.UPLOAD_DIR || path.join(process.cwd(), "storage", "uploads"),
  );
}

function assertInsideRoot(root: string, targetPath: string): string {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(targetPath);
  const relative = path.relative(resolvedRoot, resolvedTarget);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(
      "Resolved storage path escapes the configured upload directory.",
    );
  }
  return resolvedTarget;
}

function resolveKeyPath(storageKey: string): string {
  if (
    !storageKey ||
    storageKey.includes("..") ||
    storageKey.includes("/") ||
    storageKey.includes("\\") ||
    storageKey.includes("\0") ||
    !SAFE_STORAGE_KEY.test(storageKey)
  ) {
    throw new Error("Invalid storage key.");
  }
  const root = getUploadRoot();
  return assertInsideRoot(root, path.join(root, storageKey));
}

export async function saveBuffer(
  buffer: Buffer,
  ext: AllowedUploadExtension,
): Promise<StoredFile> {
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error("Unsupported file extension.");
  }
  const root = getUploadRoot();
  const tmpDir = assertInsideRoot(root, path.join(root, ".tmp"));
  await mkdir(tmpDir, { recursive: true });

  const storageKey = `${randomUUID()}.${ext}`;
  const tmpPath = assertInsideRoot(
    root,
    path.join(tmpDir, `${randomUUID()}.tmp`),
  );
  const finalPath = assertInsideRoot(root, path.join(root, storageKey));
  const sha256 = createHash("sha256").update(buffer).digest("hex");

  try {
    await writeFile(tmpPath, buffer, { flag: "wx", mode: 0o600 });
    await rename(tmpPath, finalPath);
    return { storageKey, sizeBytes: buffer.byteLength, sha256 };
  } catch (error) {
    await unlink(tmpPath).catch(() => undefined);
    throw error;
  }
}

export async function readFile(storageKey: string): Promise<Buffer> {
  const filePath = resolveKeyPath(storageKey);
  return fsReadFile(filePath);
}

export async function deleteFile(storageKey: string): Promise<void> {
  const filePath = resolveKeyPath(storageKey);
  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
}

export const localStorage: StorageAdapter = {
  saveBuffer,
  readFile,
  deleteFile,
};
