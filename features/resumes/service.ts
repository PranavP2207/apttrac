import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AccessError, type CurrentUser } from "@/lib/auth/session";
import {
  applicationScope,
  assertRole,
  candidateScope,
} from "@/lib/auth/permissions";
import { DomainError } from "@/lib/errors";
import { localStorage } from "@/lib/storage/local";
import { calculateKeywordMatch, type MatchDetails } from "./matcher";
import { assertValidDocxArchive, parseResumeBuffer } from "./parser";
import {
  extractNoteExtension,
  NOTE_MIME_BY_EXT,
  sanitizeNoteFileName,
} from "@/features/notes/validation";
import {
  RESUME_MIME_BY_EXT,
  uploadMetaSchema,
  validateResumeFileBasics,
  type ResumeExtension,
} from "./validation";

export type AttachmentSummary = {
  id: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
  parseStatus: "NOT_REQUESTED" | "PENDING" | "PARSED" | "FAILED";
  parseError: string | null;
  parsedAt: Date | null;
};

export type UpdatedApplicationMatch = {
  id: string;
  matchScore: number | null;
  matchDetails: MatchDetails;
  matchCalculatedAt: Date;
  matchJobVersion: number;
  matchResumeId: string | null;
};

function readJobKeywords(value: Prisma.JsonValue): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function extensionFromAttachment(
  storageKey: string,
  mimeType: string,
): ResumeExtension {
  if (
    storageKey.toLowerCase().endsWith(".docx") ||
    mimeType === RESUME_MIME_BY_EXT.docx
  ) {
    return "docx";
  }
  return "pdf";
}

function toAttachmentSummary(attachment: {
  id: string;
  originalName: string;
  sizeBytes: number;
  mimeType: string;
  parseStatus: "NOT_REQUESTED" | "PENDING" | "PARSED" | "FAILED";
  parseError: string | null;
  parsedAt: Date | null;
}): AttachmentSummary {
  return {
    id: attachment.id,
    originalName: attachment.originalName,
    sizeBytes: attachment.sizeBytes,
    mimeType: attachment.mimeType,
    parseStatus: attachment.parseStatus,
    parseError: attachment.parseError,
    parsedAt: attachment.parsedAt,
  };
}

