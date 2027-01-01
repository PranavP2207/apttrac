import "server-only";
import type { Prisma, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { jobScope } from "@/lib/auth/permissions";
import { requireUser } from "@/lib/auth/session";

export type MentionableUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  assignedJobIds: string[];
};

export async function getMentionableUsers(
  candidateId?: string,
): Promise<MentionableUser[]> {
  const user = await requireUser();
  const jobWhere: Prisma.JobWhereInput = {
    ...jobScope(user),
    ...(candidateId ? { applications: { some: { candidateId } } } : {}),
  };

  const users = await db.user.findMany({
    where: { isActive: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      jobMemberships: {
        where: { job: jobWhere },
        select: { jobId: true },
      },
    },
  });

  return users.map((entry) => ({
    id: entry.id,
    name: entry.name,
    email: entry.email,
    role: entry.role,
    assignedJobIds: entry.jobMemberships.map((membership) => membership.jobId),
  }));
}
