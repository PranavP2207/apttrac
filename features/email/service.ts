import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { assertRole } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { getEmailTransport } from "@/lib/email/simulated";
import { DomainError } from "@/lib/errors";
import { checkRevision, nextRevision } from "@/lib/mutations";
import type { EmailTemplateSummary } from "./queries";
import {
  emailTemplateCreateSchema,
  emailTemplateUpdateSchema,
  sendEmailSchema,
} from "./validation";

export type SentEmailResponse = {
  id: string;
  toEmail: string;
  subject: string;
  body: string;
  status: "SIMULATED" | "PENDING" | "SENT" | "FAILED";
  provider: string;
  sentAt: Date | null;
};

const templateSelect = {
  id: true,
  name: true,
  type: true,
  subject: true,
  body: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;

const emailLogSelect = {
  id: true,
  candidateId: true,
  toEmail: true,
  subject: true,
  body: true,
  status: true,
  provider: true,
  sentAt: true,
} as const;

function toSentEmailResponse(log: {
  id: string;
  toEmail: string;
  subject: string;
  body: string;
  status: "SIMULATED" | "PENDING" | "SENT" | "FAILED";
  provider: string;
  sentAt: Date | null;
}): SentEmailResponse {
  return {
    id: log.id,
    toEmail: log.toEmail,
    subject: log.subject,
    body: log.body,
    status: log.status,
    provider: log.provider,
    sentAt: log.sentAt,
  };
}

export async function createEmailTemplate(
  raw: unknown,
  user: CurrentUser,
): Promise<EmailTemplateSummary> {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const input = emailTemplateCreateSchema.parse(raw);

  return db.$transaction(async (tx) => {
    const existing = await tx.emailTemplate.findUnique({
      where: { name: input.name },
      select: { id: true },
    });
    if (existing) {
      throw new DomainError(
        409,
        "An email template with this name already exists.",
      );
    }

    const template = await tx.emailTemplate.create({
      data: {
        name: input.name,
        type: input.type,
        subject: input.subject,
        body: input.body,
        isActive: input.isActive ?? true,
      },
      select: templateSelect,
    });

    await tx.activity.create({
      data: {
        actorId: user.id,
        entityType: "EMAIL_TEMPLATE",
        entityId: template.id,
        action: "EMAIL_TEMPLATE_CREATED",
        description: `Created email template ${template.name}`,
        metadata: { type: template.type, isActive: template.isActive },
      },
    });

    return template;
  });
}

export async function updateEmailTemplate(
  id: string,
  raw: unknown,
  user: CurrentUser,
): Promise<EmailTemplateSummary> {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const input = emailTemplateUpdateSchema.parse(raw);

  return db.$transaction(async (tx) => {
    const existing = await tx.emailTemplate.findUnique({
      where: { id },
      select: templateSelect,
    });
    if (!existing) {
      throw new DomainError(404, "Email template not found.");
    }
    checkRevision(existing.updatedAt, input.expectedUpdatedAt);

    if (input.name !== undefined && input.name !== existing.name) {
      const conflict = await tx.emailTemplate.findUnique({
        where: { name: input.name },
        select: { id: true },
      });
      if (conflict) {
        throw new DomainError(
          409,
          "An email template with this name already exists.",
        );
      }
    }

    const updated = await tx.emailTemplate.updateMany({
      where: { id, updatedAt: existing.updatedAt },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.subject !== undefined ? { subject: input.subject } : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedAt: nextRevision(existing.updatedAt),
      },
    });
    if (!updated.count) {
      throw new DomainError(
        409,
        "Someone changed this template. Refresh before saving again.",
      );
    }

    const saved = await tx.emailTemplate.findUniqueOrThrow({
      where: { id },
      select: templateSelect,
    });

    await tx.activity.create({
      data: {
        actorId: user.id,
        entityType: "EMAIL_TEMPLATE",
        entityId: saved.id,
        action: "EMAIL_TEMPLATE_UPDATED",
        description: `Updated email template ${saved.name}`,
        metadata: { type: saved.type, isActive: saved.isActive },
      },
    });

    return saved;
  });
}

export async function sendCandidateEmail(
  raw: unknown,
  user: CurrentUser,
): Promise<{ duplicate: boolean; email: SentEmailResponse }> {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const input = sendEmailSchema.parse(raw);

  const candidate = await db.candidate.findUnique({
    where: { id: input.candidateId },
    select: { id: true, name: true, email: true, archivedAt: true },
  });
  if (!candidate) {
    throw new DomainError(404, "Candidate not found.");
  }
  if (candidate.archivedAt) {
    throw new DomainError(
      400,
      "Restore this candidate before sending an email.",
    );
  }

  let application: { id: string; jobId: string } | null = null;
  if (input.applicationId) {
    const foundApp = await db.application.findUnique({
      where: { id: input.applicationId },
      select: { id: true, candidateId: true, jobId: true },
    });
    if (!foundApp || foundApp.candidateId !== candidate.id) {
      throw new DomainError(404, "Application not found for this candidate.");
    }
    application = { id: foundApp.id, jobId: foundApp.jobId };
  }

  if (input.templateId) {
    const template = await db.emailTemplate.findUnique({
      where: { id: input.templateId },
      select: { id: true },
    });
    if (!template) {
      throw new DomainError(404, "Email template not found.");
    }
  }

  if (input.idempotencyKey) {
    const existingLog = await db.emailLog.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      select: emailLogSelect,
    });
    if (existingLog) {
      if (existingLog.candidateId !== candidate.id) {
        throw new DomainError(
          409,
          "This idempotency key has already been used.",
        );
      }
      return { duplicate: true, email: toSentEmailResponse(existingLog) };
    }
  }

  // Run transport delivery outside the database transaction.
  const delivery = await getEmailTransport().send({
    to: candidate.email,
    subject: input.subject,
    body: input.body,
    idempotencyKey: input.idempotencyKey,
  });

  try {
    const email = await db.$transaction(async (tx) => {
      const log = await tx.emailLog.create({
        data: {
          templateId: input.templateId ?? null,
          candidateId: candidate.id,
          applicationId: application?.id ?? null,
          sentById: user.id,
          toEmail: candidate.email,
          subject: input.subject,
          body: input.body,
          status: delivery.status,
          provider: delivery.provider,
          providerMessageId: delivery.providerMessageId,
          idempotencyKey: input.idempotencyKey ?? null,
          sentAt: delivery.sentAt,
        },
        select: emailLogSelect,
      });

      await tx.activity.create({
        data: {
          actorId: user.id,
          candidateId: candidate.id,
          jobId: application?.jobId ?? null,
          applicationId: application?.id ?? null,
          entityType: "EMAIL",
          entityId: log.id,
          action: "EMAIL_SENT",
          description: `Sent simulated email to ${candidate.email}`,
          metadata: {
            status: delivery.status,
            provider: delivery.provider,
            subject: input.subject,
            templateId: input.templateId ?? null,
          },
        },
      });

      return toSentEmailResponse(log);
    });

    return { duplicate: false, email };
  } catch (error) {
    if (
      input.idempotencyKey &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existingLog = await db.emailLog.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        select: emailLogSelect,
      });
      if (existingLog) {
        if (existingLog.candidateId !== candidate.id) {
          throw new DomainError(
            409,
            "This idempotency key has already been used.",
          );
        }
        return { duplicate: true, email: toSentEmailResponse(existingLog) };
      }
    }
    throw error;
  }
}
