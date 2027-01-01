import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma, StageKind } from "@prisma/client";
import { db } from "@/lib/db";
import { assertRole } from "@/lib/auth/permissions";
import type { CurrentUser } from "@/lib/auth/session";
import { DomainError } from "@/lib/errors";
import {
  jobBulkApplicationsSchema,
  moveStageSchema,
  updateStagesSchema,
} from "./validation";

const CORE_STAGE_KINDS: ReadonlySet<StageKind> = new Set([
  "APPLIED",
  "HIRED",
  "REJECTED",
]);

function nextStageDates(
  fromKind: StageKind,
  toKind: StageKind,
  current: { hiredAt: Date | null; rejectedAt: Date | null },
  now: Date,
) {
  return {
    stageEnteredAt: now,
    hiredAt: toKind === "HIRED" ? (current.hiredAt ?? now) : current.hiredAt,
    rejectedAt:
      toKind === "REJECTED"
        ? now
        : fromKind === "REJECTED"
          ? null
          : current.rejectedAt,
  };
}

async function reindexStageActivePositions(
  tx: Prisma.TransactionClient,
  jobId: string,
  stageId: string,
  overrideOrder?: { applicationId: string; targetPosition?: number },
): Promise<number | null> {
  const activeApps = await tx.application.findMany({
    where: { jobId, stageId, candidate: { archivedAt: null } },
    orderBy: [{ position: "asc" }, { appliedAt: "asc" }, { id: "asc" }],
    select: { id: true, position: true },
  });

  let ordered = activeApps;
  let placedIndex: number | null = null;

  if (overrideOrder) {
    const existingIndex = activeApps.findIndex(
      (a) => a.id === overrideOrder.applicationId,
    );
    const currentItem =
      existingIndex >= 0
        ? activeApps[existingIndex]
        : { id: overrideOrder.applicationId, position: -1 };
    const others = activeApps.filter(
      (a) => a.id !== overrideOrder.applicationId,
    );
    const insertAt =
      overrideOrder.targetPosition === undefined
        ? existingIndex >= 0
          ? existingIndex
          : others.length
        : Math.max(0, Math.min(overrideOrder.targetPosition, others.length));
    ordered = [
      ...others.slice(0, insertAt),
      currentItem,
      ...others.slice(insertAt),
    ];
    placedIndex = insertAt;
  }

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    if (item.position !== i) {
      await tx.application.update({
        where: { id: item.id },
        data: { position: i },
      });
    }
  }

  return placedIndex;
}

export interface TransitionApplicationRecord {
  id: string;
  jobId: string;
  candidateId: string;
  stageId: string;
  version: number;
  stageEnteredAt: Date;
  hiredAt: Date | null;
  rejectedAt: Date | null;
  candidate: { id: string; name: string; archivedAt: Date | null };
  stage: { id: string; name: string; kind: StageKind };
  job?: { id: string; title: string };
}

