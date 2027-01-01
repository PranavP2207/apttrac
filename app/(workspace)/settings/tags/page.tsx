import { requirePageUser } from "@/lib/auth/session";
import { listSettingsTags } from "@/features/settings/queries";
import { SettingsNav } from "@/features/settings/components/settings-nav";
import { TagsManager } from "@/features/settings/components/tags-manager";
import { AccessRestricted } from "@/components/shared/access-restricted";
import { PageHeader } from "@/components/shared/page-header";

export default async function TagsSettingsPage() {
  const user = await requirePageUser();
  if (user.role === "HIRING_MANAGER") return <AccessRestricted />;

  const tags = await listSettingsTags();

  return (
    <>
      <PageHeader
        title="Tags"
        description="Create, edit, and clean up shared labels used to organize candidates."
      />
      <SettingsNav role={user.role} />
      <TagsManager
        initialTags={tags.map((tag) => ({
          id: tag.id,
          name: tag.name,
          color: tag.color,
          updatedAt: tag.updatedAt,
          candidateCount: tag._count.candidates,
        }))}
      />
    </>
  );
}
