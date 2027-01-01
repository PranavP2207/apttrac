import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { apiError } from "@/lib/api";
import { csv } from "@/lib/csv";
import { DomainError } from "@/lib/errors";
import { getReportsData } from "@/features/reports/queries";
import {
  isReportExportKey,
  type ReportExportKey,
  type ReportsData,
} from "@/features/reports/types";

export const dynamic = "force-dynamic";

function serializeReportCsv(
  report: ReportExportKey,
  data: ReportsData,
): string {
  switch (report) {
    case "funnel":
      return csv([
        [
          "Step",
          "From Stage",
          "To Stage",
          "Entered From Stage",
          "Reached To Stage",
          "Conversion Rate (%)",
        ],
        ...data.funnelSteps.map((row) => [
          row.label,
          row.fromKind,
          row.toKind,
          row.denominator,
          row.numerator,
          row.conversionRate ?? "",
        ]),
      ]);
    case "time-in-stage":
      return csv([
        [
          "Stage",
          "Stage Kind",
          "Completed Visits",
          "Average Days",
          "Median Days",
          "Active Applications",
          "Average Open Days",
        ],
        ...data.timeInStage.map((row) => [
          row.label,
          row.kind,
          row.completedVisits,
          row.avgDays ?? "",
          row.medianDays ?? "",
          row.activeCount,
          row.avgOpenDays ?? "",
        ]),
      ]);
    case "sources":
      return csv([
        [
          "Source",
          "Source Key",
          "Applications",
          "Hires",
          "Conversion Rate (%)",
        ],
        ...data.sources.map((row) => [
          row.label,
          row.source,
          row.applications,
          row.hires,
          row.conversionRate ?? "",
        ]),
      ]);
    case "hires-by-month":
      return csv([
        ["Month", "Label", "Hires", "Timezone"],
        ...data.hiresByMonth.map((row) => [
          row.month,
          row.label,
          row.hires,
          data.companyTimezone,
        ]),
      ]);
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ report: string }> },
) {
  try {
    await requireUser();
    const { report } = await context.params;
    if (!isReportExportKey(report)) {
      throw new DomainError(404, "Report export not found.");
    }

    const searchParams = new URL(request.url).searchParams;
    const data = await getReportsData({
      dateFrom: searchParams.get("dateFrom") ?? undefined,
      dateTo: searchParams.get("dateTo") ?? undefined,
      jobId: searchParams.get("jobId") ?? undefined,
      includeArchived: searchParams.get("includeArchived") ?? undefined,
    });

    const content = serializeReportCsv(report, data);
    return new NextResponse(`\uFEFF${content}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="apttrac-${report}.csv"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
