import { z } from "zod";
import { isValidTimeZone, zonedLocalToUtc } from "@/lib/dates";

export const interviewModes = ["ONLINE", "ONSITE"] as const;

function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

const interviewBaseShape = {
  title: z.string().trim().min(1, "Enter an interview title").max(150),
  interviewerId: z.string().min(1, "Choose an interviewer").max(100),
  startsAtLocal: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Enter a valid start time"),
  endsAtLocal: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Enter a valid end time"),
  timezone: z
    .string()
    .trim()
    .min(1, "Choose a timezone")
    .max(100)
    .refine(isValidTimeZone, "Choose a valid IANA timezone"),
  mode: z.enum(interviewModes),
  meetingUrl: z.string().trim().max(500).optional().nullable(),
  location: z.string().trim().max(300).optional().nullable(),
};

type InterviewScheduleFields = {
  startsAtLocal: string;
  endsAtLocal: string;
  timezone: string;
  mode: (typeof interviewModes)[number];
  meetingUrl?: string | null;
  location?: string | null;
};

function refineInterviewSchedule(
  data: InterviewScheduleFields,
  ctx: z.RefinementCtx,
) {
  let startsAt: Date | null = null;
  let endsAt: Date | null = null;

  if (isValidTimeZone(data.timezone)) {
    try {
      startsAt = zonedLocalToUtc(data.startsAtLocal, data.timezone);
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["startsAtLocal"],
        message:
          error instanceof Error ? error.message : "Enter a valid start time",
      });
    }

    try {
      endsAt = zonedLocalToUtc(data.endsAtLocal, data.timezone);
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAtLocal"],
        message:
          error instanceof Error ? error.message : "Enter a valid end time",
      });
    }

    if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAtLocal"],
        message: "End time must be after start time.",
      });
    }
  }

  if (data.mode === "ONLINE") {
    const url = data.meetingUrl?.trim() ?? "";
    if (!url || !isValidHttpUrl(url)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["meetingUrl"],
        message: "Enter a valid http(s) meeting URL.",
      });
    }
  } else {
    const location = data.location?.trim() ?? "";
    if (!location) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["location"],
        message: "Enter an interview location.",
      });
    }
  }
}

export const interviewCreateSchema = z
  .object({
    applicationId: z.string().min(1, "Choose an application").max(100),
    ...interviewBaseShape,
  })
  .strict()
  .superRefine(refineInterviewSchedule);

export const interviewRescheduleSchema = z
  .object({
    action: z.literal("reschedule"),
    expectedUpdatedAt: z.string().datetime(),
    ...interviewBaseShape,
  })
  .strict();

export const interviewCompleteSchema = z
  .object({
    action: z.literal("complete"),
    expectedUpdatedAt: z.string().datetime(),
  })
  .strict();

export const interviewCancelSchema = z
  .object({
    action: z.literal("cancel"),
    expectedUpdatedAt: z.string().datetime(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const interviewPatchSchema = z
  .discriminatedUnion("action", [
    interviewRescheduleSchema,
    interviewCompleteSchema,
    interviewCancelSchema,
  ])
  .superRefine((data, ctx) => {
    if (data.action === "reschedule") {
      refineInterviewSchedule(data, ctx);
    }
  });

export type InterviewCreateInput = z.infer<typeof interviewCreateSchema>;
export type InterviewPatchInput = z.infer<typeof interviewPatchSchema>;