export async function transitionApplicationToStage(
  tx: Prisma.TransactionClient,
  app: TransitionApplicationRecord,
  targetStage: { id: string; name: string; kind: StageKind },
  user: CurrentUser,
  options: {
    now: Date;
    action: "APPLICATION_STAGE_CHANGED" | "APPLICATION_REJECTED";
    reason?: string;
    bulk?: boolean;
    jobTitle?: string;
  },
): Promise<{
  moved: boolean;
  version: number;
  stageEnteredAt: Date;
  hiredAt: Date | null;
  rejectedAt: Date | null;
}> {
  if (app.stageId === targetStage.id) {
    return {
      moved: false,
      version: app.version,
      stageEnteredAt: app.stageEnteredAt,
      hiredAt: app.hiredAt,
      rejectedAt: app.rejectedAt,
    };
  }

  const nextVersion = app.version + 1;
  const dates = nextStageDates(
    app.stage.kind,
    targetStage.kind,
    app,
    options.now,
  );

  const updated = await tx.application.updateMany({
    where: { id: app.id, jobId: app.jobId, version: app.version },
    data: {
      stageId: targetStage.id,
      version: nextVersion,
      stageEnteredAt: dates.stageEnteredAt,
      hiredAt: dates.hiredAt,
      rejectedAt: dates.rejectedAt,
    },
  });
  if (updated.count === 0) {
    throw new DomainError(
      409,
      "This application was moved by someone else. Refresh the board and try again.",
    );
  }

  const cleanReason = options.reason?.trim() || null;

  await tx.applicationStageHistory.create({
    data: {
      applicationId: app.id,
      applicationVersion: nextVersion,
      fromStageId: app.stage.id,
      toStageId: targetStage.id,
      fromStageName: app.stage.name,
      toStageName: targetStage.name,
      fromStageKind: app.stage.kind,
      toStageKind: targetStage.kind,
      previousEnteredAt: app.stageEnteredAt,
      changedAt: options.now,
      actorId: user.id,
      reason: cleanReason,
    },
  });

  const jobTitle = options.jobTitle ?? app.job?.title;
  const description =
    options.action === "APPLICATION_REJECTED"
      ? jobTitle
        ? `Rejected ${app.candidate.name} for ${jobTitle}`
        : `Rejected ${app.candidate.name}`
      : `Moved ${app.candidate.name} from ${app.stage.name} to ${targetStage.name}`;

  await tx.activity.create({
    data: {
      actorId: user.id,
      candidateId: app.candidateId,
      jobId: app.jobId,
      applicationId: app.id,
      entityType: "APPLICATION",
      entityId: app.id,
      action: options.action,
      description,
      metadata: {
        fromStageId: app.stage.id,
        fromStageName: app.stage.name,
        fromStageKind: app.stage.kind,
        toStageId: targetStage.id,
        toStageName: targetStage.name,
        toStageKind: targetStage.kind,
        ...(options.bulk ? { bulk: true } : {}),
        ...(cleanReason ? { reason: cleanReason } : {}),
      },
    },
  });

  return {
    moved: true,
    version: nextVersion,
    stageEnteredAt: dates.stageEnteredAt,
    hiredAt: dates.hiredAt,
    rejectedAt: dates.rejectedAt,
  };
}

export async function reindexAffectedStages(
  tx: Prisma.TransactionClient,
  jobId: string,
  stageIds: Iterable<string>,
) {
  for (const stageId of new Set(stageIds)) {
    await reindexStageActivePositions(tx, jobId, stageId);
  }
}

