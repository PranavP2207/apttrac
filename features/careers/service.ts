import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { deleteFile, saveBuffer } from "@/lib/storage/local";
import { calculateKeywordMatch } from "@/features/resumes/matcher";
import {
  assertValidDocxArchive,
  parseResumeBuffer,
  type ResumeParseResult,
} from "@/features/resumes/parser";
import {
  validateResumeFileBasics,
  type ResumeExtension,
} from "@/features/resumes/validation";
import { publicApplicationSchema } from "./validation";

export type PublicApplicationResumeInput = {
  fileName: string;
  buffer: Buffer;
};

export type PublicApplicationResult = {
  submitted: true;
  jobTitle: string;
  companyName: string;
  referenceId: string;
};

function readJobKeywords(value: Prisma.JsonValue): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function getUniqueConstraintTarget(
  error: Prisma.PrismaClientKnownRequestError,
): string {
  const target = error.meta?.target;
  if (Array.isArray(target)) return target.join(",");
  if (typeof target === "string") return target;
  return "";
}

export async function submitPublicApplication(
  rawInput: unknown,
  resume?: PublicApplicationResumeInput | null,
): Promise<PublicApplicationResult> {
  const input = publicApplicationSchema.parse(rawInput);

  let validatedResume: {
    ext: ResumeExtension;
    mimeType: string;
    originalName: string;
    buffer: Buffer;
  } | null = null;

  if (resume) {
    const basics = validateResumeFileBasics(resume.fileName, resume.buffer);
    if (basics.ext === "docx") {
      await assertValidDocxArchive(resume.buffer);
    }
    validatedResume = { ...basics, buffer: resume.buffer };
  }

  // Fail closed on unavailable roles before writing anything to local storage.
  const precheckJob = await db.job.findUnique({
    where: { slug: input.jobSlug },
    select: {
      id: true,
      status: true,
      archivedAt: true,
      stages: {
        where: { kind: "APPLIED", archivedAt: null },
        orderBy: { position: "asc" },
        select: { id: true },
      },
    },
  });

  if (!precheckJob || precheckJob.archivedAt || precheckJob.status !== "OPEN") {
    throw new DomainError(
      404,
      "This role is no longer accepting applications.",
    );
  }
  if (precheckJob.stages.length === 0) {
    throw new DomainError(
      400,
      "This role is not ready to accept applications right now.",
    );
  }

  let stored: { storageKey: string; sizeBytes: number; sha256: string } | null =
    null;
  let parsed: ResumeParseResult | null = null;

  if (validatedResume) {
    // Save and parse outside the database transaction to keep DB locks short.
    stored = await saveBuffer(validatedResume.buffer, validatedResume.ext);
    try {
      parsed = await parseResumeBuffer(
        validatedResume.buffer,
        validatedResume.ext,
      );
    } catch (error) {
      await deleteFile(stored.storageKey).catch(() => undefined);
      throw error;
    }
  }

  const now = new Date();

  try {
    return await db.$transaction(async (tx) => {
      const job = await tx.job.findUnique({
        where: { slug: input.jobSlug },
        select: {
          id: true,
          title: true,
          status: true,
          archivedAt: true,
          matchKeywords: true,
          requirementsVersion: true,
          stages: {
            where: { kind: "APPLIED", archivedAt: null },
            orderBy: { position: "asc" },
            select: { id: true, name: true, kind: true },
          },
        },
      });

      if (!job || job.archivedAt || job.status !== "OPEN") {
        throw new DomainError(
          404,
          "This role is no longer accepting applications.",
        );
      }

      const appliedStage = job.stages[0];
      if (!appliedStage) {
        throw new DomainError(
          400,
          "This role is not ready to accept applications right now.",
        );
      }

      const company = await tx.company.findUnique({
        where: { id: "singleton" },
        select: { name: true },
      });
      const companyName = company?.name ?? "AptTraC";

      const existingCandidate = await tx.candidate.findUnique({
        where: { email: input.email },
        select: {
          id: true,
          name: true,
          archivedAt: true,
        },
      });

      if (existingCandidate) {
        if (existingCandidate.archivedAt) {
          throw new DomainError(
            400,
            "We could not submit this application right now. Please contact our hiring team.",
          );
        }

        const duplicateApplication = await tx.application.findUnique({
          where: {
            candidateId_jobId: {
              candidateId: existingCandidate.id,
              jobId: job.id,
            },
          },
          select: { id: true },
        });

        if (duplicateApplication) {
          throw new DomainError(
            409,
            "We already have an application on file for this role.",
          );
        }
      }

      // Never overwrite an existing candidate's profile fields or primary resume.
      const candidateId = existingCandidate
        ? existingCandidate.id
        : (
            await tx.candidate.create({
              data: {
                name: input.name,
                email: input.email,
                phone: input.phone || null,
                linkedinUrl: input.linkedinUrl || null,
                source: "CAREERS",
                createdById: null,
              },
              select: { id: true },
            })
          ).id;

      let attachmentId: string | null = null;
      if (validatedResume && stored && parsed) {
        const attachment = await tx.attachment.create({
          data: {
            candidateId,
            uploadedById: null,
            kind: "RESUME",
            storageKey: stored.storageKey,
            originalName: validatedResume.originalName,
            mimeType: validatedResume.mimeType,
            sizeBytes: stored.sizeBytes,
            sha256: stored.sha256,
            parseStatus: parsed.status,
            extractedText: parsed.extractedText,
            parseError: parsed.error,
            parsedAt: now,
          },
          select: { id: true },
        });
        attachmentId = attachment.id;

        if (!existingCandidate) {
          await tx.candidate.update({
            where: { id: candidateId },
            data: { resumeId: attachmentId },
          });
        }
      }

      const effectiveText =
        parsed?.status === "PARSED" ? parsed.extractedText : null;
      const matchResult = calculateKeywordMatch(
        effectiveText,
        readJobKeywords(job.matchKeywords),
      );

      const last = await tx.application.aggregate({
        where: { jobId: job.id, stageId: appliedStage.id },
        _max: { position: true },
      });

      const application = await tx.application.create({
        data: {
          candidateId,
          jobId: job.id,
          stageId: appliedStage.id,
          resumeId: attachmentId,
          source: "CAREERS",
          coverLetter: input.coverLetter || null,
          position: (last._max.position ?? -1) + 1,
          version: 0,
          appliedAt: now,
          stageEnteredAt: now,
          matchScore: matchResult.matchScore,
          matchDetails: matchResult.matchDetails as Prisma.InputJsonValue,
          matchCalculatedAt: now,
          matchJobVersion: job.requirementsVersion,
          matchResumeId: attachmentId,
          createdById: null,
          stageHistory: {
            create: {
              applicationVersion: 0,
              toStageId: appliedStage.id,
              toStageName: appliedStage.name,
              toStageKind: appliedStage.kind,
              actorId: null,
              changedAt: now,
            },
          },
        },
        select: { id: true },
      });

      await tx.activity.create({
        data: {
          actorId: null,
          actorLabel: "Careers page",
          candidateId,
          jobId: job.id,
          applicationId: application.id,
          entityType: "APPLICATION",
          entityId: application.id,
          action: "APPLICATION_CREATED",
          description: `Applied to ${job.title} via the careers page`,
          metadata: {
            source: "CAREERS",
            jobTitle: job.title,
            hasResume: Boolean(attachmentId),
            existingCandidate: Boolean(existingCandidate),
          },
        },
      });

      const recipients = await tx.user.findMany({
        where: {
          isActive: true,
          OR: [
            { role: { in: ["ADMIN", "RECRUITER"] } },
            {
              role: "HIRING_MANAGER",
              jobMemberships: { some: { jobId: job.id } },
            },
          ],
        },
        select: { id: true },
      });

      if (recipients.length > 0) {
        const displayName = existingCandidate?.name ?? input.name;
        await tx.notification.createMany({
          data: recipients.map((recipient) => ({
            userId: recipient.id,
            applicationId: application.id,
            type: "NEW_APPLICANT",
            title: `New application for ${job.title}`,
            message: `${displayName} applied via the careers page.`,
            href: `/candidates/${candidateId}`,
            dedupeKey: `new-applicant:${application.id}:${recipient.id}`,
          })),
        });
      }

      return {
        submitted: true as const,
        jobTitle: job.title,
        companyName,
        referenceId: application.id.slice(-8).toUpperCase(),
      };
    });
  } catch (error) {
    if (stored) {
      await deleteFile(stored.storageKey).catch(() => undefined);
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const target = getUniqueConstraintTarget(error);
      if (target.includes("candidateId") || target.includes("jobId")) {
        throw new DomainError(
          409,
          "We already have an application on file for this role.",
        );
      }
      throw new DomainError(
        409,
        "We could not complete this submission right now. Please try again.",
      );
    }
    throw error;
  }
}