export async function uploadResume(
  input: {
    fileName: string;
    buffer: Buffer;
    candidateId: string;
    applicationId?: string;
  },
  user: CurrentUser,
): Promise<{
  attachment: AttachmentSummary;
  updatedApplications: UpdatedApplicationMatch[];
}> {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const meta = uploadMetaSchema.parse({
    candidateId: input.candidateId,
    applicationId: input.applicationId || undefined,
  });

  const { ext, mimeType, originalName } = validateResumeFileBasics(
    input.fileName,
    input.buffer,
  );
  if (ext === "docx") {
    await assertValidDocxArchive(input.buffer);
  }

  const candidateCheck = await db.candidate.findUnique({
    where: { id: meta.candidateId },
    select: { id: true, archivedAt: true },
  });
  if (!candidateCheck) {
    throw new DomainError(404, "Candidate not found.");
  }
  if (candidateCheck.archivedAt) {
    throw new DomainError(
      400,
      "Restore this candidate before uploading a resume.",
    );
  }

  if (meta.applicationId) {
    const appCheck = await db.application.findUnique({
      where: { id: meta.applicationId },
      select: { id: true, candidateId: true },
    });
    if (!appCheck || appCheck.candidateId !== meta.candidateId) {
      throw new DomainError(404, "Application not found for this candidate.");
    }
  }

  // Save to private storage and run parsing outside the database transaction.
  const stored = await localStorage.saveBuffer(input.buffer, ext);
  const parsed = await parseResumeBuffer(input.buffer, ext);
  const now = new Date();

  try {
    return await db.$transaction(async (tx) => {
      const candidate = await tx.candidate.findUnique({
        where: { id: meta.candidateId },
        select: { id: true, archivedAt: true, resumeId: true },
      });
      if (!candidate) {
        throw new DomainError(404, "Candidate not found.");
      }
      if (candidate.archivedAt) {
        throw new DomainError(
          400,
          "Restore this candidate before uploading a resume.",
        );
      }

      if (meta.applicationId) {
        const appCheck = await tx.application.findUnique({
          where: { id: meta.applicationId },
          select: { id: true, candidateId: true },
        });
        if (!appCheck || appCheck.candidateId !== meta.candidateId) {
          throw new DomainError(
            404,
            "Application not found for this candidate.",
          );
        }
      }

      const previousPrimaryResumeId = candidate.resumeId;
      const attachment = await tx.attachment.create({
        data: {
          candidateId: candidate.id,
          uploadedById: user.id,
          kind: "RESUME",
          storageKey: stored.storageKey,
          originalName,
          mimeType,
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
          parseStatus: parsed.status,
          extractedText: parsed.extractedText,
          parseError: parsed.error,
          parsedAt: now,
        },
        select: {
          id: true,
          originalName: true,
          sizeBytes: true,
          mimeType: true,
          parseStatus: true,
          parseError: true,
          parsedAt: true,
        },
      });

      await tx.candidate.update({
        where: { id: candidate.id },
        data: { resumeId: attachment.id },
      });

      if (meta.applicationId) {
        await tx.application.update({
          where: { id: meta.applicationId },
          data: { resumeId: attachment.id },
        });
      }

      const affectedWhere: Prisma.ApplicationWhereInput = meta.applicationId
        ? { id: meta.applicationId, candidateId: candidate.id }
        : {
            candidateId: candidate.id,
            OR: [
              { resumeId: null },
              ...(previousPrimaryResumeId
                ? [
                    { matchResumeId: previousPrimaryResumeId },
                    { resumeId: previousPrimaryResumeId },
                  ]
                : []),
            ],
          };

      const affectedApps = await tx.application.findMany({
        where: affectedWhere,
        select: {
          id: true,
          resumeId: true,
          job: {
            select: {
              matchKeywords: true,
              requirementsVersion: true,
            },
          },
          resume: {
            select: {
              id: true,
              parseStatus: true,
              extractedText: true,
            },
          },
        },
      });

      const updatedApplications: UpdatedApplicationMatch[] = [];
      for (const app of affectedApps) {
        const useNewAttachment =
          app.id === meta.applicationId || app.resumeId === null;
        const effectiveResumeId = useNewAttachment
          ? attachment.id
          : (app.resume?.id ?? attachment.id);
        const effectiveText = useNewAttachment
          ? parsed.status === "PARSED"
            ? parsed.extractedText
            : null
          : app.resume?.parseStatus === "PARSED"
            ? app.resume.extractedText
            : null;

        const result = calculateKeywordMatch(
          effectiveText,
          readJobKeywords(app.job.matchKeywords),
        );

        await tx.application.update({
          where: { id: app.id },
          data: {
            matchScore: result.matchScore,
            matchDetails: result.matchDetails as Prisma.InputJsonValue,
            matchCalculatedAt: now,
            matchJobVersion: app.job.requirementsVersion,
            matchResumeId: effectiveResumeId,
          },
        });

        updatedApplications.push({
          id: app.id,
          matchScore: result.matchScore,
          matchDetails: result.matchDetails,
          matchCalculatedAt: now,
          matchJobVersion: app.job.requirementsVersion,
          matchResumeId: effectiveResumeId,
        });
      }

      await tx.activity.create({
        data: {
          actorId: user.id,
          candidateId: candidate.id,
          applicationId: meta.applicationId ?? null,
          entityType: "ATTACHMENT",
          entityId: attachment.id,
          action: "RESUME_UPLOADED",
          description:
            parsed.status === "PARSED"
              ? `Uploaded resume ${originalName}`
              : `Uploaded resume ${originalName} (text extraction failed)`,
          metadata: {
            originalName,
            sizeBytes: stored.sizeBytes,
            mimeType,
            parseStatus: parsed.status,
          },
        },
      });

      return {
        attachment: toAttachmentSummary(attachment),
        updatedApplications,
      };
    });
  } catch (error) {
    await localStorage.deleteFile(stored.storageKey).catch(() => undefined);
    throw error;
  }
}

