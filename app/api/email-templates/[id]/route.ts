import { mutation } from "@/lib/mutations";
import { updateEmailTemplate } from "@/features/email/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return mutation(request, (data, user) => updateEmailTemplate(id, data, user));
}
