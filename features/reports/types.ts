export const REPORT_EXPORT_KEYS = [
  "funnel",
  "time-in-stage",
  "sources",
  "hires-by-month",
] as const;

export type ReportExportKey = (typeof REPORT_EXPORT_KEYS)[number];

export function isReportExportKey(value: string): value is ReportExportKey {
  return (REPORT_EXPORT_KEYS as readonly string[]).includes(value);
}

export type ReportFilters = {
  dateFrom: string;
  dateTo: string;
  jobId: string;
  includeArchived: boolean;
};

export type FunnelStepRow = {
  fromKind: string;
  toKind: string;
  label: string;
  denominator: number;
  numerator: number;
  conversionRate: number | null;
};

export type SkippedPathRow = {
  fromKind: string;
  toKind: string;
  label: string;
  applications: number;
};

export type TimeInStageRow = {
  kind: string;
  label: string;
  completedVisits: number;
  avgDays: number | null;
  medianDays: number | null;
  activeCount: number;
  avgOpenDays: number | null;
};

export type SourceEffectivenessRow = {
  source: string;
  label: string;
  applications: number;
  hires: number;
  conversionRate: number | null;
};

export type HiresByMonthRow = {
  month: string;
  label: string;
  hires: number;
};

export type ReportJobOption = {
  id: string;
  title: string;
  archivedAt: string | null;
};

export type ReportsData = {
  companyTimezone: string;
  filters: ReportFilters;
  jobs: ReportJobOption[];
  summary: {
    totalApplications: number;
    totalHires: number;
    avgTimeToHireDays: number | null;
  };
  funnelSteps: FunnelStepRow[];
  skippedPaths: SkippedPathRow[];
  timeInStage: TimeInStageRow[];
  sources: SourceEffectivenessRow[];
  hiresByMonth: HiresByMonthRow[];
};
