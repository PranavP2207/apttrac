import "server-only";
import { z } from "zod";

const resolvedNextAuthUrl =
  process.env.NEXTAUTH_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : undefined);

export const env = z
  .object({
    DATABASE_URL: z.string().min(1),
    NEXTAUTH_URL: z.string().url(),
    NEXTAUTH_SECRET: z
      .string()
      .min(32, "Run npm run env:setup to create the authentication secret"),
  })
  .parse({
    DATABASE_URL: process.env.DATABASE_URL,
    NEXTAUTH_URL: resolvedNextAuthUrl,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
  });
