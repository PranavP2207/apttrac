import "server-only";
import JSZip from "jszip";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { DomainError } from "@/lib/errors";
import type { ResumeExtension } from "./validation";

export type ResumeParseResult = {
  status: "PARSED" | "FAILED";
  extractedText: string | null;
  error: string | null;
};

const MIN_EXTRACTED_CHARS = 5;

const PDF_NO_TEXT_ERROR =
  "Text could not be extracted from this PDF. The original file is still available to download.";
const DOCX_NO_TEXT_ERROR =
  "Text could not be extracted from this DOCX document. The original file is still available to download.";

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function countNonWhitespace(value: string): number {
  return value.replace(/\s+/g, "").length;
}

export async function assertValidDocxArchive(buffer: Buffer): Promise<void> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new DomainError(400, "This file is not a valid DOCX document.");
  }
  const documentXml = zip.file("word/document.xml");
  if (!documentXml) {
    throw new DomainError(
      400,
      "This file is not a valid DOCX document (missing word/document.xml).",
    );
  }
}

async function parsePdf(buffer: Buffer): Promise<ResumeParseResult> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
  try {
    // Copy into a plain Uint8Array because pdfjs may detach the passed buffer.
    const data = new Uint8Array(buffer);
    pdf = await getDocumentProxy(data, { verbosity: 0 });
    const { text } = await extractText(pdf, { mergePages: true });
    const normalized = normalizeExtractedText(
      Array.isArray(text) ? text.join(" ") : text,
    );
    if (countNonWhitespace(normalized) < MIN_EXTRACTED_CHARS) {
      return {
        status: "FAILED",
        extractedText: null,
        error: PDF_NO_TEXT_ERROR,
      };
    }
    return {
      status: "PARSED",
      extractedText: normalized,
      error: null,
    };
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Unexpected parser error";
    return {
      status: "FAILED",
      extractedText: null,
      error: `${PDF_NO_TEXT_ERROR} (${message.slice(0, 120)})`,
    };
  } finally {
    if (pdf) {
      await pdf.cleanup().catch(() => undefined);
    }
  }
}

async function parseDocx(buffer: Buffer): Promise<ResumeParseResult> {
  try {
    await assertValidDocxArchive(buffer);
    const { value } = await mammoth.extractRawText({ buffer });
    const normalized = normalizeExtractedText(value ?? "");
    if (countNonWhitespace(normalized) < MIN_EXTRACTED_CHARS) {
      return {
        status: "FAILED",
        extractedText: null,
        error: DOCX_NO_TEXT_ERROR,
      };
    }
    return {
      status: "PARSED",
      extractedText: normalized,
      error: null,
    };
  } catch (error) {
    if (error instanceof DomainError) {
      return {
        status: "FAILED",
        extractedText: null,
        error: error.message,
      };
    }
    const message =
      error instanceof Error && error.message
        ? error.message
        : "Unexpected parser error";
    return {
      status: "FAILED",
      extractedText: null,
      error: `${DOCX_NO_TEXT_ERROR} (${message.slice(0, 120)})`,
    };
  }
}

export async function parseResumeBuffer(
  buffer: Buffer,
  ext: ResumeExtension,
): Promise<ResumeParseResult> {
  return ext === "pdf" ? parsePdf(buffer) : parseDocx(buffer);
}
