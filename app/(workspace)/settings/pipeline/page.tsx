import { requirePageUser } from "@/lib/auth/session";
import { listDefaultPipelineStages } from "@/features/settings/queries";
import { SettingsNav } from "@/features/settings/components/settings-nav";
import { DefaultPipelineEditor } from "@/features/settings/components/default-pipeline-editor";
import { AccessRestricted } from "@/components/shared/access-restricted";
import { PageHeader } from "@/components/shared/page-header";

export default async function DefaultPipelineSettingsPage() {
  const user = await requirePageUser();
  if (user.role !== "ADMIN") return <AccessRestricted />;

  const stages = await listDefaultPipelineStages();

  return (
    <>
      <PageHeader
        title="Default pipeline"
        description="Define the starting stages copied into every newly created job."
      />
      <SettingsNav role={user.role} />
      <DefaultPipelineEditor
        initialStages={stages.map((stage) => ({
          id: stage.id,
          name: stage.name,
          kind: stage.kind,
          color: stage.color,
          position: stage.position,
        }))}
      />
    </>
  );
}
