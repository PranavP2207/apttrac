import { mutation } from "@/lib/mutations";
import { patchInterview } from "@/features/interviews/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return mutation(
    request,
    (data, user) => patchInterview(id, data, user),
    200,
    ["ADMIN", "RECRUITER", "HIRING_MANAGER"],
  );
}
