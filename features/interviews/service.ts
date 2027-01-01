import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { assertRole, applicationScope } from "@/lib/auth/permissions";
import { AccessError, type CurrentUser } from "@/lib/auth/session";
import { DomainError } from "@/lib/errors";
import { checkRevision, nextRevision } from "@/lib/mutations";
import { zonedLocalToUtc } from "@/lib/dates";
import { interviewCreateSchema, interviewPatchSchema } from "./validation";

const INTERVIEW_ROLES = ["ADMIN", "RECRUITER", "HIRING_MANAGER"] as const;
const REMINDER_LEAD_MS = 86_400_000;

function reminderDeliverAt(startsAt: Date, now: Date) {
  return new Date(
    Math.max(now.getTime(), startsAt.getTime() - REMINDER_LEAD_MS),
  );
}

function normalizeLocationFields(input: {
  mode: "ONLINE" | "ONSITE";
  meetingUrl?: string | null;
  location?: string | null;
}) {
  if (input.mode === "ONLINE") {
    return {
      meetingUrl: input.meetingUrl?.trim() || null,
      location: null,
    };
  }
  return {
    meetingUrl: null,
    location: input.location?.trim() || null,
  };
}

async function assertEligibleInterviewer(
  tx: Prisma.TransactionClient,
  interviewerId: string,
  jobId: string,
) {
  const interviewer = await tx.user.findUnique({
    where: { id: interviewerId },
    select: {
      id: true,
      name: true,
      role: true,
      isActive: true,
      jobMemberships: {
        where: { jobId },
        select: { jobId: true },
      },
    },
  });
  if (!interviewer || !interviewer.isActive) {
    throw new DomainError(400, "Choose an active interviewer.");
  }
  if (
    interviewer.role === "HIRING_MANAGER" &&
    interviewer.jobMemberships.length === 0
  ) {
    throw new DomainError(
      400,
      "The selected hiring manager is not assigned to this job.",
    );
  }
  return interviewer;
}

async function assertNoOverlap(
  tx: Prisma.TransactionClient,
  interviewerId: string,
  startsAt: Date,
  endsAt: Date,
  excludeInterviewId?: string,
) {
  const overlap = await tx.interview.findFirst({
    where: {
      interviewerId,
      status: "SCHEDULED",
      ...(excludeInterviewId ? { id: { not: excludeInterviewId } } : {}),
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
    },
    select: { id: true },
  });
  if (overlap) {
    throw new DomainError(
      409,
      "This interviewer already has a scheduled interview during that time.",
    );
  }
}

export async function createInterview(raw: unknown, user: CurrentUser) {
  assertRole(user, [...INTERVIEW_ROLES]);
  const input = interviewCreateSchema.parse(raw);
  const startsAt = zonedLocalToUtc(input.startsAtLocal, input.timezone);
  const endsAt = zonedLocalToUtc(input.endsAtLocal, input.timezone);
  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new DomainError(400, "End time must be after start time.");
  }
  const { meetingUrl, location } = normalizeLocationFields(input);

  return db.$transaction(async (tx) => {
    const application = await tx.application.findFirst({
      where: {
        id: input.applicationId,
        ...applicationScope(user),
      },
      select: {
        id: true,
        candidateId: true,
        jobId: true,
        candidate: { select: { name: true, archivedAt: true } },
        job: { select: { title: true, archivedAt: true } },
      },
    });
    if (!application) {
      throw new DomainError(404, "Application not found.");
    }
    if (application.job.archivedAt || application.candidate.archivedAt) {
      throw new DomainError(
        400,
        "Restore the job and candidate before scheduling an interview.",
      );
    }

    const interviewer = await assertEligibleInterviewer(
      tx,
      input.interviewerId,
      application.jobId,
    );
    await assertNoOverlap(tx, interviewer.id, startsAt, endsAt);

    const now = new Date();
    const interview = await tx.interview.create({
      data: {
        applicationId: application.id,
        title: input.title,
        interviewerId: interviewer.id,
        createdById: user.id,
        startsAt,
        endsAt,
        timezone: input.timezone,
        mode: input.mode,
        meetingUrl,
        location,
        status: "SCHEDULED",
      },
      select: { id: true },
    });

    await tx.notification.create({
      data: {
        userId: interviewer.id,
        applicationId: application.id,
        interviewId: interview.id,
        type: "INTERVIEW_REMINDER",
        title: "Interview coming up",
        message: `${input.title} with ${application.candidate.name} for ${application.job.title}.`,
        href: "/interviews",
        dedupeKey: `interview-reminder:${interview.id}:${interviewer.id}:${randomUUID()}`,
        deliverAt: reminderDeliverAt(startsAt, now),
      },
    });

    await tx.activity.create({
      data: {
        actorId: user.id,
        candidateId: application.candidateId,
        jobId: application.jobId,
        applicationId: application.id,
        entityType: "INTERVIEW",
        entityId: interview.id,
        action: "INTERVIEW_SCHEDULED",
        description: `Scheduled "${input.title}" with ${interviewer.name}`,
        metadata: {
          title: input.title,
          interviewerId: interviewer.id,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          timezone: input.timezone,
          mode: input.mode,
        },
      },
    });

    return { id: interview.id };
  });
}

