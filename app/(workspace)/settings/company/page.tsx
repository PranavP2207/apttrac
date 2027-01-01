import { requirePageUser } from "@/lib/auth/session";
import { getCompanySettings } from "@/features/settings/queries";
import { SettingsNav } from "@/features/settings/components/settings-nav";
import { CompanySettingsForm } from "@/features/settings/components/company-settings-form";
import { AccessRestricted } from "@/components/shared/access-restricted";
import { PageHeader } from "@/components/shared/page-header";

export default async function CompanySettingsPage() {
  const user = await requirePageUser();
  if (user.role !== "ADMIN") return <AccessRestricted />;

  const company = await getCompanySettings();

  return (
    <>
      <PageHeader
        title="Company settings"
        description="Keep your workspace identity, timezone, currency, and careers page details up to date."
      />
      <SettingsNav role={user.role} />
      <CompanySettingsForm initialCompany={company} />
    </>
  );
}
