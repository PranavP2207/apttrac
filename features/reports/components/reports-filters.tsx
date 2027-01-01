"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import type { ReportFilters, ReportJobOption } from "@/features/reports/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

export function ReportsFilters({
  filters,
  jobs,
}: {
  filters: ReportFilters;
  jobs: ReportJobOption[];
}) {
  const router = useRouter();
  const [jobId, setJobId] = useState(filters.jobId);
  const [dateFrom, setDateFrom] = useState(filters.dateFrom);
  const [dateTo, setDateTo] = useState(filters.dateTo);
  const [includeArchived, setIncludeArchived] = useState(
    filters.includeArchived,
  );

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (jobId) qs.set("jobId", jobId);
    if (dateFrom) qs.set("dateFrom", dateFrom);
    if (dateTo) qs.set("dateTo", dateTo);
    if (includeArchived) qs.set("includeArchived", "true");
    const query = qs.toString();
    router.push(query ? `/reports?${query}` : "/reports");
  }

  function reset() {
    setJobId("");
    setDateFrom("");
    setDateTo("");
    setIncludeArchived(false);
    router.push("/reports");
  }

  const hasActiveFilters =
    !!filters.jobId ||
    !!filters.dateFrom ||
    !!filters.dateTo ||
    filters.includeArchived;

  return (
    <Card className="p-4 sm:p-5">
      <form
        onSubmit={apply}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
      >
        <div className="space-y-1.5">
          <Label htmlFor="report-job">Job</Label>
          <Select
            id="report-job"
            value={jobId}
            onChange={(e) => setJobId(e.target.value)}
            className="h-10"
          >
            <option value="">All accessible jobs</option>
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title}
                {job.archivedAt ? " (Archived)" : ""}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="report-date-from">Applied from</Label>
          <Input
            id="report-date-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-10"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="report-date-to">Applied to</Label>
          <Input
            id="report-date-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-10"
          />
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <Button type="submit" size="sm" className="h-10">
            Apply filters
          </Button>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10"
              onClick={reset}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset
            </Button>
          )}
        </div>

        <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="size-4 accent-primary"
          />
          Include archived jobs and candidates
        </label>
      </form>
    </Card>
  );
}
