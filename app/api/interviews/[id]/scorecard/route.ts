import { mutation } from "@/lib/mutations";
import { upsertScorecard } from "@/features/scorecards/service";

async function handle(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return mutation(
    request,
    (data, user) => upsertScorecard(id, data, user),
    200,
    ["ADMIN", "RECRUITER", "HIRING_MANAGER"],
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(request, context);
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handle(request, context);
}
