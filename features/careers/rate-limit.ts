import "server-only";

export const PUBLIC_APPLICATION_RATE_LIMIT = {
  maxRequests: 20,
  windowMs: 10 * 60 * 1000,
} as const;

const MAX_TRACKED_KEYS = 5000;
const submissions = new Map<string, number[]>();

export function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

// Local, single-process sliding window. A distributed deployment needs a shared store.
export function consumePublicApplicationRateLimit(
  key: string,
  now = Date.now(),
): { allowed: boolean; retryAfterSeconds: number } {
  const windowStart = now - PUBLIC_APPLICATION_RATE_LIMIT.windowMs;
  const existing = submissions.get(key);
  const recent = existing
    ? existing.filter((timestamp) => timestamp > windowStart)
    : [];

  if (recent.length >= PUBLIC_APPLICATION_RATE_LIMIT.maxRequests) {
    submissions.set(key, recent);
    const oldest = recent[0] ?? now;
    const retryAfterMs = Math.max(
      1000,
      oldest + PUBLIC_APPLICATION_RATE_LIMIT.windowMs - now,
    );
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  if (submissions.size >= MAX_TRACKED_KEYS && !submissions.has(key)) {
    const oldestKey = submissions.keys().next().value;
    if (oldestKey !== undefined) {
      submissions.delete(oldestKey);
    }
  }

  recent.push(now);
  submissions.set(key, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}
