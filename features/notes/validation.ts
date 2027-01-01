import { z } from "zod";
import { DomainError } from "@/lib/errors";

export const NOTE_ALLOWED_EXTENSIONS = [
  "pdf",
  "docx",
  "txt",
  "png",
  "jpg",
  "jpeg",
  "webp",
] as const;

export type NoteExtension = (typeof NOTE_ALLOWED_EXTENSIONS)[number];

export const MAX_NOTE_ATTACHMENTS = 5;
export const MAX_NOTE_FILE_BYTES = 5 * 1024 * 1024;

export const NOTE_MIME_BY_EXT: Record<NoteExtension, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const; // PK\x03\x04
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;
const RIFF_MAGIC = [0x52, 0x49, 0x46, 0x46] as const; // RIFF
const WEBP_MAGIC = [0x57, 0x45, 0x42, 0x50] as const; // WEBP
const EXE_MAGIC = [0x4d, 0x5a] as const; // MZ
const ELF_MAGIC = [0x7f, 0x45, 0x4c, 0x46] as const; // \x7fELF

const DISALLOWED_TEXT_PREFIX = /^(?:<!doctype|<html|<svg|<script|<\?xml)\b/i;

export const noteJsonSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, "Enter a note.")
      .max(5000, "Notes must be 5,000 characters or fewer."),
    applicationId: z
      .string()
      .trim()
      .max(100)
      .nullish()
      .transform((value) => (value ? value : undefined)),
    mentionedUserIds: z
      .array(z.string().trim().min(1).max(100))
      .max(25, "You can mention up to 25 people per note.")
      .default([]),
  })
  .strict();

export type NoteJsonInput = z.infer<typeof noteJsonSchema>;

function startsWithBytes(
  buffer: Uint8Array,
  magic: readonly number[],
  offset = 0,
): boolean {
  if (buffer.byteLength < offset + magic.length) return false;
  for (let i = 0; i < magic.length; i += 1) {
    if (buffer[offset + i] !== magic[i]) return false;
  }
  return true;
}

export function extractNoteExtension(fileName: string): NoteExtension | null {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const dotIndex = base.lastIndexOf(".");
  if (dotIndex <= 0) return null;
  const ext = base.slice(dotIndex + 1).toLowerCase();
  if ((NOTE_ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return ext as NoteExtension;
  }
  return null;
}

export function sanitizeNoteFileName(
  name: string,
  fallbackExt: NoteExtension = "txt",
): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\x00-\x1f\x7f"';<>\\/:|?*]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return `attachment.${fallbackExt}`;
  }

  const maxLen = 120;
  if (cleaned.length <= maxLen) return cleaned;

  const dotIndex = cleaned.lastIndexOf(".");
  if (dotIndex > 0 && cleaned.length - dotIndex <= 8) {
    const ext = cleaned.slice(dotIndex);
    const stem = cleaned.slice(0, maxLen - ext.length).trim();
    return `${stem || "attachment"}${ext}`;
  }
  return cleaned.slice(0, maxLen).trim();
}

function isSafeUtf8Text(buffer: Uint8Array): boolean {
  if (buffer.byteLength === 0) return false;
  if (
    startsWithBytes(buffer, EXE_MAGIC) ||
    startsWithBytes(buffer, ELF_MAGIC)
  ) {
    return false;
  }
  for (let i = 0; i < buffer.byteLength; i += 1) {
    if (buffer[i] === 0x00) return false;
  }
  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return false;
  }
  const normalized = decoded.replace(/^\uFEFF/, "").trimStart();
  if (DISALLOWED_TEXT_PREFIX.test(normalized)) {
    return false;
  }
  return true;
}

function hasValidNoteMagic(buffer: Uint8Array, ext: NoteExtension): boolean {
  switch (ext) {
    case "pdf":
      return startsWithBytes(buffer, PDF_MAGIC);
    case "docx":
      return startsWithBytes(buffer, ZIP_MAGIC);
    case "png":
      return startsWithBytes(buffer, PNG_MAGIC);
    case "jpg":
    case "jpeg":
      return startsWithBytes(buffer, JPEG_MAGIC);
    case "webp":
      return (
        buffer.byteLength >= 12 &&
        startsWithBytes(buffer, RIFF_MAGIC, 0) &&
        startsWithBytes(buffer, WEBP_MAGIC, 8)
      );
    case "txt":
      return isSafeUtf8Text(buffer);
  }
}

export function validateNoteFile(
  fileName: string,
  buffer: Buffer,
): { ext: NoteExtension; mimeType: string; originalName: string } {
  const ext = extractNoteExtension(fileName);
  if (!ext) {
    throw new DomainError(
      400,
      "Supported note attachments are PDF, DOCX, TXT, PNG, JPG, JPEG, and WebP.",
    );
  }
  if (buffer.byteLength === 0) {
    throw new DomainError(400, "The uploaded file is empty.");
  }
  if (buffer.byteLength > MAX_NOTE_FILE_BYTES) {
    throw new DomainError(400, "Note attachments must be 5 MB or smaller.");
  }
  if (!hasValidNoteMagic(buffer, ext)) {
    throw new DomainError(
      400,
      ext === "txt"
        ? "Text attachments must be valid UTF-8 plain text (HTML, SVG, XML, and executables are not allowed)."
        : `This file is not a valid ${ext.toUpperCase()} attachment.`,
    );
  }
  return {
    ext,
    mimeType: NOTE_MIME_BY_EXT[ext],
    originalName: sanitizeNoteFileName(fileName, ext),
  };
}
