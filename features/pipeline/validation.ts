import { z } from "zod";

export const stageColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color like #6366f1");

export const stageReasonSchema = z
  .string()
  .trim()
  .max(500, "Keep the reason under 500 characters")
  .optional();

export const moveStageSchema = z
  .object({
    targetStageId: z.string().min(1, "Choose a target stage").max(100),
    targetPosition: z.number().int().min(0).max(100_000).optional(),
    expectedVersion: z.number().int().min(0).max(2_147_483_647),
    reason: stageReasonSchema,
  })
  .strict();

export const stageItemSchema = z
  .object({
    id: z.string().min(1).max(100).optional(),
    name: z
      .string()
      .trim()
      .min(1, "Enter a stage name")
      .max(60, "Keep stage names under 61 characters"),
    kind: z.literal("CUSTOM").optional(),
    color: stageColorSchema,
    position: z.number().int().min(0).max(1000),
  })
  .strict();

export const updateStagesSchema = z
  .object({
    expectedPipelineVersion: z.number().int().min(0).max(2_147_483_647),
    stages: z
      .array(stageItemSchema)
      .min(3, "A pipeline must keep Applied, Hired, and Rejected stages.")
      .max(30, "Use up to 30 active stages per job."),
    retireStageIds: z
      .array(z.string().min(1).max(100))
      .max(30)
      .optional()
      .default([]),
  })
  .strict();

export const jobBulkMoveStageSchema = z
  .object({
    action: z.literal("move-stage"),
    applicationIds: z
      .array(z.string().min(1).max(100))
      .min(1, "Select at least one application")
      .max(100, "Select up to 100 applications at once"),
    targetStageId: z.string().min(1, "Choose a target stage").max(100),
    reason: stageReasonSchema,
  })
  .strict();

export const jobBulkRejectSchema = z
  .object({
    action: z.literal("reject"),
    applicationIds: z
      .array(z.string().min(1).max(100))
      .min(1, "Select at least one application")
      .max(100, "Select up to 100 applications at once"),
    reason: stageReasonSchema,
  })
  .strict();

export const jobBulkApplicationsSchema = z.discriminatedUnion("action", [
  jobBulkMoveStageSchema,
  jobBulkRejectSchema,
]);

export type MoveStageInput = z.infer<typeof moveStageSchema>;
export type StageItemInput = z.infer<typeof stageItemSchema>;
export type UpdateStagesInput = z.infer<typeof updateStagesSchema>;
export type JobBulkApplicationsInput = z.infer<
  typeof jobBulkApplicationsSchema
>;
