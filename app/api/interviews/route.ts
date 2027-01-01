import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { mutation } from "@/lib/mutations";
import { getInterviewsWorkspaceData } from "@/features/interviews/queries";
import { createInterview } from "@/features/interviews/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getInterviewsWorkspaceData();
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  return mutation(request, createInterview, 201, [
    "ADMIN",
    "RECRUITER",
    "HIRING_MANAGER",
  ]);
}
