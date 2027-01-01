import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { assertRole } from "@/lib/auth/permissions";
import { AccessError, requireUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { DomainError } from "@/lib/errors";
import { sendCandidateEmail } from "@/features/email/service";

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    assertRole(user, ["ADMIN", "RECRUITER"]);
    if (request.headers.get("origin") !== new URL(env.NEXTAUTH_URL).origin) {
      throw new AccessError(403, "Open this action in AptTraC and try again.");
    }
    if (!request.headers.get("content-type")?.includes("application/json")) {
      throw new DomainError(400, "Send a JSON request.");
    }
    if (Number(request.headers.get("content-length") || 0) > 100_000) {
      throw new DomainError(400, "This request is too large.");
    }
    let data: unknown;
    try {
      data = await request.json();
    } catch {
      throw new DomainError(400, "Invalid JSON request.");
    }
    const result = await sendCandidateEmail(data, user);
    return NextResponse.json(result.email, {
      status: result.duplicate ? 200 : 201,
    });
  } catch (error) {
    return apiError(error);
  }
}
