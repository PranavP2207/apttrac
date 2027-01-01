import "server-only";
import { randomUUID } from "node:crypto";
import type { StageKind } from "@prisma/client";
import { hash } from "bcryptjs";
import { db } from "@/lib/db";
import { assertRole } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { DomainError } from "@/lib/errors";
import { checkRevision, nextRevision } from "@/lib/mutations";
import {
  adminUserSelect,
  companySettingsSelect,
  defaultPipelineStageSelect,
  serializeAdminUser,
  serializeCompanySettings,
  serializeDefaultPipelineStage,
  serializeSettingsTag,
  settingsTagSelect,
  type AdminUserItem,
  type CompanySettings,
  type DefaultPipelineStageItem,
  type SettingsTagItem,
} from "./queries";
import {
  companySettingsSchema,
  defaultPipelineStagesSchema,
  tagCreateSchema,
  tagUpdateSchema,
  userCreateSchema,
  userUpdateSchema,
} from "./validation";

const CORE_STAGE_KINDS: ReadonlySet<StageKind> = new Set([
  "APPLIED",
  "HIRED",
  "REJECTED",
]);

function nullableText(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  return value === "" ? null : value;
}

export async function updateCompanySettings(
  raw: unknown,
  user: CurrentUser,
): Promise<{ company: CompanySettings }> {
  assertRole(user, ["ADMIN"]);
  const input = companySettingsSchema.parse(raw);

  return db.$transaction(async (tx) => {
    const existing = await tx.company.findUnique({
      where: { id: "singleton" },
      select: companySettingsSelect,
    });
    if (!existing) {
      throw new DomainError(404, "Company settings not found.");
    }
    checkRevision(existing.updatedAt, input.expectedUpdatedAt);

    const website = nullableText(input.website);
    const logoUrl = nullableText(input.logoUrl);
    const contactEmail = nullableText(input.contactEmail);
    const careersHeadline = nullableText(input.careersHeadline);
    const careersDescription = nullableText(input.careersDescription);

    const data = {
      name: input.name,
      timezone: input.timezone,
      currency: input.currency,
      ...(website !== undefined ? { website } : {}),
      ...(logoUrl !== undefined ? { logoUrl } : {}),
      ...(contactEmail !== undefined ? { contactEmail } : {}),
      ...(careersHeadline !== undefined ? { careersHeadline } : {}),
      ...(careersDescription !== undefined ? { careersDescription } : {}),
    };

    const updated = await tx.company.updateMany({
      where: { id: "singleton", updatedAt: existing.updatedAt },
      data: {
        ...data,
        updatedAt: nextRevision(existing.updatedAt),
      },
    });
    if (!updated.count) {
      throw new DomainError(
        409,
        "Someone changed this record. Refresh the page before saving again.",
      );
    }

    const saved = await tx.company.findUniqueOrThrow({
      where: { id: "singleton" },
      select: companySettingsSelect,
    });

    const changedFields = (
      [
        "name",
        "website",
        "logoUrl",
        "contactEmail",
        "careersHeadline",
        "careersDescription",
        "timezone",
        "currency",
      ] as const
    ).filter((field) => saved[field] !== existing[field]);

    await tx.activity.create({
      data: {
        actorId: user.id,
        entityType: "COMPANY",
        entityId: "singleton",
        action: "COMPANY_UPDATED",
        description: `Updated company settings for ${saved.name}`,
        metadata: { changedFields },
      },
    });

    return { company: serializeCompanySettings(saved) };
  });
}

