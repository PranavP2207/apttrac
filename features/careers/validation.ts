import { z } from "zod";

export const publicApplicationSchema = z
  .object({
    jobSlug: z.string().trim().min(1, "Select an open role.").max(160),
    name: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(120, "Full name must be 120 characters or fewer."),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Enter a valid email address.")
      .max(254, "Email address must be 254 characters or fewer."),
    phone: z
      .string()
      .trim()
      .max(40, "Phone number must be 40 characters or fewer.")
      .optional()
      .default(""),
    linkedinUrl: z
      .string()
      .trim()
      .max(500, "LinkedIn URL must be 500 characters or fewer.")
      .optional()
      .default("")
      .refine((value) => {
        if (!value) return true;
        try {
          const url = new URL(value);
          return (
            (url.protocol === "https:" || url.protocol === "http:") &&
            !url.username &&
            !url.password
          );
        } catch {
          return false;
        }
      }, "Enter a valid http:// or https:// URL."),
    coverLetter: z
      .string()
      .trim()
      .max(5000, "Cover letter must be 5,000 characters or fewer.")
      .optional()
      .default(""),
  })
  .strict();

export type PublicApplicationInput = z.infer<typeof publicApplicationSchema>;
