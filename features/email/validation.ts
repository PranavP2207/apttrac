import { z } from "zod";

export const emailTemplateTypes = [
  "ACKNOWLEDGEMENT",
  "INTERVIEW_INVITE",
  "REJECTION",
  "OFFER",
  "CUSTOM",
] as const;

export type EmailTemplateTypeValue = (typeof emailTemplateTypes)[number];

export const emailTemplateCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Enter a template name.")
      .max(100, "Template name must be 100 characters or fewer."),
    type: z.enum(emailTemplateTypes),
    subject: z
      .string()
      .trim()
      .min(1, "Enter an email subject.")
      .max(200, "Subject must be 200 characters or fewer."),
    body: z
      .string()
      .trim()
      .min(1, "Enter an email body.")
      .max(10000, "Body must be 10,000 characters or fewer."),
    isActive: z.boolean().optional(),
  })
  .strict();

export const emailTemplateUpdateSchema = z
  .object({
    expectedUpdatedAt: z.string().datetime(),
    name: z
      .string()
      .trim()
      .min(2, "Enter a template name.")
      .max(100, "Template name must be 100 characters or fewer.")
      .optional(),
    type: z.enum(emailTemplateTypes).optional(),
    subject: z
      .string()
      .trim()
      .min(1, "Enter an email subject.")
      .max(200, "Subject must be 200 characters or fewer.")
      .optional(),
    body: z
      .string()
      .trim()
      .min(1, "Enter an email body.")
      .max(10000, "Body must be 10,000 characters or fewer.")
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const sendEmailSchema = z
  .object({
    candidateId: z.string().trim().min(1, "Select a candidate.").max(100),
    applicationId: z
      .string()
      .trim()
      .max(100)
      .nullish()
      .transform((value) => (value ? value : undefined)),
    templateId: z
      .string()
      .trim()
      .max(100)
      .nullish()
      .transform((value) => (value ? value : undefined)),
    subject: z
      .string()
      .trim()
      .min(1, "Enter an email subject.")
      .max(200, "Subject must be 200 characters or fewer."),
    body: z
      .string()
      .trim()
      .min(1, "Enter an email body.")
      .max(10000, "Body must be 10,000 characters or fewer."),
    idempotencyKey: z
      .string()
      .trim()
      .max(150)
      .nullish()
      .transform((value) => (value ? value : undefined)),
  })
  .strict();

export type EmailTemplateCreateInput = z.infer<
  typeof emailTemplateCreateSchema
>;
export type EmailTemplateUpdateInput = z.infer<
  typeof emailTemplateUpdateSchema
>;
export type SendEmailInput = z.infer<typeof sendEmailSchema>;
