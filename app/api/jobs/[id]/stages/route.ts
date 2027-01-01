import { mutation } from "@/lib/mutations";
import { updateJobStages } from "@/features/pipeline/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return mutation(request, (data, user) => updateJobStages(id, data, user));
}
