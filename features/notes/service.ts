import "server-only";
import { db } from "@/lib/db";
import { applicationScope, assertRole } from "@/lib/auth/permissions";
import { AccessError, type CurrentUser } from "@/lib/auth/session";
import { DomainError } from "@/lib/errors";
import { localStorage } from "@/lib/storage/local";
import type { StoredFile } from "@/lib/storage/types";
import { assertValidDocxArchive } from "@/features/resumes/parser";
import {
  MAX_NOTE_ATTACHMENTS,
  noteJsonSchema,
  validateNoteFile,
} from "./validation";

export type CreateNoteFileInput = {
  fileName: string;
  buffer: Buffer;
};

export type CreateNoteInput = {
  body: string;
  applicationId?: string;
  mentionedUserIds?: string[];
  files?: CreateNoteFileInput[];
};

export type CreatedNoteResponse = {
  id: string;
  body: string;
  applicationId: string | null;
  createdAt: Date;
  mentions: Array<{
    userId: string;
    user: { id: string; name: string };
  }>;
  attachments: Array<{
    id: string;
    originalName: string;
    sizeBytes: number;
    mimeType: string;
  }>;
};

type ValidatedSavedFile = StoredFile & {
  originalName: string;
  mimeType: string;
};

function buildNotificationMessage(body: string): string {
  const compact = body.replace(/\s+/g, " ").trim();
  if (compact.length <= 140) return compact;
  return `${compact.slice(0, 137)}...`;
}