export async function patchInterview(
  id: string,
  raw: unknown,
  user: CurrentUser,
) {
  assertRole(user, [...INTERVIEW_ROLES]);
  const input = interviewPatchSchema.parse(raw);

  return db.$transaction(async (tx) => {
    const interview = await tx.interview.findFirst({
      where: {
        id,
        application: applicationScope(user),
      },
      select: {
        id: true,
        applicationId: true,
        title: true,
        interviewerId: true,
        status: true,
        updatedAt: true,
        application: {
          select: {
            id: true,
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

    if (
      input.action === "complete" &&
      user.role === "HIRING_MANAGER" &&
      interview.interviewerId !== user.id
    ) {
      throw new AccessError(
        403,
        "Hiring managers can only complete interviews assigned to them.",
      );
    }

    if (interview.status !== "SCHEDULED") {
      throw new DomainError(400, "Only scheduled interviews can be updated.");
    }

    checkRevision(interview.updatedAt, input.expectedUpdatedAt);
    const now = new Date();
    const updatedAt = nextRevision(interview.updatedAt);

    if (input.action === "reschedule") {
      if (
        interview.application.job.archivedAt ||
        interview.application.candidate.archivedAt
      ) {
        throw new DomainError(
          400,
          "Restore the job and candidate before rescheduling this interview.",
        );
      }

      const startsAt = zonedLocalToUtc(input.startsAtLocal, input.timezone);
      const endsAt = zonedLocalToUtc(input.endsAtLocal, input.timezone);
      if (endsAt.getTime() <= startsAt.getTime()) {
        throw new DomainError(400, "End time must be after start time.");
      }

      const interviewer = await assertEligibleInterviewer(
        tx,
        input.interviewerId,
        interview.application.jobId,
      );
      await assertNoOverlap(tx, interviewer.id, startsAt, endsAt, id);
      const { meetingUrl, location } = normalizeLocationFields(input);

      const result = await tx.interview.updateMany({
        where: { id, status: "SCHEDULED", updatedAt: interview.updatedAt },
        data: {
          title: input.title,
          interviewerId: interviewer.id,
          startsAt,
          endsAt,
          timezone: input.timezone,
          mode: input.mode,
          meetingUrl,
          location,
          updatedAt,
        },
      });
      if (!result.count) {
        throw new DomainError(
          409,
          "Someone changed this interview. Refresh the page before saving again.",
        );
      }

      await tx.notification.deleteMany({
        where: {
          interviewId: id,
          type: "INTERVIEW_REMINDER",
          readAt: null,
        },
      });
      await tx.notification.create({
        data: {
          userId: interviewer.id,
          applicationId: interview.applicationId,
          interviewId: id,
          type: "INTERVIEW_REMINDER",
          title: "Interview rescheduled",
          message: `${input.title} with ${interview.application.candidate.name} for ${interview.application.job.title}.`,
          href: "/interviews",
          dedupeKey: `interview-reminder:${id}:${interviewer.id}:${randomUUID()}`,
          deliverAt: reminderDeliverAt(startsAt, now),
        },
      });

      await tx.activity.create({
        data: {
          actorId: user.id,
          candidateId: interview.application.candidateId,
          jobId: interview.application.jobId,
          applicationId: interview.applicationId,
          entityType: "INTERVIEW",
          entityId: id,
          action: "INTERVIEW_UPDATED",
          description: `Rescheduled "${input.title}" with ${interviewer.name}`,
          metadata: {
            title: input.title,
            interviewerId: interviewer.id,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            timezone: input.timezone,
            mode: input.mode,
          },
        },
      });

      return {
        id,
        status: "SCHEDULED" as const,
        updatedAt: updatedAt.toISOString(),
      };
    }

    if (input.action === "complete") {
      const result = await tx.interview.updateMany({
        where: { id, status: "SCHEDULED", updatedAt: interview.updatedAt },
        data: {
          status: "COMPLETED",
          completedAt: now,
          updatedAt,
        },
      });
      if (!result.count) {
        throw new DomainError(
          409,
          "Someone changed this interview. Refresh the page before saving again.",
        );
      }

      await tx.notification.deleteMany({
        where: {
          interviewId: id,
          type: "INTERVIEW_REMINDER",
          readAt: null,
        },
      });

      await tx.activity.create({
        data: {
          actorId: user.id,
          candidateId: interview.application.candidateId,
          jobId: interview.application.jobId,
          applicationId: interview.applicationId,
          entityType: "INTERVIEW",
          entityId: id,
          action: "INTERVIEW_COMPLETED",
          description: `Marked "${interview.title}" as completed`,
        },
      });

      return {
        id,
        status: "COMPLETED" as const,
        updatedAt: updatedAt.toISOString(),
      };
    }

    // action === "cancel"
    const result = await tx.interview.updateMany({
      where: { id, status: "SCHEDULED", updatedAt: interview.updatedAt },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        updatedAt,
      },
    });
    if (!result.count) {
      throw new DomainError(
        409,
        "Someone changed this interview. Refresh the page before saving again.",
      );
    }

    await tx.notification.deleteMany({
      where: {
        interviewId: id,
        type: "INTERVIEW_REMINDER",
        readAt: null,
      },
    });

    const reason = input.reason?.trim() || undefined;
    await tx.activity.create({
      data: {
        actorId: user.id,
        candidateId: interview.application.candidateId,
        jobId: interview.application.jobId,
        applicationId: interview.applicationId,
        entityType: "INTERVIEW",
        entityId: id,
        action: "INTERVIEW_CANCELLED",
        description: reason
          ? `Cancelled "${interview.title}": ${reason}`
          : `Cancelled "${interview.title}"`,
        ...(reason ? { metadata: { reason } } : {}),
      },
    });

    return {
      id,
      status: "CANCELLED" as const,
      updatedAt: updatedAt.toISOString(),
    };
  });
}
