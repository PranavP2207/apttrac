import "server-only";
import { env } from "@/lib/env";

// Allow requests from the configured NEXTAUTH_URL origin as well as Vercel's
// generated production and preview deployment URLs.
export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  try {
    const allowed = new Set<string>([new URL(env.NEXTAUTH_URL).origin]);
    if (process.env.VERCEL === "1") {
      if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
        allowed.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
      }
      if (process.env.VERCEL_URL) {
        allowed.add(`https://${process.env.VERCEL_URL}`);
      }
    }
    return allowed.has(origin);
  } catch {
    return false;
  }
}
