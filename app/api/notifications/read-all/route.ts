import { mutation } from "@/lib/mutations";
import { markAllNotificationsRead } from "@/features/notifications/service";

export async function POST(request: Request) {
  return mutation(
    request,
    (_data, user) => markAllNotificationsRead(user),
    200,
    ["ADMIN", "RECRUITER", "HIRING_MANAGER"],
  );
}
