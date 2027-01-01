import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { mutation } from "@/lib/mutations";
import { listAdminUsers } from "@/features/settings/queries";
import { createAdminUser } from "@/features/settings/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const users = await listAdminUsers();
    return NextResponse.json(
      { users },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  return mutation(request, (data, user) => createAdminUser(data, user), 201, [
    "ADMIN",
  ]);
}
