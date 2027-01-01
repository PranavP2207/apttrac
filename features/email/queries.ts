import "server-only";
import type { EmailTemplateType } from "@prisma/client";
import { db } from "@/lib/db";
import { assertRole } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";

export type EmailTemplateSummary = {
  id: string;
  name: string;
  type: EmailTemplateType;
  subject: string;
  body: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export async function listEmailTemplates(
  activeOnly = false,
): Promise<EmailTemplateSummary[]> {
  const user = await requireUser();
  assertRole(user, ["ADMIN", "RECRUITER"]);

  return db.emailTemplate.findMany({
    where: activeOnly ? { isActive: true } : undefined,
    orderBy: [{ type: "asc" }, { name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      type: true,
      subject: true,
      body: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}
