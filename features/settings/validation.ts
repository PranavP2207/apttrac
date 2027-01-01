import { z } from "zod";
import { isValidTimeZone } from "@/lib/dates";

export const stageKinds = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "ASSESSMENT",
  "OFFER",
  "HIRED",
  "REJECTED",
  "CUSTOM",
] as const;

export const userRoles = ["ADMIN", "RECRUITER", "HIRING_MANAGER"] as const;

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color like #6366f1");

const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters")
  .refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "Password must be at most 72 UTF-8 bytes",
  );

function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isSafeLogoUrl(value: string): boolean {
  if (isSafeHttpUrl(value)) return true;
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  if (value.includes("\\")) return false;
  return !/[\s\u0000-\u001f\u007f]/.test(value);
}

export const companySettingsSchema = z
  .object({
    expectedUpdatedAt: z.string().datetime(),
    name: z
      .string()
      .trim()
      .min(2, "Enter a company name (at least 2 characters)")
      .max(120, "Keep the company name under 121 characters"),
    website: z
      .string()
      .trim()
      .max(300, "Keep the website URL under 301 characters")
      .refine(
        (value) => value === "" || isSafeHttpUrl(value),
        "Enter a valid http:// or https:// URL",
      )
      .optional(),
    logoUrl: z
      .string()
      .trim()
      .max(500, "Keep the logo URL under 501 characters")
      .refine(
        (value) => value === "" || isSafeLogoUrl(value),
        "Enter a valid http(s) URL or a relative path starting with /",
      )
      .optional(),
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .max(254, "Keep the contact email under 255 characters")
      .refine(
        (value) => value === "" || z.string().email().safeParse(value).success,
        "Enter a valid email address",
      )
      .optional(),
    careersHeadline: z
      .string()
      .trim()
      .max(160, "Keep the careers headline under 161 characters")
      .optional(),
    careersDescription: z
      .string()
      .trim()
      .max(2000, "Keep the careers description under 2,001 characters")
      .optional(),
    timezone: z
      .string()
      .trim()
      .refine(isValidTimeZone, "Choose a valid IANA timezone"),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, "Use a 3-letter uppercase ISO currency code"),
  })
  .strict();

export const defaultPipelineStageItemSchema = z
  .object({
    id: z.string().min(1).max(100).optional(),
    name: z
      .string()
      .trim()
      .min(1, "Enter a stage name")
      .max(60, "Keep stage names under 61 characters"),
    kind: z.enum(stageKinds).optional(),
    color: hexColorSchema,
    position: z.number().int().min(0).max(1000),
  })
  .strict();

export const defaultPipelineStagesSchema = z
  .object({
    stages: z
      .array(defaultPipelineStageItemSchema)
      .min(3, "Include at least Applied, Hired, and Rejected stages.")
      .max(30, "Use up to 30 default pipeline stages."),
  })
  .strict();

export const tagCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter a tag name")
      .max(50, "Keep tag names under 51 characters"),
    color: hexColorSchema,
  })
  .strict();

export const tagUpdateSchema = z
  .object({
    expectedUpdatedAt: z.string().datetime(),
    name: z
      .string()
      .trim()
      .min(1, "Enter a tag name")
      .max(50, "Keep tag names under 51 characters"),
    color: hexColorSchema,
  })
  .strict();

export const userCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Enter a full name (at least 2 characters)")
      .max(120, "Keep the name under 121 characters"),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(254, "Keep the email under 255 characters")
      .email("Enter a valid email address"),
    role: z.enum(userRoles),
    password: passwordSchema,
  })
  .strict();

export const userUpdateSchema = z
  .object({
    expectedUpdatedAt: z.string().datetime(),
    name: z
      .string()
      .trim()
      .min(2, "Enter a full name (at least 2 characters)")
      .max(120, "Keep the name under 121 characters")
      .optional(),
    role: z.enum(userRoles).optional(),
    isActive: z.boolean().optional(),
    newPassword: z.union([z.literal(""), passwordSchema]).optional(),
  })
  .strict();

export type CompanySettingsInput = z.infer<typeof companySettingsSchema>;
export type DefaultPipelineStageItemInput = z.infer<
  typeof defaultPipelineStageItemSchema
>;
export type DefaultPipelineStagesInput = z.infer<
  typeof defaultPipelineStagesSchema
>;
export type TagCreateInput = z.infer<typeof tagCreateSchema>;
export type TagUpdateInput = z.infer<typeof tagUpdateSchema>;
export type UserCreateInput = z.infer<typeof userCreateSchema>;
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;
