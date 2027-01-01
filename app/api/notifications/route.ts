import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { apiError } from "@/lib/api";
import { getUserNotifications } from "@/features/notifications/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireUser();
    const data = await getUserNotifications(user.id);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
