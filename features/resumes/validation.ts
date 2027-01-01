import { z } from "zod";
import { DomainError } from "@/lib/errors";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const ALLOWED_RESUME_EXTENSIONS = [".pdf", ".docx"] as const;

export type ResumeExtension = "pdf" | "docx";

export const RESUME_MIME_BY_EXT: Record<ResumeExtension, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // PK\x03\x04

export const uploadMetaSchema = z.object({
  candidateId: z.string().trim().min(1, "Select a candidate.").max(100),
  applicationId: z.string().trim().min(1).max(100).optional(),
});

export function extractResumeExtension(
  fileName: string,
): ResumeExtension | null {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const dotIndex = base.lastIndexOf(".");
  if (dotIndex <= 0) return null;
  const ext = base.slice(dotIndex + 1).toLowerCase();
  if (ext === "pdf" || ext === "docx") return ext;
  return null;
}

export function hasValidMagicSignature(
  buffer: Buffer,
  ext: ResumeExtension,
): boolean {
  if (ext === "pdf") {
    return (
      buffer.byteLength >= PDF_MAGIC.byteLength &&
      buffer.subarray(0, PDF_MAGIC.byteLength).equals(PDF_MAGIC)
    );
  }
  return (
    buffer.byteLength >= ZIP_MAGIC.byteLength &&
    buffer.subarray(0, ZIP_MAGIC.byteLength).equals(ZIP_MAGIC)
  );
}

export function sanitizeDownloadName(
  name: string,
  fallbackExt: ResumeExtension = "pdf",
): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\x00-\x1f\x7f"';<>\\/:|?*]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return `resume.${fallbackExt}`;
  }

  const maxLen = 120;
  if (cleaned.length <= maxLen) return cleaned;

  const dotIndex = cleaned.lastIndexOf(".");
  if (dotIndex > 0 && cleaned.length - dotIndex <= 8) {
    const ext = cleaned.slice(dotIndex);
    const stem = cleaned.slice(0, maxLen - ext.length).trim();
    return `${stem || "resume"}${ext}`;
  }
  return cleaned.slice(0, maxLen).trim();
}

export function validateResumeFileBasics(
  fileName: string,
  buffer: Buffer,
): { ext: ResumeExtension; mimeType: string; originalName: string } {
  const ext = extractResumeExtension(fileName);
  if (!ext) {
    throw new DomainError(400, "Only PDF and DOCX resume files are supported.");
  }
  if (buffer.byteLength === 0) {
    throw new DomainError(400, "The uploaded file is empty.");
  }
  if (buffer.byteLength > MAX_RESUME_BYTES) {
    throw new DomainError(400, "Resume files must be 5 MB or smaller.");
  }
  if (!hasValidMagicSignature(buffer, ext)) {
    throw new DomainError(
      400,
      ext === "pdf"
        ? "This file is not a valid PDF document."
        : "This file is not a valid DOCX document.",
    );
  }
  return {
    ext,
    mimeType: RESUME_MIME_BY_EXT[ext],
    originalName: sanitizeDownloadName(fileName, ext),
  };
}
