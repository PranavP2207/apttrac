import { mutation } from "@/lib/mutations";
import { updateAdminUser } from "@/features/settings/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return mutation(
    request,
    (data, user) => updateAdminUser(id, data, user),
    200,
    ["ADMIN"],
  );
}
