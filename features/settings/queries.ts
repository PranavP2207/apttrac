import "server-only";
import type { Role, StageKind } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { assertRole } from "@/lib/auth/permissions";
import { DomainError } from "@/lib/errors";

export type CompanySettings = {
  id: string;
  name: string;
  website: string | null;
  logoUrl: string | null;
  contactEmail: string | null;
  careersHeadline: string | null;
  careersDescription: string | null;
  timezone: string;
  currency: string;
  createdAt: string;
  updatedAt: string;
};

export type DefaultPipelineStageItem = {
  id: string;
  name: string;
  kind: StageKind;
  position: number;
  color: string;
  createdAt: string;
  updatedAt: string;
};

export type SettingsTagItem = {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  updatedAt: string;
  _count: { candidates: number };
};

export type AdminUserItem = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SettingsOverviewCounts = {
  companyName: string;
  stageCount: number;
  tagCount: number;
  activeUserCount: number;
  totalUserCount: number;
  templateCount: number;
};

export const companySettingsSelect = {
  id: true,
  name: true,
  website: true,
  logoUrl: true,
  contactEmail: true,
  careersHeadline: true,
  careersDescription: true,
  timezone: true,
  currency: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const defaultPipelineStageSelect = {
  id: true,
  name: true,
  kind: true,
  position: true,
  color: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const settingsTagSelect = {
  id: true,
  name: true,
  color: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { candidates: true } },
} as const;

export const adminUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function serializeCompanySettings(company: {
  id: string;
  name: string;
  website: string | null;
  logoUrl: string | null;
  contactEmail: string | null;
  careersHeadline: string | null;
  careersDescription: string | null;
  timezone: string;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
}): CompanySettings {
  return {
    ...company,
    createdAt: company.createdAt.toISOString(),
    updatedAt: company.updatedAt.toISOString(),
  };
}

export function serializeDefaultPipelineStage(stage: {
  id: string;
  name: string;
  kind: StageKind;
  position: number;
  color: string;
  createdAt: Date;
  updatedAt: Date;
}): DefaultPipelineStageItem {
  return {
    ...stage,
    createdAt: stage.createdAt.toISOString(),
    updatedAt: stage.updatedAt.toISOString(),
  };
}

export function serializeSettingsTag(tag: {
  id: string;
  name: string;
  color: string;
  createdAt: Date;
  updatedAt: Date;
  _count: { candidates: number };
}): SettingsTagItem {
  return {
    ...tag,
    createdAt: tag.createdAt.toISOString(),
    updatedAt: tag.updatedAt.toISOString(),
  };
}

export function serializeAdminUser(user: {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): AdminUserItem {
  return {
    ...user,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export async function getCompanySettings(): Promise<CompanySettings> {
  assertRole(await requireUser(), ["ADMIN"]);
  const company = await db.company.findUnique({
    where: { id: "singleton" },
    select: companySettingsSelect,
  });
  if (!company) {
    throw new DomainError(404, "Company settings not found.");
  }
  return serializeCompanySettings(company);
}

export async function listDefaultPipelineStages(): Promise<
  DefaultPipelineStageItem[]
> {
  assertRole(await requireUser(), ["ADMIN"]);
  const stages = await db.pipelineStageTemplate.findMany({
    where: { companyId: "singleton" },
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: defaultPipelineStageSelect,
  });
  return stages.map(serializeDefaultPipelineStage);
}

export async function listSettingsTags(): Promise<SettingsTagItem[]> {
  assertRole(await requireUser(), ["ADMIN", "RECRUITER"]);
  const tags = await db.tag.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: settingsTagSelect,
  });
  return tags.map(serializeSettingsTag);
}

export async function listAdminUsers(): Promise<AdminUserItem[]> {
  assertRole(await requireUser(), ["ADMIN"]);
  const users = await db.user.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: adminUserSelect,
  });
  return users.map(serializeAdminUser);
}

export async function getSettingsOverviewCounts(): Promise<SettingsOverviewCounts> {
  assertRole(await requireUser(), ["ADMIN"]);
  const [
    company,
    stageCount,
    tagCount,
    activeUserCount,
    totalUserCount,
    templateCount,
  ] = await Promise.all([
    db.company.findUnique({
      where: { id: "singleton" },
      select: { name: true },
    }),
    db.pipelineStageTemplate.count({ where: { companyId: "singleton" } }),
    db.tag.count(),
    db.user.count({ where: { isActive: true } }),
    db.user.count(),
    db.emailTemplate.count(),
  ]);
  return {
    companyName: company?.name ?? "Company",
    stageCount,
    tagCount,
    activeUserCount,
    totalUserCount,
    templateCount,
  };
}
