import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { assertRole } from "@/lib/auth/permissions";
import { AccessError, requireUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { reparseResume } from "@/features/resumes/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ attachmentId: string }> },
) {
  try {
    const user = await requireUser();
    assertRole(user, ["ADMIN", "RECRUITER"]);
    if (request.headers.get("origin") !== new URL(env.NEXTAUTH_URL).origin) {
      throw new AccessError(403, "Open this action in AptTraC and try again.");
    }
    const { attachmentId } = await context.params;
    const result = await reparseResume(attachmentId, user);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return apiError(error);
  }
}
