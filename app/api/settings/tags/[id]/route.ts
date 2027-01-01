import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { assertRole } from "@/lib/auth/permissions";
import { AccessError, requireUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { DomainError } from "@/lib/errors";
import { mutation } from "@/lib/mutations";
import { deleteTag, updateTag } from "@/features/settings/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return mutation(request, (data, user) => updateTag(id, data, user), 200, [
    "ADMIN",
    "RECRUITER",
  ]);
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser();
    assertRole(user, ["ADMIN", "RECRUITER"]);
    if (request.headers.get("origin") !== new URL(env.NEXTAUTH_URL).origin) {
      throw new AccessError(403, "Open this action in AptTraC and try again.");
    }
    if (Number(request.headers.get("content-length") || 0) > 100_000) {
      throw new DomainError(400, "This request is too large.");
    }

    const rawBody = await request.text();
    if (rawBody.length > 100_000) {
      throw new DomainError(400, "This request is too large.");
    }
    if (rawBody.trim().length > 0) {
      if (!request.headers.get("content-type")?.includes("application/json")) {
        throw new DomainError(400, "Send a JSON request.");
      }
      try {
        JSON.parse(rawBody);
      } catch {
        throw new DomainError(400, "Invalid JSON request.");
      }
    }

    const { id } = await context.params;
    return NextResponse.json(await deleteTag(id, user), { status: 200 });
  } catch (error) {
    return apiError(error);
  }
}
