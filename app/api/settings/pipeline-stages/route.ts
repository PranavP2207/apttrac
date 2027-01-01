import { mutation } from "@/lib/mutations";
import { updateDefaultPipelineStages } from "@/features/settings/service";

export async function PUT(request: Request) {
  return mutation(
    request,
    (data, user) => updateDefaultPipelineStages(data, user),
    200,
    ["ADMIN"],
  );
}