export async function updateDefaultPipelineStages(
  raw: unknown,
  user: CurrentUser,
): Promise<{ stages: DefaultPipelineStageItem[] }> {
  assertRole(user, ["ADMIN"]);
  const input = defaultPipelineStagesSchema.parse(raw);

  return db.$transaction(async (tx) => {
    const company = await tx.company.findUnique({
      where: { id: "singleton" },
      select: { id: true },
    });
    if (!company) {
      throw new DomainError(404, "Company settings not found.");
    }

    const existingStages = await tx.pipelineStageTemplate.findMany({
      where: { companyId: "singleton" },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: defaultPipelineStageSelect,
    });
    const existingById = new Map(existingStages.map((s) => [s.id, s]));

    const normalizedStages = input.stages
      .map((item, idx) => ({ item, idx, trimmedName: item.name.trim() }))
      .sort((a, b) => a.item.position - b.item.position || a.idx - b.idx);

    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const coreCounts: Record<"APPLIED" | "HIRED" | "REJECTED", number> = {
      APPLIED: 0,
      HIRED: 0,
      REJECTED: 0,
    };

    for (const entry of normalizedStages) {
      const { item, trimmedName } = entry;
      if (!trimmedName) {
        throw new DomainError(400, "Stage names cannot be empty.");
      }
      const lower = trimmedName.toLowerCase();
      if (seenNames.has(lower)) {
        throw new DomainError(
          400,
          `Stage name "${trimmedName}" is already used in the default pipeline.`,
        );
      }
      seenNames.add(lower);

      if (item.id) {
        if (seenIds.has(item.id)) {
          throw new DomainError(400, "Duplicate stage ID in request.");
        }
        const existing = existingById.get(item.id);
        if (!existing) {
          throw new DomainError(
            400,
            "One or more stages do not belong to the company default pipeline.",
          );
        }
        if (
          CORE_STAGE_KINDS.has(existing.kind) &&
          item.kind !== undefined &&
          item.kind !== existing.kind
        ) {
          throw new DomainError(
            400,
            `${existing.name} is a required stage and its kind cannot be changed.`,
          );
        }
        if (
          !CORE_STAGE_KINDS.has(existing.kind) &&
          item.kind !== undefined &&
          CORE_STAGE_KINDS.has(item.kind)
        ) {
          throw new DomainError(
            400,
            "Only the existing core stages can use Applied, Hired, or Rejected kinds.",
          );
        }
        if (
          existing.kind === "APPLIED" ||
          existing.kind === "HIRED" ||
          existing.kind === "REJECTED"
        ) {
          coreCounts[existing.kind] += 1;
        }
        seenIds.add(item.id);
      }
    }

    if (
      coreCounts.APPLIED !== 1 ||
      coreCounts.HIRED !== 1 ||
      coreCounts.REJECTED !== 1
    ) {
      throw new DomainError(
        400,
        "The default pipeline must retain exactly one Applied, one Hired, and one Rejected stage.",
      );
    }

    const removedIds = existingStages
      .filter((s) => !seenIds.has(s.id))
      .map((s) => s.id);
    if (removedIds.length > 0) {
      await tx.pipelineStageTemplate.deleteMany({
        where: { companyId: "singleton", id: { in: removedIds } },
      });
    }

    // Rename surviving rows to temporary unique names so swaps and case changes
    // never collide with @@unique([companyId, name]).
    const nonce = randomUUID().slice(0, 8);
    let renamedCount = 0;
    for (const entry of normalizedStages) {
      if (!entry.item.id) continue;
      const existing = existingById.get(entry.item.id)!;
      if (existing.name !== entry.trimmedName) renamedCount += 1;
      await tx.pipelineStageTemplate.update({
        where: { id: existing.id },
        data: { name: `__tmp_${existing.id}_${nonce}` },
      });
    }

    let addedCount = 0;
    for (let position = 0; position < normalizedStages.length; position++) {
      const entry = normalizedStages[position];
      if (entry.item.id) {
        await tx.pipelineStageTemplate.update({
          where: { id: entry.item.id },
          data: {
            name: entry.trimmedName,
            color: entry.item.color,
            position,
          },
        });
      } else {
        addedCount += 1;
        await tx.pipelineStageTemplate.create({
          data: {
            companyId: "singleton",
            name: entry.trimmedName,
            kind: "CUSTOM",
            color: entry.item.color,
            position,
          },
        });
      }
    }

    await tx.activity.create({
      data: {
        actorId: user.id,
        entityType: "COMPANY",
        entityId: "singleton",
        action: "DEFAULT_PIPELINE_UPDATED",
        description: "Updated default pipeline stages",
        metadata: {
          stageCount: normalizedStages.length,
          addedCount,
          renamedCount,
          removedCount: removedIds.length,
        },
      },
    });

    const stages = await tx.pipelineStageTemplate.findMany({
      where: { companyId: "singleton" },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: defaultPipelineStageSelect,
    });

    return { stages: stages.map(serializeDefaultPipelineStage) };
  });
}