export async function moveApplicationStage(
  applicationId: string,
  raw: unknown,
  user: CurrentUser,
) {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const input = moveStageSchema.parse(raw);

  return db.$transaction(async (tx) => {
    const app = await tx.application.findUnique({
      where: { id: applicationId },
      select: {
        id: true,
        jobId: true,
        candidateId: true,
        stageId: true,
        version: true,
        stageEnteredAt: true,
        hiredAt: true,
        rejectedAt: true,
        job: { select: { id: true, title: true, archivedAt: true } },
        candidate: { select: { id: true, name: true, archivedAt: true } },
        stage: { select: { id: true, name: true, kind: true, jobId: true } },
      },
    });
    if (!app) throw new DomainError(404, "Application not found.");
    if (app.job.archivedAt) {
      throw new DomainError(
        400,
        "Restore this job before moving applications.",
      );
    }
    if (app.candidate.archivedAt) {
      throw new DomainError(
        400,
        "Restore this candidate before moving applications.",
      );
    }

    const targetStage = await tx.stage.findFirst({
      where: { id: input.targetStageId, jobId: app.jobId, archivedAt: null },
      select: { id: true, name: true, kind: true },
    });
    if (!targetStage) {
      throw new DomainError(400, "Target stage is unavailable for this job.");
    }

    const now = new Date();
    const sameStage = app.stageId === targetStage.id;
    const nextVersion = app.version + 1;
    const dates = sameStage
      ? {
          stageEnteredAt: app.stageEnteredAt,
          hiredAt: app.hiredAt,
          rejectedAt: app.rejectedAt,
        }
      : nextStageDates(app.stage.kind, targetStage.kind, app, now);

    // Optimistic concurrency guard: fails with 409 if another move committed first.
    const updated = await tx.application.updateMany({
      where: {
        id: app.id,
        jobId: app.jobId,
        version: input.expectedVersion,
      },
      data: {
        stageId: targetStage.id,
        version: nextVersion,
        stageEnteredAt: dates.stageEnteredAt,
        hiredAt: dates.hiredAt,
        rejectedAt: dates.rejectedAt,
      },
    });
    if (updated.count === 0) {
      throw new DomainError(
        409,
        "This application was moved by someone else. Refresh the board and try again.",
      );
    }

    const finalPosition =
      (await reindexStageActivePositions(tx, app.jobId, targetStage.id, {
        applicationId: app.id,
        targetPosition: input.targetPosition,
      })) ?? 0;

    if (!sameStage) {
      await reindexStageActivePositions(tx, app.jobId, app.stageId);

      const cleanReason = input.reason?.trim() || null;

      await tx.applicationStageHistory.create({
        data: {
          applicationId: app.id,
          applicationVersion: nextVersion,
          fromStageId: app.stage.id,
          toStageId: targetStage.id,
          fromStageName: app.stage.name,
          toStageName: targetStage.name,
          fromStageKind: app.stage.kind,
          toStageKind: targetStage.kind,
          previousEnteredAt: app.stageEnteredAt,
          changedAt: now,
          actorId: user.id,
          reason: cleanReason,
        },
      });

      await tx.activity.create({
        data: {
          actorId: user.id,
          candidateId: app.candidateId,
          jobId: app.jobId,
          applicationId: app.id,
          entityType: "APPLICATION",
          entityId: app.id,
          action: "APPLICATION_STAGE_CHANGED",
          description: `Moved ${app.candidate.name} from ${app.stage.name} to ${targetStage.name}`,
          metadata: {
            fromStageId: app.stage.id,
            fromStageName: app.stage.name,
            fromStageKind: app.stage.kind,
            toStageId: targetStage.id,
            toStageName: targetStage.name,
            toStageKind: targetStage.kind,
            ...(cleanReason ? { reason: cleanReason } : {}),
          },
        },
      });
    }

    return {
      id: app.id,
      stageId: targetStage.id,
      position: finalPosition,
      version: nextVersion,
      stageEnteredAt: dates.stageEnteredAt,
      hiredAt: dates.hiredAt,
      rejectedAt: dates.rejectedAt,
    };
  });
}

