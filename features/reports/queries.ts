import "server-only";
import type { CandidateSource, Prisma, StageKind } from "@prisma/client";
import { formatInTimeZone } from "date-fns-tz";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { jobScope } from "@/lib/auth/permissions";
import { isValidTimeZone } from "@/lib/dates";
import { param, type ListParams } from "@/lib/list-params";
import { humanize } from "@/lib/utils";
import type {
  FunnelStepRow,
  HiresByMonthRow,
  ReportFilters,
  ReportsData,
  SkippedPathRow,
  SourceEffectivenessRow,
  TimeInStageRow,
} from "./types";

const MS_PER_DAY = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const CANONICAL_FUNNEL_STAGES: StageKind[] = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "ASSESSMENT",
  "OFFER",
  "HIRED",
];

const FUNNEL_STAGE_INDEX = new Map<StageKind, number>(
  CANONICAL_FUNNEL_STAGES.map((kind, index) => [kind, index]),
);

const TIME_IN_STAGE_ORDER: StageKind[] = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "ASSESSMENT",
  "OFFER",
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

const SOURCE_LABELS: Record<CandidateSource, string> = {
  MANUAL: "Manual",
  CAREERS: "Careers page",
  LINKEDIN: "LinkedIn",
  REFERRAL: "Referral",
  JOB_BOARD: "Job board",
  AGENCY: "Agency",
  OTHER: "Other",
};

function parseIsoDateParam(raw: string): string {
  const match = DATE_RE.exec(raw);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return "";
  }
  return raw;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function averageRounded(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const value of values) sum += value;
  return round1(sum / values.length);
}

function medianRounded(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return round1(sorted[mid]);
  return round1((sorted[mid - 1] + sorted[mid]) / 2);
}

function conversionRate(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return round1((numerator / denominator) * 100);
}

function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 15)));
}

