import { mutation } from "@/lib/mutations";
import { updateCompanySettings } from "@/features/settings/service";

export async function PATCH(request: Request) {
  return mutation(
    request,
    (data, user) => updateCompanySettings(data, user),
    200,
    ["ADMIN"],
  );
}
