import { z } from "zod";

const ratingSchema = z
  .number({ invalid_type_error: "Choose a rating from 1 to 5." })
  .int("Rating must be a whole number.")
  .min(1, "Choose a rating from 1 to 5.")
  .max(5, "Choose a rating from 1 to 5.");

export const scorecardSchema = z
  .object({
    technicalRating: ratingSchema,
    communicationRating: ratingSchema,
    cultureFitRating: ratingSchema,
    comments: z.string().trim().max(4000).optional().nullable(),
  })
  .strict();

export type ScorecardInput = z.infer<typeof scorecardSchema>;
