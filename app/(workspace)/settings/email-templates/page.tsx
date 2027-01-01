import { requirePageUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listEmailTemplates } from "@/features/email/queries";
import { EmailTemplatesManager } from "@/features/email/components/email-templates-manager";
import { AccessRestricted } from "@/components/shared/access-restricted";
import { PageHeader } from "@/components/shared/page-header";
import { SettingsNav } from "@/features/settings/components/settings-nav";

export default async function EmailTemplatesPage() {
  const user = await requirePageUser();
  if (user.role === "HIRING_MANAGER") return <AccessRestricted />;

  const [templates, company] = await Promise.all([
    listEmailTemplates(false),
    db.company.findUnique({
      where: { id: "singleton" },
      select: { name: true, timezone: true },
    }),
  ]);

  return (
    <>
      <PageHeader
        title="Email templates"
        description="Standardize candidate messages with dynamic placeholders. All deliveries are simulated locally."
      />
      <SettingsNav role={user.role} />
      <EmailTemplatesManager
        templates={templates.map((t) => ({
          id: t.id,
          name: t.name,
          type: t.type,
          subject: t.subject,
          body: t.body,
          isActive: t.isActive,
          updatedAt: t.updatedAt.toISOString(),
        }))}
        companyName={company?.name || "AptTraC"}
        senderName={user.name}
        timezone={company?.timezone || "UTC"}
      />
    </>
  );
}
