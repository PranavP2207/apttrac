import { Download, Info } from "lucide-react";
import { requirePageUser } from "@/lib/auth/session";
import { getReportsData } from "@/features/reports/queries";
import { ReportsFilters } from "@/features/reports/components/reports-filters";
import {
  FunnelConversionChart,
  HiresByMonthChart,
  SourceEffectivenessChart,
  TimeInStageChart,
} from "@/features/reports/components/reports-charts";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ListParams } from "@/lib/list-params";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<ListParams>;
}) {
  await requirePageUser();
  const params = await searchParams;
  const data = await getReportsData(params);

  const exportParams = new URLSearchParams();
  if (data.filters.jobId) exportParams.set("jobId", data.filters.jobId);
  if (data.filters.dateFrom)
    exportParams.set("dateFrom", data.filters.dateFrom);
  if (data.filters.dateTo) exportParams.set("dateTo", data.filters.dateTo);
  if (data.filters.includeArchived) exportParams.set("includeArchived", "true");
  const exportQuery = exportParams.toString();
  const exportUrl = (report: string) =>
    exportQuery
      ? `/api/exports/${report}?${exportQuery}`
      : `/api/exports/${report}`;

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        title="Reports"
        description="Historical conversion, velocity, sources, and hiring trends for your visible roles."
      />

      <ReportsFilters
        key={JSON.stringify(data.filters)}
        filters={data.filters}
        jobs={data.jobs}
      />

      <div
        role="note"
        className="flex items-start gap-2.5 rounded-xl border border-indigo-500/20 bg-accent/50 p-4 text-xs leading-relaxed text-accent-foreground"
      >
        <Info
          className="mt-0.5 size-4 shrink-0 text-primary"
          aria-hidden="true"
        />
        <p>
          <strong>Historical conversion vs. current occupancy:</strong> These
          reports analyze recorded stage history transitions over time (and
          surface skipped-stage jumps separately). The dashboard hiring funnel
          shows where active applications sit right now.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Applications in range
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {data.summary.totalApplications}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Total hires
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {data.summary.totalHires}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Average time-to-hire
          </p>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {data.summary.avgTimeToHireDays !== null
              ? `${data.summary.avgTimeToHireDays} days`
              : "No hires yet"}
          </p>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Funnel conversion</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Historical transition rates across consecutive canonical stages.
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <a href={exportUrl("funnel")} download>
              <Download className="size-4" aria-hidden="true" />
              Export CSV
            </a>
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <FunnelConversionChart data={data.funnelSteps} />

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Transition
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Entered
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Advanced
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Conversion
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.funnelSteps.map((row) => (
                  <tr key={row.label}>
                    <td className="whitespace-nowrap px-4 py-3 font-medium">
                      {row.label}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.denominator}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.numerator}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.conversionRate !== null
                        ? `${row.conversionRate}%`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-dashed bg-muted/20 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Skipped-stage paths
            </p>
            {data.skippedPaths.length ? (
              <ul className="mt-2.5 flex flex-wrap gap-2">
                {data.skippedPaths.map((path) => (
                  <li key={path.label}>
                    <Badge variant="outline" className="gap-1.5 font-normal">
                      <span>{path.label}</span>
                      <span className="font-semibold tabular-nums">
                        {path.applications}
                      </span>
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-muted-foreground">
                No applications skipped intermediate stages in this range.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Time in stage</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Completed visit durations (average and median) plus current open
              intervals.
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <a href={exportUrl("time-in-stage")} download>
              <Download className="size-4" aria-hidden="true" />
              Export CSV
            </a>
          </Button>
        </CardHeader>
        <CardContent className="space-y-5">
          <TimeInStageChart data={data.timeInStage} />

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Stage
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Completed visits
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Avg days
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Median days
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Active now
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Avg open days
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.timeInStage.map((row) => (
                  <tr key={row.kind}>
                    <td className="whitespace-nowrap px-4 py-3 font-medium">
                      {row.label}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.completedVisits}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.avgDays !== null ? `${row.avgDays} d` : "—"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.medianDays !== null ? `${row.medianDays} d` : "—"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.activeCount}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {row.avgOpenDays !== null ? `${row.avgOpenDays} d` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Source effectiveness</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Applications and hires by acquisition channel.
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <a href={exportUrl("sources")} download>
                <Download className="size-4" aria-hidden="true" />
                Export CSV
              </a>
            </Button>
          </CardHeader>
          <CardContent className="space-y-5">
            <SourceEffectivenessChart data={data.sources} />
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Source
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right font-medium"
                    >
                      Applications
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right font-medium"
                    >
                      Hires
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right font-medium"
                    >
                      Conversion
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.sources.length ? (
                    data.sources.map((row) => (
                      <tr key={row.source}>
                        <td className="whitespace-nowrap px-4 py-3 font-medium">
                          {row.label}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {row.applications}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {row.hires}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {row.conversionRate !== null
                            ? `${row.conversionRate}%`
                            : "—"}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-4 py-6 text-center text-xs text-muted-foreground"
                      >
                        No source data yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Hires by month</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Grouped in company timezone ({data.companyTimezone}).
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <a href={exportUrl("hires-by-month")} download>
                <Download className="size-4" aria-hidden="true" />
                Export CSV
              </a>
            </Button>
          </CardHeader>
          <CardContent className="space-y-5">
            <HiresByMonthChart data={data.hiresByMonth} />
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">
                      Month
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right font-medium"
                    >
                      Hires
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.hiresByMonth.length ? (
                    data.hiresByMonth.map((row) => (
                      <tr key={row.month}>
                        <td className="whitespace-nowrap px-4 py-3 font-medium">
                          {row.label}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {row.hires}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={2}
                        className="px-4 py-6 text-center text-xs text-muted-foreground"
                      >
                        No hires recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