export async function createTag(
  raw: unknown,
  user: CurrentUser,
): Promise<{ tag: SettingsTagItem }> {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const input = tagCreateSchema.parse(raw);

  return db.$transaction(async (tx) => {
    const existingTags = await tx.tag.findMany({
      select: { id: true, name: true },
    });
    const lowerName = input.name.toLowerCase();
    if (existingTags.some((t) => t.name.toLowerCase() === lowerName)) {
      throw new DomainError(409, "A tag with this name already exists.");
    }

    const tag = await tx.tag.create({
      data: {
        name: input.name,
        color: input.color,
      },
      select: settingsTagSelect,
    });

    await tx.activity.create({
      data: {
        actorId: user.id,
        entityType: "TAG",
        entityId: tag.id,
        action: "TAG_CREATED",
        description: `Created tag ${tag.name}`,
        metadata: { name: tag.name, color: tag.color },
      },
    });

    return { tag: serializeSettingsTag(tag) };
  });
}

export async function updateTag(
  id: string,
  raw: unknown,
  user: CurrentUser,
): Promise<{ tag: SettingsTagItem }> {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const input = tagUpdateSchema.parse(raw);

  return db.$transaction(async (tx) => {
    const existing = await tx.tag.findUnique({
      where: { id },
      select: settingsTagSelect,
    });
    if (!existing) {
      throw new DomainError(404, "Tag not found.");
    }
    checkRevision(existing.updatedAt, input.expectedUpdatedAt);

    const otherTags = await tx.tag.findMany({
      where: { id: { not: id } },
      select: { id: true, name: true },
    });
    const lowerName = input.name.toLowerCase();
    if (otherTags.some((t) => t.name.toLowerCase() === lowerName)) {
      throw new DomainError(409, "A tag with this name already exists.");
    }

    const updated = await tx.tag.updateMany({
      where: { id, updatedAt: existing.updatedAt },
      data: {
        name: input.name,
        color: input.color,
        updatedAt: nextRevision(existing.updatedAt),
      },
    });
    if (!updated.count) {
      throw new DomainError(
        409,
        "Someone changed this record. Refresh the page before saving again.",
      );
    }

    const saved = await tx.tag.findUniqueOrThrow({
      where: { id },
      select: settingsTagSelect,
    });

    await tx.activity.create({
      data: {
        actorId: user.id,
        entityType: "TAG",
        entityId: saved.id,
        action: "TAG_UPDATED",
        description: `Updated tag ${saved.name}`,
        metadata: {
          previousName: existing.name,
          name: saved.name,
          color: saved.color,
        },
      },
    });

    return { tag: serializeSettingsTag(saved) };
  });
}

export async function deleteTag(
  id: string,
  user: CurrentUser,
): Promise<{ deleted: true; id: string; removedCandidateCount: number }> {
  assertRole(user, ["ADMIN", "RECRUITER"]);

  return db.$transaction(async (tx) => {
    const existing = await tx.tag.findUnique({
      where: { id },
      select: { id: true, name: true },
    });
    if (!existing) {
      throw new DomainError(404, "Tag not found.");
    }

    const removedLinks = await tx.candidateTag.deleteMany({
      where: { tagId: id },
    });
    await tx.tag.delete({ where: { id } });

    await tx.activity.create({
      data: {
        actorId: user.id,
        entityType: "TAG",
        entityId: id,
        action: "TAG_DELETED",
        description: `Deleted tag ${existing.name}`,
        metadata: {
          name: existing.name,
          removedCandidateCount: removedLinks.count,
        },
      },
    });

    return {
      deleted: true,
      id,
      removedCandidateCount: removedLinks.count,
    };
  });
}

export async function createAdminUser(
  raw: unknown,
  user: CurrentUser,
): Promise<{ user: AdminUserItem }> {
  assertRole(user, ["ADMIN"]);
  const input = userCreateSchema.parse(raw);

  const preExisting = await db.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (preExisting) {
    throw new DomainError(409, "A user with this email already exists.");
  }

  // Hash outside the DB transaction so write locks are never held during bcrypt.
  const passwordHash = await hash(input.password, 12);

  return db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existing) {
      throw new DomainError(409, "A user with this email already exists.");
    }

    const created = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        role: input.role,
        passwordHash,
        isActive: true,
      },
      select: adminUserSelect,
    });

    await tx.activity.create({
      data: {
        actorId: user.id,
        entityType: "USER",
        entityId: created.id,
        action: "USER_CREATED",
        description: `Created user ${created.name}`,
        metadata: { role: created.role, email: created.email },
      },
    });

    return { user: serializeAdminUser(created) };
  });
}

