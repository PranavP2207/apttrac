import { mutation } from "@/lib/mutations";
import { setNotificationReadState } from "@/features/notifications/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return mutation(
    request,
    (data, user) => setNotificationReadState(id, data, user),
    200,
    ["ADMIN", "RECRUITER", "HIRING_MANAGER"],
  );
}
