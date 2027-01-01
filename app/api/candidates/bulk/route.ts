import { mutation } from "@/lib/mutations";
import { bulkCandidateAction } from "@/features/candidates/service";
export async function POST(request: Request) {
  return mutation(request, bulkCandidateAction);
}