export async function updateJobStages(
  jobId: string,
  raw: unknown,
  user: CurrentUser,
) {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const input = updateStagesSchema.parse(raw);
  const retireIds = [...new Set(input.retireStageIds)];

  return db.$transaction(async (tx) => {
    const job = await tx.job.findUnique({
      where: { id: jobId },
      select: {
        id: true,
        title: true,
        archivedAt: true,
        pipelineVersion: true,
        stages: {
          where: { archivedAt: null },
          orderBy: { position: "asc" },
          select: {
            id: true,
            name: true,
            kind: true,
            color: true,
            position: true,
            _count: { select: { applications: true } },
          },
        },
      },
    });
    if (!job) throw new DomainError(404, "Job not found.");
    if (job.archivedAt) {
      throw new DomainError(
        400,
        "Restore this job before editing its pipeline stages.",
      );
    }

    const bumped = await tx.job.updateMany({
      where: {
        id: jobId,
        pipelineVersion: input.expectedPipelineVersion,
      },
      data: { pipelineVersion: { increment: 1 } },
    });
    if (bumped.count === 0) {
      throw new DomainError(
        409,
        "This pipeline was updated by someone else. Refresh and try again.",
      );
    }

    const existingById = new Map(job.stages.map((s) => [s.id, s]));
    const retireSet = new Set(retireIds);

    for (const retireId of retireIds) {
      const stage = existingById.get(retireId);
      if (!stage) {
        throw new DomainError(
          400,
          "One or more stages to retire do not belong to this job.",
        );
      }
      if (CORE_STAGE_KINDS.has(stage.kind)) {
        throw new DomainError(
          400,
          `${stage.name} is a required stage and cannot be retired.`,
        );
      }
      if (stage._count.applications > 0) {
        throw new DomainError(
          400,
          `Move all applications out of ${stage.name} before retiring it.`,
        );
      }
    }

    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const normalizedStages = input.stages
      .map((item, idx) => ({ item, idx, trimmedName: item.name.trim() }))
      .sort((a, b) => a.item.position - b.item.position || a.idx - b.idx);

    for (const entry of normalizedStages) {
      const { item, trimmedName } = entry;
      if (!trimmedName) {
        throw new DomainError(400, "Stage names cannot be empty.");
      }
      const lower = trimmedName.toLowerCase();
      if (seenNames.has(lower)) {
        throw new DomainError(
          400,
          `Stage name "${trimmedName}" is already used in this job.`,
        );
      }
      seenNames.add(lower);

      if (item.id) {
        if (seenIds.has(item.id)) {
          throw new DomainError(400, "Duplicate stage ID in request.");
        }
        if (retireSet.has(item.id)) {
          throw new DomainError(
            400,
            "A stage cannot be both updated and retired.",
          );
        }
        if (!existingById.has(item.id)) {
          throw new DomainError(
            400,
            "One or more stages do not belong to this job.",
          );
        }
        seenIds.add(item.id);
      }
    }

    for (const existing of job.stages) {
      if (!seenIds.has(existing.id) && !retireSet.has(existing.id)) {
        throw new DomainError(
          400,
          `Include "${existing.name}" in the stage list or explicitly retire it.`,
        );
      }
    }

    const coreCounts: Record<"APPLIED" | "HIRED" | "REJECTED", number> = {
      APPLIED: 0,
      HIRED: 0,
      REJECTED: 0,
    };
    for (const entry of normalizedStages) {
      const kind: StageKind = entry.item.id
        ? existingById.get(entry.item.id)!.kind
        : "CUSTOM";
      if (kind === "APPLIED" || kind === "HIRED" || kind === "REJECTED") {
        coreCounts[kind] += 1;
      }
    }
    if (
      coreCounts.APPLIED !== 1 ||
      coreCounts.HIRED !== 1 ||
      coreCounts.REJECTED !== 1
    ) {
      throw new DomainError(
        400,
        "A live pipeline must retain exactly one Applied, one Hired, and one Rejected stage.",
      );
    }

    const now = new Date();
    const nonce = randomUUID().slice(0, 8);

    // Give retired stages a unique name so @@unique([jobId, name]) allows reusing the name later.
    for (const retireId of retireIds) {
      const stage = existingById.get(retireId)!;
      const suffix = ` [retired ${nonce}-${stage.id.slice(-4)}]`;
      await tx.stage.update({
        where: { id: retireId },
        data: {
          archivedAt: now,
          name: `${stage.name.slice(0, 60)}${suffix}`,
        },
      });
    }

    // Rename surviving stages to temporary names first so swaps/renames never collide on @@unique([jobId, name]).
    const survivingEntries = normalizedStages.filter((e) => Boolean(e.item.id));
    let renamedCount = 0;
    for (const entry of survivingEntries) {
      const existing = existingById.get(entry.item.id!)!;
      if (existing.name !== entry.trimmedName) renamedCount += 1;
      await tx.stage.update({
        where: { id: existing.id },
        data: { name: `__tmp_${existing.id}_${nonce}` },
      });
    }

    for (let position = 0; position < normalizedStages.length; position++) {
      const entry = normalizedStages[position];
      if (entry.item.id) {
        await tx.stage.update({
          where: { id: entry.item.id },
          data: {
            name: entry.trimmedName,
            color: entry.item.color,
            position,
          },
        });
      }
    }

    let addedCount = 0;
    for (let position = 0; position < normalizedStages.length; position++) {
      const entry = normalizedStages[position];
      if (!entry.item.id) {
        addedCount += 1;
        await tx.stage.create({
          data: {
            jobId,
            name: entry.trimmedName,
            kind: "CUSTOM",
            color: entry.item.color,
            position,
          },
        });
      }
    }

    const nextPipelineVersion = input.expectedPipelineVersion + 1;

    await tx.activity.create({
      data: {
        actorId: user.id,
        jobId,
        entityType: "JOB",
        entityId: jobId,
        action: "JOB_PIPELINE_UPDATED",
        description: `Updated pipeline stages for ${job.title}`,
        metadata: {
          pipelineVersion: nextPipelineVersion,
          stageCount: normalizedStages.length,
          addedCount,
          renamedCount,
          retiredCount: retireIds.length,
        },
      },
    });

    const stages = await tx.stage.findMany({
      where: { jobId, archivedAt: null },
      orderBy: { position: "asc" },
      select: {
        id: true,
        jobId: true,
        name: true,
        kind: true,
        color: true,
        position: true,
        archivedAt: true,
        _count: { select: { applications: true } },
      },
    });

    return { pipelineVersion: nextPipelineVersion, stages };
  });
}

