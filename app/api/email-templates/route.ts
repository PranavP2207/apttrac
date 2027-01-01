import { NextResponse, type NextRequest } from "next/server";
import { apiError } from "@/lib/api";
import { mutation } from "@/lib/mutations";
import { listEmailTemplates } from "@/features/email/queries";
import { createEmailTemplate } from "@/features/email/service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const activeOnly =
      request.nextUrl.searchParams.get("activeOnly") === "true";
    const templates = await listEmailTemplates(activeOnly);
    return NextResponse.json(
      { templates },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  return mutation(
    request,
    (data, user) => createEmailTemplate(data, user),
    201,
  );
}
