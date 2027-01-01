import { requirePageUser } from "@/lib/auth/session";
import {
  getCompanySettings,
  listAdminUsers,
} from "@/features/settings/queries";
import { SettingsNav } from "@/features/settings/components/settings-nav";
import { UsersManager } from "@/features/settings/components/users-manager";
import { AccessRestricted } from "@/components/shared/access-restricted";
import { PageHeader } from "@/components/shared/page-header";

export default async function UsersSettingsPage() {
  const user = await requirePageUser();
  if (user.role !== "ADMIN") return <AccessRestricted />;

  const [users, company] = await Promise.all([
    listAdminUsers(),
    getCompanySettings(),
  ]);

  return (
    <>
      <PageHeader
        title="Users"
        description="Add team members, assign roles, reset passwords, and control workspace access."
      />
      <SettingsNav role={user.role} />
      <UsersManager
        initialUsers={users}
        currentUserId={user.id}
        timezone={company.timezone}
      />
    </>
  );
}