export async function bulkJobApplications(
  jobId: string,
  raw: unknown,
  user: CurrentUser,
) {
  assertRole(user, ["ADMIN", "RECRUITER"]);
  const input = jobBulkApplicationsSchema.parse(raw);
  const applicationIds = [...new Set(input.applicationIds)];

  return db.$transaction(async (tx) => {
    const job = await tx.job.findUnique({
      where: { id: jobId },
      select: {
        id: true,
        title: true,
        archivedAt: true,
        stages: {
          where: { archivedAt: null },
          orderBy: { position: "asc" },
          select: { id: true, name: true, kind: true },
        },
      },
    });
    if (!job) throw new DomainError(404, "Job not found.");
    if (job.archivedAt) {
      throw new DomainError(
        400,
        "Restore this job before moving applications.",
      );
    }

    const targetStage =
      input.action === "move-stage"
        ? job.stages.find((s) => s.id === input.targetStageId)
        : job.stages.find((s) => s.kind === "REJECTED");

    if (!targetStage) {
      throw new DomainError(
        400,
        input.action === "move-stage"
          ? "Target stage is unavailable for this job."
          : "This job does not have an active Rejected stage.",
      );
    }

    const apps = await tx.application.findMany({
      where: { id: { in: applicationIds }, jobId },
      orderBy: [{ appliedAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        jobId: true,
        candidateId: true,
        stageId: true,
        version: true,
        stageEnteredAt: true,
        hiredAt: true,
        rejectedAt: true,
        candidate: { select: { id: true, name: true, archivedAt: true } },
        stage: { select: { id: true, name: true, kind: true } },
      },
    });

    if (apps.length !== applicationIds.length) {
      throw new DomainError(
        404,
        "One or more selected applications were not found on this job.",
      );
    }

    if (apps.some((a) => a.candidate.archivedAt)) {
      throw new DomainError(
        400,
        "Restore archived candidates before moving their applications.",
      );
    }

    const now = new Date();
    const touchedStages = new Set<string>();
    let movedCount = 0;

    for (const app of apps) {
      const result = await transitionApplicationToStage(
        tx,
        app,
        targetStage,
        user,
        {
          now,
          action:
            input.action === "reject"
              ? "APPLICATION_REJECTED"
              : "APPLICATION_STAGE_CHANGED",
          reason: input.reason,
          bulk: true,
          jobTitle: job.title,
        },
      );
      if (result.moved) {
        movedCount += 1;
        touchedStages.add(app.stageId);
        touchedStages.add(targetStage.id);
      }
    }

    if (touchedStages.size > 0) {
      await reindexAffectedStages(tx, jobId, touchedStages);
    }

    return { count: applicationIds.length, movedCount };
  });
}
