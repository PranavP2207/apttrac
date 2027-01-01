import { mutation } from "@/lib/mutations";
import { moveApplicationStage } from "@/features/pipeline/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return mutation(request, (data, user) =>
    moveApplicationStage(id, data, user),
  );
}