export async function createCandidateNote(
  candidateId: string,
  input: CreateNoteInput,
  user: CurrentUser,
): Promise<CreatedNoteResponse> {
  assertRole(user, ["ADMIN", "RECRUITER", "HIRING_MANAGER"]);

  const parsed = noteJsonSchema.parse({
    body: input.body,
    applicationId: input.applicationId,
    mentionedUserIds: input.mentionedUserIds ?? [],
  });
  const files = input.files ?? [];
  if (files.length > MAX_NOTE_ATTACHMENTS) {
    throw new DomainError(
      400,
      `You can attach up to ${MAX_NOTE_ATTACHMENTS} files per note.`,
    );
  }

  const mentionedUserIds = [...new Set(parsed.mentionedUserIds)];

  const candidate = await db.candidate.findUnique({
    where: { id: candidateId },
    select: { id: true, name: true, archivedAt: true },
  });
  if (!candidate) {
    throw new DomainError(404, "Candidate not found.");
  }
  if (candidate.archivedAt) {
    throw new DomainError(400, "Restore this candidate before adding a note.");
  }

  let targetApplication: {
    id: string;
    jobId: string;
    jobTitle: string;
  } | null = null;

  if (user.role === "HIRING_MANAGER") {
    if (!parsed.applicationId) {
      throw new AccessError(
        403,
        "Select an assigned job application for this note.",
      );
    }
    const scopedApp = await db.application.findFirst({
      where: {
        id: parsed.applicationId,
        candidateId,
        ...applicationScope(user),
      },
      select: {
        id: true,
        jobId: true,
        job: { select: { title: true } },
      },
    });
    if (!scopedApp) {
      throw new AccessError(
        403,
        "You do not have permission to add notes to this application.",
      );
    }
    targetApplication = {
      id: scopedApp.id,
      jobId: scopedApp.jobId,
      jobTitle: scopedApp.job.title,
    };
  } else if (parsed.applicationId) {
    const appCheck = await db.application.findUnique({
      where: { id: parsed.applicationId },
      select: {
        id: true,
        candidateId: true,
        jobId: true,
        job: { select: { title: true } },
      },
    });
    if (!appCheck || appCheck.candidateId !== candidateId) {
      throw new DomainError(404, "Application not found for this candidate.");
    }
    targetApplication = {
      id: appCheck.id,
      jobId: appCheck.jobId,
      jobTitle: appCheck.job.title,
    };
  }

  // Verify every mentioned user is active and authorized to see this note.
  let mentionedUsers: Array<{ id: string; name: string }> = [];
  if (mentionedUserIds.length > 0) {
    const foundUsers = await db.user.findMany({
      where: {
        id: { in: mentionedUserIds },
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        role: true,
        jobMemberships: targetApplication
          ? {
              where: { jobId: targetApplication.jobId },
              select: { jobId: true },
            }
          : {
              where: { jobId: "__none__" },
              select: { jobId: true },
            },
      },
    });

    if (foundUsers.length !== mentionedUserIds.length) {
      throw new DomainError(
        400,
        "One or more mentioned users cannot access this note.",
      );
    }

    for (const mentioned of foundUsers) {
      const isGlobalRole =
        mentioned.role === "ADMIN" || mentioned.role === "RECRUITER";
      const isAssignedToJob =
        Boolean(targetApplication) && mentioned.jobMemberships.length > 0;
      if (!isGlobalRole && !isAssignedToJob) {
        throw new DomainError(
          400,
          "One or more mentioned users cannot access this note.",
        );
      }
    }

    mentionedUsers = foundUsers.map(({ id, name }) => ({ id, name }));
  }

  // Validate and persist all files to private storage before starting the DB transaction.
  const validatedFiles: Array<{
    buffer: Buffer;
    ext: ReturnType<typeof validateNoteFile>["ext"];
    mimeType: string;
    originalName: string;
  }> = [];

  for (const file of files) {
    const validated = validateNoteFile(file.fileName, file.buffer);
    if (validated.ext === "docx") {
      await assertValidDocxArchive(file.buffer);
    }
    validatedFiles.push({
      buffer: file.buffer,
      ext: validated.ext,
      mimeType: validated.mimeType,
      originalName: validated.originalName,
    });
  }

  const savedFiles: ValidatedSavedFile[] = [];
  try {
    for (const file of validatedFiles) {
      const stored = await localStorage.saveBuffer(file.buffer, file.ext);
      savedFiles.push({
        ...stored,
        originalName: file.originalName,
        mimeType: file.mimeType,
      });
    }

    return await db.$transaction(async (tx) => {
      const currentCandidate = await tx.candidate.findUnique({
        where: { id: candidateId },
        select: { id: true, name: true, archivedAt: true },
      });
      if (!currentCandidate) {
        throw new DomainError(404, "Candidate not found.");
      }
      if (currentCandidate.archivedAt) {
        throw new DomainError(
          400,
          "Restore this candidate before adding a note.",
        );
      }

      if (targetApplication) {
        const currentApp =
          user.role === "HIRING_MANAGER"
            ? await tx.application.findFirst({
                where: {
                  id: targetApplication.id,
                  candidateId,
                  ...applicationScope(user),
                },
                select: { id: true },
              })
            : await tx.application.findUnique({
                where: {
                  id_candidateId: { id: targetApplication.id, candidateId },
                },
                select: { id: true },
              });
        if (!currentApp) {
          throw user.role === "HIRING_MANAGER"
            ? new AccessError(
                403,
                "You do not have permission to add notes to this application.",
              )
            : new DomainError(404, "Application not found for this candidate.");
        }
      }

      const note = await tx.note.create({
        data: {
          candidateId,
          applicationId: targetApplication?.id ?? null,
          authorId: user.id,
          body: parsed.body,
        },
        select: {
          id: true,
          body: true,
          applicationId: true,
          createdAt: true,
        },
      });

      if (mentionedUsers.length > 0) {
        await tx.noteMention.createMany({
          data: mentionedUsers.map((mentioned) => ({
            noteId: note.id,
            userId: mentioned.id,
          })),
        });
      }

      const attachments: CreatedNoteResponse["attachments"] = [];
      for (const saved of savedFiles) {
        const attachment = await tx.attachment.create({
          data: {
            candidateId,
            noteId: note.id,
            uploadedById: user.id,
            kind: "NOTE",
            storageKey: saved.storageKey,
            originalName: saved.originalName,
            mimeType: saved.mimeType,
            sizeBytes: saved.sizeBytes,
            sha256: saved.sha256,
            parseStatus: "NOT_REQUESTED",
          },
          select: {
            id: true,
            originalName: true,
            sizeBytes: true,
            mimeType: true,
          },
        });
        attachments.push(attachment);
      }

      const recipients = mentionedUsers.filter(
        (mentioned) => mentioned.id !== user.id,
      );
      if (recipients.length > 0) {
        await tx.notification.createMany({
          data: recipients.map((recipient) => ({
            userId: recipient.id,
            applicationId: targetApplication?.id ?? null,
            noteId: note.id,
            type: "MENTION",
            title: `${user.name} mentioned you on ${currentCandidate.name}`,
            message: buildNotificationMessage(parsed.body),
            href: `/candidates/${candidateId}`,
            dedupeKey: `mention:${note.id}:${recipient.id}`,
          })),
        });
      }

      const attachmentSuffix =
        attachments.length > 0
          ? ` with ${attachments.length} attachment${attachments.length === 1 ? "" : "s"}`
          : "";
      await tx.activity.create({
        data: {
          actorId: user.id,
          candidateId,
          jobId: targetApplication?.jobId ?? null,
          applicationId: targetApplication?.id ?? null,
          entityType: "NOTE",
          entityId: note.id,
          action: "NOTE_CREATED",
          description: targetApplication
            ? `Added note for ${targetApplication.jobTitle}${attachmentSuffix}`
            : `Added internal note${attachmentSuffix}`,
          metadata: {
            mentionCount: mentionedUsers.length,
            attachmentCount: attachments.length,
          },
        },
      });

      return {
        id: note.id,
        body: note.body,
        applicationId: note.applicationId,
        createdAt: note.createdAt,
        mentions: mentionedUsers.map((mentioned) => ({
          userId: mentioned.id,
          user: { id: mentioned.id, name: mentioned.name },
        })),
        attachments,
      };
    });
  } catch (error) {
    await Promise.all(
      savedFiles.map((saved) =>
        localStorage.deleteFile(saved.storageKey).catch(() => undefined),
      ),
    );
    throw error;
  }
}