export async function updateAdminUser(
  id: string,
  raw: unknown,
  user: CurrentUser,
): Promise<{ user: AdminUserItem }> {
  assertRole(user, ["ADMIN"]);
  const input = userUpdateSchema.parse(raw);
  const hasNewPassword = Boolean(
    input.newPassword && input.newPassword.length > 0,
  );

  // Hash outside the DB transaction so write locks are never held during bcrypt.
  const newPasswordHash = hasNewPassword
    ? await hash(input.newPassword!, 12)
    : undefined;

  return db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { id },
      select: adminUserSelect,
    });
    if (!existing) {
      throw new DomainError(404, "User not found.");
    }
    checkRevision(existing.updatedAt, input.expectedUpdatedAt);

    const nextName = input.name ?? existing.name;
    const nextRole = input.role ?? existing.role;
    const nextIsActive = input.isActive ?? existing.isActive;
    const nameChanged = nextName !== existing.name;
    const roleChanged = nextRole !== existing.role;
    const isActiveChanged = nextIsActive !== existing.isActive;
    const shouldInvalidateSession =
      roleChanged || isActiveChanged || hasNewPassword;

    const updated = await tx.user.updateMany({
      where: { id, updatedAt: existing.updatedAt },
      data: {
        name: nextName,
        role: nextRole,
        isActive: nextIsActive,
        ...(newPasswordHash !== undefined
          ? { passwordHash: newPasswordHash }
          : {}),
        ...(shouldInvalidateSession
          ? { sessionVersion: { increment: 1 } }
          : {}),
        updatedAt: nextRevision(existing.updatedAt),
      },
    });
    if (!updated.count) {
      throw new DomainError(
        409,
        "Someone changed this record. Refresh the page before saving again.",
      );
    }

    // Check active admin count AFTER acquiring the write lock so concurrent
    // demotions/deactivations cannot leave the system without an active admin.
    if (
      existing.isActive &&
      existing.role === "ADMIN" &&
      (!nextIsActive || nextRole !== "ADMIN")
    ) {
      const remainingActiveAdmins = await tx.user.count({
        where: { role: "ADMIN", isActive: true },
      });
      if (remainingActiveAdmins < 1) {
        throw new DomainError(
          400,
          "At least one active administrator is required.",
        );
      }
    }

    const saved = await tx.user.findUniqueOrThrow({
      where: { id },
      select: adminUserSelect,
    });

    const activities: Array<{
      action: string;
      description: string;
      metadata: Record<string, string | boolean>;
    }> = [];

    if (isActiveChanged) {
      activities.push({
        action: nextIsActive ? "USER_ENABLED" : "USER_DISABLED",
        description: nextIsActive
          ? `Enabled user ${saved.name}`
          : `Disabled user ${saved.name}`,
        metadata: {
          email: saved.email,
          role: saved.role,
          sessionInvalidated: true,
        },
      });
    }

    if (hasNewPassword) {
      activities.push({
        action: "USER_PASSWORD_RESET",
        description: `Reset password for ${saved.name}`,
        metadata: {
          email: saved.email,
          sessionInvalidated: true,
        },
      });
    }

    if (nameChanged || roleChanged || activities.length === 0) {
      activities.push({
        action: "USER_UPDATED",
        description: `Updated user ${saved.name}`,
        metadata: {
          email: saved.email,
          previousRole: existing.role,
          role: saved.role,
          sessionInvalidated: shouldInvalidateSession,
        },
      });
    }

    for (const entry of activities) {
      await tx.activity.create({
        data: {
          actorId: user.id,
          entityType: "USER",
          entityId: saved.id,
          action: entry.action,
          description: entry.description,
          metadata: entry.metadata,
        },
      });
    }

    return { user: serializeAdminUser(saved) };
  });
}
