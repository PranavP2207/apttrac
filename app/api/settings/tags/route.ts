import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { mutation } from "@/lib/mutations";
import { listSettingsTags } from "@/features/settings/queries";
import { createTag } from "@/features/settings/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const tags = await listSettingsTags();
    return NextResponse.json(
      { tags },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  return mutation(request, (data, user) => createTag(data, user), 201, [
    "ADMIN",
    "RECRUITER",
  ]);
}