export async function getReportsData(
  params: ListParams = {},
): Promise<ReportsData> {
  const user = await requireUser();
  const now = new Date();

  const dateFrom = parseIsoDateParam(param(params, "dateFrom", 10));
  const dateTo = parseIsoDateParam(param(params, "dateTo", 10));
  const jobId = param(params, "jobId", 100);
  const includeArchived = param(params, "includeArchived", 10) === "true";

  const filters: ReportFilters = {
    dateFrom,
    dateTo,
    jobId,
    includeArchived,
  };

  const userJobScope = jobScope(user);
  const [company, scopedJobs] = await Promise.all([
    db.company.findUniqueOrThrow({
      where: { id: "singleton" },
      select: { timezone: true },
    }),
    db.job.findMany({
      where: {
        ...userJobScope,
        ...(includeArchived ? {} : { archivedAt: null }),
      },
      select: { id: true, title: true, archivedAt: true },
      orderBy: [{ archivedAt: "asc" }, { title: "asc" }, { id: "asc" }],
    }),
  ]);

  const companyTimezone = isValidTimeZone(company.timezone)
    ? company.timezone
    : "UTC";

  const jobs = scopedJobs.map((job) => ({
    id: job.id,
    title: job.title,
    archivedAt: job.archivedAt ? job.archivedAt.toISOString() : null,
  }));

  const appliedAtFilter: Prisma.DateTimeFilter = {};
  if (dateFrom) {
    appliedAtFilter.gte = new Date(`${dateFrom}T00:00:00.000Z`);
  }
  if (dateTo) {
    appliedAtFilter.lte = new Date(`${dateTo}T23:59:59.999Z`);
  }

  // Enforcing jobScope together with id guarantees an out-of-scope jobId
  // returns empty results rather than leaking another team's records.
  const applicationWhere: Prisma.ApplicationWhereInput = {
    job: {
      ...userJobScope,
      ...(jobId ? { id: jobId } : {}),
      ...(includeArchived ? {} : { archivedAt: null }),
    },
    ...(includeArchived ? {} : { candidate: { archivedAt: null } }),
    ...(dateFrom || dateTo ? { appliedAt: appliedAtFilter } : {}),
  };

  const applications = await db.application.findMany({
    where: applicationWhere,
    select: {
      id: true,
      source: true,
      appliedAt: true,
      stageEnteredAt: true,
      hiredAt: true,
      stage: { select: { kind: true } },
      stageHistory: {
        select: {
          applicationVersion: true,
          fromStageKind: true,
          toStageKind: true,
          previousEnteredAt: true,
          changedAt: true,
        },
        orderBy: [{ applicationVersion: "asc" }, { changedAt: "asc" }],
      },
    },
  });

  const stepDenominators = new Array<number>(
    CANONICAL_FUNNEL_STAGES.length - 1,
  ).fill(0);
  const stepNumerators = new Array<number>(
    CANONICAL_FUNNEL_STAGES.length - 1,
  ).fill(0);
  const skippedCounts = new Map<
    string,
    { fromKind: StageKind; toKind: StageKind; count: number }
  >();

  const completedDurations = new Map<StageKind, number[]>();
  const openDurations = new Map<StageKind, number[]>();

  const sourceBuckets = new Map<
    CandidateSource,
    { applications: number; hires: number }
  >();
  const hiresByMonthMap = new Map<string, number>();
  const timeToHireSamples: number[] = [];
  let totalHires = 0;

  for (const app of applications) {
    // Track earliest and latest applicationVersion per reached stage kind so
    // an application counts in the numerator iff it entered toKind strictly
    // after entering fromKind.
    const minVersionByKind = new Map<StageKind, number>();
    const maxVersionByKind = new Map<StageKind, number>();
    const appSkippedPairs = new Set<string>();
    let firstHiredAt: Date | null = null;

    for (const row of app.stageHistory) {
      const existingMin = minVersionByKind.get(row.toStageKind);
      if (existingMin === undefined || row.applicationVersion < existingMin) {
        minVersionByKind.set(row.toStageKind, row.applicationVersion);
      }
      const existingMax = maxVersionByKind.get(row.toStageKind);
      if (existingMax === undefined || row.applicationVersion > existingMax) {
        maxVersionByKind.set(row.toStageKind, row.applicationVersion);
      }

      if (row.fromStageKind) {
        const fromIdx = FUNNEL_STAGE_INDEX.get(row.fromStageKind);
        const toIdx = FUNNEL_STAGE_INDEX.get(row.toStageKind);
        if (
          fromIdx !== undefined &&
          toIdx !== undefined &&
          toIdx - fromIdx > 1
        ) {
          const key = `${row.fromStageKind}->${row.toStageKind}`;
          if (!appSkippedPairs.has(key)) {
            appSkippedPairs.add(key);
            const existing = skippedCounts.get(key);
            if (existing) {
              existing.count += 1;
            } else {
              skippedCounts.set(key, {
                fromKind: row.fromStageKind,
                toKind: row.toStageKind,
                count: 1,
              });
            }
          }
        }
      }

      if (row.fromStageKind && row.previousEnteredAt) {
        const elapsedDays = Math.max(
          0,
          (row.changedAt.getTime() - row.previousEnteredAt.getTime()) /
            MS_PER_DAY,
        );
        const bucket = completedDurations.get(row.fromStageKind);
        if (bucket) {
          bucket.push(elapsedDays);
        } else {
          completedDurations.set(row.fromStageKind, [elapsedDays]);
        }
      }

      if (row.toStageKind === "HIRED") {
        if (!firstHiredAt || row.changedAt.getTime() < firstHiredAt.getTime()) {
          firstHiredAt = row.changedAt;
        }
      }
    }

    for (let i = 0; i < CANONICAL_FUNNEL_STAGES.length - 1; i += 1) {
      const fromKind = CANONICAL_FUNNEL_STAGES[i];
      const toKind = CANONICAL_FUNNEL_STAGES[i + 1];
      const fromMin = minVersionByKind.get(fromKind);
      if (fromMin === undefined) continue;
      stepDenominators[i] += 1;
      const toMax = maxVersionByKind.get(toKind);
      if (toMax !== undefined && toMax > fromMin) {
        stepNumerators[i] += 1;
      }
    }

    if (app.stage.kind !== "HIRED" && app.stage.kind !== "REJECTED") {
      const openDays = Math.max(
        0,
        (now.getTime() - app.stageEnteredAt.getTime()) / MS_PER_DAY,
      );
      const bucket = openDurations.get(app.stage.kind);
      if (bucket) {
        bucket.push(openDays);
      } else {
        openDurations.set(app.stage.kind, [openDays]);
      }
    }

    const effectiveHiredAt = firstHiredAt ?? app.hiredAt;
    const isHired = effectiveHiredAt !== null;
    if (isHired) {
      totalHires += 1;
      timeToHireSamples.push(
        Math.max(
          0,
          (effectiveHiredAt.getTime() - app.appliedAt.getTime()) / MS_PER_DAY,
        ),
      );
      const monthKey = formatInTimeZone(
        effectiveHiredAt,
        companyTimezone,
        "yyyy-MM",
      );
      hiresByMonthMap.set(monthKey, (hiresByMonthMap.get(monthKey) ?? 0) + 1);
    }

    const sourceBucket = sourceBuckets.get(app.source);
    if (sourceBucket) {
      sourceBucket.applications += 1;
      if (isHired) sourceBucket.hires += 1;
    } else {
      sourceBuckets.set(app.source, {
        applications: 1,
        hires: isHired ? 1 : 0,
      });
    }
  }

  const funnelSteps: FunnelStepRow[] = CANONICAL_FUNNEL_STAGES.slice(0, -1).map(
    (fromKind, i) => {
      const toKind = CANONICAL_FUNNEL_STAGES[i + 1];
      const denominator = stepDenominators[i];
      const numerator = stepNumerators[i];
      return {
        fromKind,
        toKind,
        label: `${STAGE_KIND_LABELS[fromKind]} → ${STAGE_KIND_LABELS[toKind]}`,
        denominator,
        numerator,
        conversionRate: conversionRate(numerator, denominator),
      };
    },
  );

  const skippedPaths: SkippedPathRow[] = [...skippedCounts.values()]
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      const fromDiff =
        (FUNNEL_STAGE_INDEX.get(a.fromKind) ?? 99) -
        (FUNNEL_STAGE_INDEX.get(b.fromKind) ?? 99);
      if (fromDiff !== 0) return fromDiff;
      return (
        (FUNNEL_STAGE_INDEX.get(a.toKind) ?? 99) -
        (FUNNEL_STAGE_INDEX.get(b.toKind) ?? 99)
      );
    })
    .map((entry) => ({
      fromKind: entry.fromKind,
      toKind: entry.toKind,
      label: `${STAGE_KIND_LABELS[entry.fromKind]} → ${STAGE_KIND_LABELS[entry.toKind]}`,
      applications: entry.count,
    }));

  const stageKindsForTime: StageKind[] = [...TIME_IN_STAGE_ORDER];
  if (
    (completedDurations.get("CUSTOM")?.length ?? 0) > 0 ||
    (openDurations.get("CUSTOM")?.length ?? 0) > 0
  ) {
    stageKindsForTime.push("CUSTOM");
  }

  const timeInStage: TimeInStageRow[] = stageKindsForTime.map((kind) => {
    const completed = completedDurations.get(kind) ?? [];
    const open = openDurations.get(kind) ?? [];
    return {
      kind,
      label: STAGE_KIND_LABELS[kind],
      completedVisits: completed.length,
      avgDays: averageRounded(completed),
      medianDays: medianRounded(completed),
      activeCount: open.length,
      avgOpenDays: averageRounded(open),
    };
  });

  const sources: SourceEffectivenessRow[] = [...sourceBuckets.entries()]
    .map(([source, bucket]) => ({
      source,
      label: SOURCE_LABELS[source] ?? humanize(source),
      applications: bucket.applications,
      hires: bucket.hires,
      conversionRate: conversionRate(bucket.hires, bucket.applications),
    }))
    .sort((a, b) => {
      if (b.applications !== a.applications) {
        return b.applications - a.applications;
      }
      return a.label.localeCompare(b.label);
    });

  const hiresByMonth: HiresByMonthRow[] = [...hiresByMonthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, hires]) => ({
      month,
      label: formatMonthLabel(month),
      hires,
    }));

  return {
    companyTimezone,
    filters,
    jobs,
    summary: {
      totalApplications: applications.length,
      totalHires,
      avgTimeToHireDays: averageRounded(timeToHireSamples),
    },
    funnelSteps,
    skippedPaths,
    timeInStage,
    sources,
    hiresByMonth,
  };
}