export async function getAuthorizedFileDownload(
  fileId: string,
  user: CurrentUser,
): Promise<{
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  ext: ResumeExtension;
}> {
  const attachment = await db.attachment.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      candidateId: true,
      kind: true,
      storageKey: true,
      originalName: true,
      mimeType: true,
      primaryResumeFor: { select: { id: true } },
      applicationResumes: { select: { id: true, jobId: true } },
      note: { select: { id: true, applicationId: true } },
    },
  });

  if (!attachment) {
    throw new DomainError(404, "File not found.");
  }

  if (user.role === "HIRING_MANAGER") {
    const accessibleCandidate = await db.candidate.findFirst({
      where: {
        id: attachment.candidateId,
        ...candidateScope(user),
      },
      select: { id: true },
    });
    if (!accessibleCandidate) {
      throw new AccessError(
        403,
        "You do not have permission to view this file.",
      );
    }

    if (
      attachment.kind === "RESUME" &&
      attachment.applicationResumes.length > 0 &&
      !attachment.primaryResumeFor
    ) {
      const accessibleAppResume = await db.application.findFirst({
        where: {
          id: { in: attachment.applicationResumes.map((app) => app.id) },
          ...applicationScope(user),
        },
        select: { id: true },
      });
      if (!accessibleAppResume) {
        throw new AccessError(
          403,
          "You do not have permission to view this file.",
        );
      }
    }

    if (attachment.kind === "NOTE") {
      if (!attachment.note?.applicationId) {
        throw new AccessError(
          403,
          "You do not have permission to view this file.",
        );
      }
      const accessibleNoteApp = await db.application.findFirst({
        where: {
          id: attachment.note.applicationId,
          ...applicationScope(user),
        },
        select: { id: true },
      });
      if (!accessibleNoteApp) {
        throw new AccessError(
          403,
          "You do not have permission to view this file.",
        );
      }
    }
  }

  let buffer: Buffer;
  try {
    buffer = await localStorage.readFile(attachment.storageKey);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new DomainError(404, "The requested file is no longer available.");
    }
    throw error;
  }

  if (attachment.kind === "NOTE") {
    const noteExt =
      extractNoteExtension(attachment.storageKey) ??
      extractNoteExtension(attachment.originalName) ??
      "txt";
    return {
      buffer,
      originalName: sanitizeNoteFileName(attachment.originalName, noteExt),
      mimeType: NOTE_MIME_BY_EXT[noteExt],
      // ext stays ResumeExtension for sanitizeDownloadName fallback compatibility.
      ext: noteExt === "docx" ? "docx" : "pdf",
    };
  }

  const ext = extensionFromAttachment(
    attachment.storageKey,
    attachment.mimeType,
  );
  return {
    buffer,
    originalName: attachment.originalName,
    mimeType: RESUME_MIME_BY_EXT[ext],
    ext,
  };
}

