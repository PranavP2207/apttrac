import "server-only";
import { cache } from "react";
import type { StageKind } from "@prisma/client";
import { endOfWeek, startOfWeek } from "date-fns";
import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import {
  activityScope,
  applicationScope,
  candidateScope,
  jobScope,
} from "@/lib/auth/permissions";
import { isValidTimeZone } from "@/lib/dates";

const MS_PER_DAY = 86_400_000;

const FUNNEL_STAGE_ORDER: StageKind[] = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "ASSESSMENT",
  "OFFER",
  "HIRED",
  "REJECTED",
];

const STAGE_KIND_LABELS: Record<StageKind, string> = {
  APPLIED: "Applied",
  SCREENING: "Screening",
  INTERVIEW: "Interview",
  ASSESSMENT: "Assessment",
  OFFER: "Offer",
  HIRED: "Hired",
  REJECTED: "Rejected",
  CUSTOM: "Custom",
};

function getCompanyWeekBoundsUtc(now: Date, timezone: string) {
  const safeTz = isValidTimeZone(timezone) ? timezone : "UTC";
  // Convert to wall-clock fields in the company timezone so Monday 00:00 and
  // Sunday 23:59:59.999 align with the company's local calendar week.
  const zonedNow = toZonedTime(now, safeTz);
  const weekStartLocal = startOfWeek(zonedNow, { weekStartsOn: 1 });
  const weekEndLocal = endOfWeek(zonedNow, { weekStartsOn: 1 });
  return {
    weekStartUtc: fromZonedTime(weekStartLocal, safeTz),
    weekEndUtc: fromZonedTime(weekEndLocal, safeTz),
  };
}

export const getWorkspaceSnapshot = cache(async () => {
  const user = await requireUser();
  const currentTime = new Date();
  const jobsWhere = { ...jobScope(user), archivedAt: null };
  const activeApplicationWhere = {
    ...applicationScope(user),
    candidate: { archivedAt: null },
    job: jobsWhere,
  };

  // Fetch company first so weekly interview bounds use company.timezone.
  const company = await db.company.findUniqueOrThrow({
    where: { id: "singleton" },
  });
  const { weekStartUtc, weekEndUtc } = getCompanyWeekBoundsUtc(
    currentTime,
    company.timezone,
  );

  const [
    jobs,
    candidateCount,
    openJobCount,
    scheduledInterviewCount,
    interviewsThisWeekCount,
    offerCount,
    hiredApplications,
    stageGroups,
    interviews,
    activities,
    notifications,
  ] = await Promise.all([
    db.job.findMany({
      where: jobsWhere,
      select: {
        id: true,
        title: true,
        department: true,
        location: true,
        status: true,
        type: true,
        createdAt: true,
        _count: { select: { applications: true } },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 8,
    }),
    db.candidate.count({
      where: { ...candidateScope(user), archivedAt: null },
    }),
    db.job.count({ where: { ...jobsWhere, status: "OPEN" } }),
    db.interview.count({
      where: {
        status: "SCHEDULED",
        startsAt: { gte: currentTime },
        application: activeApplicationWhere,
      },
    }),
    db.interview.count({
      where: {
        status: { not: "CANCELLED" },
        startsAt: { gte: weekStartUtc, lte: weekEndUtc },
        application: activeApplicationWhere,
      },
    }),
    db.application.count({
      where: {
        ...activeApplicationWhere,
        stage: { kind: "OFFER" },
      },
    }),
    db.application.findMany({
      where: {
        ...activeApplicationWhere,
        OR: [
          { hiredAt: { not: null } },
          { stageHistory: { some: { toStageKind: "HIRED" } } },
        ],
      },
      select: {
        appliedAt: true,
        hiredAt: true,
        stageHistory: {
          where: { toStageKind: "HIRED" },
          orderBy: [{ changedAt: "asc" }, { applicationVersion: "asc" }],
          take: 1,
          select: { changedAt: true },
        },
      },
    }),
    db.application.groupBy({
      by: ["stageId"],
      where: activeApplicationWhere,
      _count: { _all: true },
    }),
    db.interview.findMany({
      where: {
        status: "SCHEDULED",
        startsAt: { gte: currentTime },
        application: activeApplicationWhere,
      },
      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        mode: true,
        status: true,
        interviewer: { select: { name: true } },
        application: {
          select: {
            candidate: { select: { name: true } },
            job: { select: { title: true } },
          },
        },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: 4,
    }),
    db.activity.findMany({
      where: activityScope(user),
      select: {
        id: true,
        description: true,
        action: true,
        createdAt: true,
        actor: { select: { name: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 6,
    }),
    db.notification.findMany({
      where: {
        userId: user.id,
        deliverAt: { lte: currentTime },
        OR: [{ interviewId: null }, { interview: { status: "SCHEDULED" } }],
      },
      select: {
        id: true,
        title: true,
        message: true,
        href: true,
        readAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  let timeToHireSum = 0;
  let timeToHireCount = 0;
  for (const app of hiredApplications) {
    const firstHiredAt = app.stageHistory[0]?.changedAt ?? app.hiredAt;
    if (!firstHiredAt) continue;
    const elapsedDays = Math.max(
      0,
      (firstHiredAt.getTime() - app.appliedAt.getTime()) / MS_PER_DAY,
    );
    timeToHireSum += elapsedDays;
    timeToHireCount += 1;
  }
  const timeToHireDays =
    timeToHireCount > 0
      ? Math.round((timeToHireSum / timeToHireCount) * 10) / 10
      : null;

  const stageCounts = new Map<StageKind, number>();
  if (stageGroups.length > 0) {
    const stageIds = stageGroups.map((group) => group.stageId);
    const stages = await db.stage.findMany({
      where: { id: { in: stageIds } },
      select: { id: true, kind: true },
    });
    const kindByStageId = new Map(stages.map((s) => [s.id, s.kind]));
    for (const group of stageGroups) {
      const kind = kindByStageId.get(group.stageId);
      if (!kind) continue;
      stageCounts.set(kind, (stageCounts.get(kind) ?? 0) + group._count._all);
    }
  }

  const funnel: Array<{ kind: StageKind; label: string; count: number }> =
    FUNNEL_STAGE_ORDER.map((kind) => ({
      kind,
      label: STAGE_KIND_LABELS[kind],
      count: stageCounts.get(kind) ?? 0,
    }));
  const customCount = stageCounts.get("CUSTOM") ?? 0;
  if (customCount > 0) {
    funnel.push({
      kind: "CUSTOM",
      label: STAGE_KIND_LABELS.CUSTOM,
      count: customCount,
    });
  }

  return {
    user,
    company,
    jobs,
    counts: {
      candidates: candidateCount,
      openJobs: openJobCount,
      scheduledInterviews: scheduledInterviewCount,
      interviewsThisWeek: interviewsThisWeekCount,
      offers: offerCount,
      timeToHireDays,
    },
    funnel,
    interviews,
    activities,
    notifications,
  };
});
