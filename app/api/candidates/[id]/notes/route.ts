import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { assertRole } from "@/lib/auth/permissions";
import { AccessError, requireUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { DomainError } from "@/lib/errors";
import { createCandidateNote } from "@/features/notes/service";
import {
  MAX_NOTE_ATTACHMENTS,
  MAX_NOTE_FILE_BYTES,
  noteJsonSchema,
} from "@/features/notes/validation";

const MAX_JSON_BYTES = 100_000;
const MAX_MULTIPART_BYTES =
  MAX_NOTE_ATTACHMENTS * MAX_NOTE_FILE_BYTES + 2 * 1024 * 1024;

function parseMentionedUserIdsField(raw: FormDataEntryValue | null): string[] {
  if (raw === null) return [];
  if (typeof raw !== "string") {
    throw new DomainError(400, "Invalid mentioned users format.");
  }
  const trimmed = raw.trim();
  if (!trimmed) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new DomainError(400, "Mentioned users must be a JSON string array.");
  }
  if (
    !Array.isArray(parsed) ||
    !parsed.every((item) => typeof item === "string")
  ) {
    throw new DomainError(400, "Mentioned users must be a JSON string array.");
  }
  return parsed;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    assertRole(user, ["ADMIN", "RECRUITER", "HIRING_MANAGER"]);

    if (request.headers.get("origin") !== new URL(env.NEXTAUTH_URL).origin) {
      throw new AccessError(403, "Open this action in AptTraC and try again.");
    }

    const { id: candidateId } = await context.params;
    const contentType = (
      request.headers.get("content-type") ?? ""
    ).toLowerCase();
    const contentLength = Number(request.headers.get("content-length") || 0);

    if (contentType.includes("application/json")) {
      if (contentLength > MAX_JSON_BYTES) {
        throw new DomainError(400, "This request is too large.");
      }
      let data: unknown;
      try {
        data = await request.json();
      } catch {
        throw new DomainError(400, "Invalid JSON request.");
      }
      const parsed = noteJsonSchema.parse(data);
      const created = await createCandidateNote(
        candidateId,
        {
          body: parsed.body,
          applicationId: parsed.applicationId,
          mentionedUserIds: parsed.mentionedUserIds,
        },
        user,
      );
      return NextResponse.json(created, { status: 201 });
    }

    if (contentType.includes("multipart/form-data")) {
      if (contentLength > MAX_MULTIPART_BYTES) {
        throw new DomainError(
          400,
          "Attachments must be 5 MB or smaller (up to 5 files).",
        );
      }

      const formData = await request.formData();
      const bodyEntry = formData.get("body");
      const applicationIdEntry = formData.get("applicationId");
      const mentionedUserIds = parseMentionedUserIdsField(
        formData.get("mentionedUserIds"),
      );
      const rawFiles = formData.getAll("files");

      if (typeof bodyEntry !== "string") {
        throw new DomainError(400, "Enter a note.");
      }
      if (rawFiles.length > MAX_NOTE_ATTACHMENTS) {
        throw new DomainError(
          400,
          `You can attach up to ${MAX_NOTE_ATTACHMENTS} files per note.`,
        );
      }

      const files: Array<{ fileName: string; buffer: Buffer }> = [];
      for (const entry of rawFiles) {
        if (!(entry instanceof File)) {
          throw new DomainError(400, "Invalid attachment upload.");
        }
        if (entry.size > MAX_NOTE_FILE_BYTES) {
          throw new DomainError(
            400,
            "Note attachments must be 5 MB or smaller.",
          );
        }
        const arrayBuffer = await entry.arrayBuffer();
        files.push({
          fileName: entry.name,
          buffer: Buffer.from(arrayBuffer),
        });
      }

      const created = await createCandidateNote(
        candidateId,
        {
          body: bodyEntry,
          applicationId:
            typeof applicationIdEntry === "string" && applicationIdEntry.trim()
              ? applicationIdEntry.trim()
              : undefined,
          mentionedUserIds,
          files,
        },
        user,
      );
      return NextResponse.json(created, { status: 201 });
    }

    throw new DomainError(
      400,
      "Send JSON or multipart form data to create a note.",
    );
  } catch (error) {
    return apiError(error);
  }
}