export async function reparseResume(
  attachmentId: string,
  user: CurrentUser,
): Promise<{
  attachment: AttachmentSummary;
  updatedApplications: UpdatedApplicationMatch[];
}> {
  assertRole(user, ["ADMIN", "RECRUITER"]);

  const existing = await db.attachment.findUnique({
    where: { id: attachmentId },
    select: {
      id: true,
      candidateId: true,
      kind: true,
      storageKey: true,
      originalName: true,
      mimeType: true,
    },
  });

  if (!existing || existing.kind !== "RESUME") {
    throw new DomainError(404, "Resume not found.");
  }

  let buffer: Buffer;
  try {
    buffer = await localStorage.readFile(existing.storageKey);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new DomainError(404, "The resume file is missing from storage.");
    }
    throw error;
  }

  const ext = extensionFromAttachment(existing.storageKey, existing.mimeType);
  const parsed = await parseResumeBuffer(buffer, ext);
  const now = new Date();

  return db.$transaction(async (tx) => {
    const attachment = await tx.attachment.update({
      where: { id: existing.id },
      data: {
        parseStatus: parsed.status,
        extractedText: parsed.extractedText,
        parseError: parsed.error,
        parsedAt: now,
      },
      select: {
        id: true,
        candidateId: true,
        originalName: true,
        sizeBytes: true,
        mimeType: true,
        parseStatus: true,
        parseError: true,
        parsedAt: true,
      },
    });

    const candidate = await tx.candidate.findUnique({
      where: { id: existing.candidateId },
      select: { id: true, resumeId: true },
    });

    const isPrimary = candidate?.resumeId === existing.id;
    const affectedApps = await tx.application.findMany({
      where: {
        candidateId: existing.candidateId,
        OR: [
          { resumeId: existing.id },
          ...(isPrimary ? [{ resumeId: null }] : []),
        ],
      },
      select: {
        id: true,
        job: {
          select: {
            matchKeywords: true,
            requirementsVersion: true,
          },
        },
      },
    });

    const updatedApplications: UpdatedApplicationMatch[] = [];
    const effectiveText =
      parsed.status === "PARSED" ? parsed.extractedText : null;

    for (const app of affectedApps) {
      const result = calculateKeywordMatch(
        effectiveText,
        readJobKeywords(app.job.matchKeywords),
      );

      await tx.application.update({
        where: { id: app.id },
        data: {
          matchScore: result.matchScore,
          matchDetails: result.matchDetails as Prisma.InputJsonValue,
          matchCalculatedAt: now,
          matchJobVersion: app.job.requirementsVersion,
          matchResumeId: attachment.id,
        },
      });

      updatedApplications.push({
        id: app.id,
        matchScore: result.matchScore,
        matchDetails: result.matchDetails,
        matchCalculatedAt: now,
        matchJobVersion: app.job.requirementsVersion,
        matchResumeId: attachment.id,
      });
    }

    await tx.activity.create({
      data: {
        actorId: user.id,
        candidateId: existing.candidateId,
        entityType: "ATTACHMENT",
        entityId: attachment.id,
        action: "RESUME_REPARSED",
        description:
          parsed.status === "PARSED"
            ? `Re-parsed resume ${existing.originalName}`
            : `Re-parse failed for ${existing.originalName}`,
        metadata: {
          parseStatus: parsed.status,
          recalculatedApplications: updatedApplications.length,
        },
      },
    });

    return {
      attachment: toAttachmentSummary(attachment),
      updatedApplications,
    };
  });
}

export async function recalculateApplicationMatch(
  applicationId: string,
  user: CurrentUser,
): Promise<UpdatedApplicationMatch> {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const now = new Date();

  return db.$transaction(async (tx) => {
    const application = await tx.application.findUnique({
      where: { id: applicationId },
      select: {
        id: true,
        candidateId: true,
        jobId: true,
        job: {
          select: {
            title: true,
            matchKeywords: true,
            requirementsVersion: true,
          },
        },
        resume: {
          select: {
            id: true,
            parseStatus: true,
            extractedText: true,
          },
        },
        candidate: {
          select: {
            resume: {
              select: {
                id: true,
                parseStatus: true,
                extractedText: true,
              },
            },
          },
        },
      },
    });

    if (!application) {
      throw new DomainError(404, "Application not found.");
    }

    const effectiveResume =
      application.resume ?? application.candidate.resume ?? null;
    const effectiveText =
      effectiveResume?.parseStatus === "PARSED"
        ? effectiveResume.extractedText
        : null;
    const result = calculateKeywordMatch(
      effectiveText,
      readJobKeywords(application.job.matchKeywords),
    );

    await tx.application.update({
      where: { id: application.id },
      data: {
        matchScore: result.matchScore,
        matchDetails: result.matchDetails as Prisma.InputJsonValue,
        matchCalculatedAt: now,
        matchJobVersion: application.job.requirementsVersion,
        matchResumeId: effectiveResume?.id ?? null,
      },
    });

    await tx.activity.create({
      data: {
        actorId: user.id,
        candidateId: application.candidateId,
        jobId: application.jobId,
        applicationId: application.id,
        entityType: "APPLICATION",
        entityId: application.id,
        action: "MATCH_SCORE_RECALCULATED",
        description: `Recalculated match score for ${application.job.title}`,
        metadata: {
          matchScore: result.matchScore,
          jobRequirementsVersion: application.job.requirementsVersion,
          resumeId: effectiveResume?.id ?? null,
        },
      },
    });

    return {
      id: application.id,
      matchScore: result.matchScore,
      matchDetails: result.matchDetails,
      matchCalculatedAt: now,
      matchJobVersion: application.job.requirementsVersion,
      matchResumeId: effectiveResume?.id ?? null,
    };
  });
}
