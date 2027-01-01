import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { assertRole } from "@/lib/auth/permissions";
import { AccessError, requireUser } from "@/lib/auth/session";
import { isAllowedOrigin } from "@/lib/origin";
import { recalculateApplicationMatch } from "@/features/resumes/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    assertRole(user, ["ADMIN", "RECRUITER"]);
    if (!isAllowedOrigin(request.headers.get("origin"))) {
      throw new AccessError(403, "Open this action in AptTraC and try again.");
    }
    const { id } = await context.params;
    const result = await recalculateApplicationMatch(id, user);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return apiError(error);
  }
}
