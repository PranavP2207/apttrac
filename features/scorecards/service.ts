import "server-only";
import { db } from "@/lib/db";
import { assertRole, applicationScope } from "@/lib/auth/permissions";
import { AccessError, type CurrentUser } from "@/lib/auth/session";
import { DomainError } from "@/lib/errors";
import { scorecardSchema } from "./validation";

const SCORECARD_ROLES = ["ADMIN", "RECRUITER", "HIRING_MANAGER"] as const;

export async function upsertScorecard(
  interviewId: string,
  raw: unknown,
  user: CurrentUser,
) {
  assertRole(user, [...SCORECARD_ROLES]);
  const input = scorecardSchema.parse(raw);
  const comments = input.comments?.trim() || null;

  return db.$transaction(async (tx) => {
    const interview = await tx.interview.findFirst({
      where: {
        id: interviewId,
        application: applicationScope(user),
      },
      select: {
        id: true,
        title: true,
        interviewerId: true,
        status: true,
        applicationId: true,
        application: {
          select: {
            candidateId: true,
            jobId: true,
            candidate: { select: { name: true, archivedAt: true } },
            job: { select: { title: true, archivedAt: true } },
          },
        },
      },
    });
    if (!interview) {
      throw new DomainError(404, "Interview not found.");
    }

    // Strict ownership: only the assigned interviewer may submit or edit their scorecard.
    if (interview.interviewerId !== user.id) {
      throw new AccessError(
        403,
        "Only the assigned interviewer can submit or edit this scorecard.",
      );
    }

    if (
      interview.application.job.archivedAt ||
      interview.application.candidate.archivedAt
    ) {
      throw new DomainError(
        400,
        "Restore the job and candidate before submitting a scorecard.",
      );
    }

    if (interview.status === "CANCELLED") {
      throw new DomainError(
        400,
        "Cannot submit a scorecard for a cancelled interview.",
      );
    }

    const existing = await tx.scorecard.findUnique({
      where: {
        interviewId_authorId: {
          interviewId,
          authorId: user.id,
        },
      },
      select: { id: true },
    });

    const now = new Date();
    const scorecard = await tx.scorecard.upsert({
      where: {
        interviewId_authorId: {
          interviewId,
          authorId: user.id,
        },
      },
      create: {
        interviewId,
        authorId: user.id,
        technicalRating: input.technicalRating,
        communicationRating: input.communicationRating,
        cultureFitRating: input.cultureFitRating,
        comments,
        submittedAt: now,
        updatedAt: now,
      },
      update: {
        technicalRating: input.technicalRating,
        communicationRating: input.communicationRating,
        cultureFitRating: input.cultureFitRating,
        comments,
        updatedAt: now,
      },
      select: {
        id: true,
        interviewId: true,
        technicalRating: true,
        communicationRating: true,
        cultureFitRating: true,
        comments: true,
        submittedAt: true,
        updatedAt: true,
      },
    });

    await tx.activity.create({
      data: {
        actorId: user.id,
        candidateId: interview.application.candidateId,
        jobId: interview.application.jobId,
        applicationId: interview.applicationId,
        entityType: "SCORECARD",
        entityId: scorecard.id,
        action: existing ? "SCORECARD_UPDATED" : "SCORECARD_SUBMITTED",
        description: existing
          ? `Updated scorecard for "${interview.title}"`
          : `Submitted scorecard for "${interview.title}"`,
        metadata: {
          interviewId,
          technicalRating: scorecard.technicalRating,
          communicationRating: scorecard.communicationRating,
          cultureFitRating: scorecard.cultureFitRating,
        },
      },
    });

    return {
      id: scorecard.id,
      interviewId: scorecard.interviewId,
      technicalRating: scorecard.technicalRating,
      communicationRating: scorecard.communicationRating,
      cultureFitRating: scorecard.cultureFitRating,
      comments: scorecard.comments,
      submittedAt: scorecard.submittedAt.toISOString(),
      updatedAt: scorecard.updatedAt.toISOString(),
    };
  });
}
