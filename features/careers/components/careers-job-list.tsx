"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  BriefcaseBusiness,
  MapPin,
  Search,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { humanize } from "@/lib/utils";

export type PublicJobCard = {
  id: string;
  slug: string;
  title: string;
  department: string;
  location: string;
  type: string;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  salaryPeriod: string;
  publishedAt: Date | string | null;
};

export function formatSalaryRange(job: {
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  salaryPeriod: string;
}): string | null {
  if (job.salaryMin === null && job.salaryMax === null) return null;
  const amount = (value: number) =>
    `${job.salaryCurrency} ${value.toLocaleString("en-US")}`;
  const period = job.salaryPeriod.toLowerCase();
  if (job.salaryMin !== null && job.salaryMax !== null) {
    return `${amount(job.salaryMin)} – ${amount(job.salaryMax)} / ${period}`;
  }
  if (job.salaryMin !== null) {
    return `${amount(job.salaryMin)}+ / ${period}`;
  }
  return `Up to ${amount(job.salaryMax!)} / ${period}`;
}

export function CareersJobList({
  jobs,
  departments: initialDepartments,
  locations: initialLocations,
}: {
  jobs: PublicJobCard[];
  departments?: string[];
  locations?: string[];
}) {
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [location, setLocation] = useState("");

  const departments = useMemo(
    () =>
      initialDepartments ??
      Array.from(new Set(jobs.map((job) => job.department))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [initialDepartments, jobs],
  );

  const locations = useMemo(
    () =>
      initialLocations ??
      Array.from(new Set(jobs.map((job) => job.location))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [initialLocations, jobs],
  );

  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((job) => {
      if (department && job.department !== department) return false;
      if (location && job.location !== location) return false;
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.department.toLowerCase().includes(q) ||
        job.location.toLowerCase().includes(q) ||
        humanize(job.type).toLowerCase().includes(q)
      );
    });
  }, [jobs, query, department, location]);

  const hasFilters = Boolean(query.trim() || department || location);

  function clearFilters() {
    setQuery("");
    setDepartment("");
    setLocation("");
  }

  if (jobs.length === 0) {
    return (
      <Card>
        <EmptyState
          title="No open roles right now"
          description="We are not actively hiring for any positions today. Check back soon as new opportunities open up."
          icon={BriefcaseBusiness}
        />
      </Card>
    );
  }

  return (
    <section aria-label="Open roles" className="space-y-6">
      <Card className="p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="careers-search">Search</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="careers-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Role, team, or location…"
                aria-label="Search open roles"
                className="pl-9"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-2">
            <Label htmlFor="careers-department">Department</Label>
            <Select
              id="careers-department"
              aria-label="Filter by department"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
            >
              <option value="">All departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-2">
            <Label htmlFor="careers-location">Location</Label>
            <Select
              id="careers-location"
              aria-label="Filter by location"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            >
              <option value="">All locations</option>
              {locations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          role="status"
          aria-live="polite"
          className="text-sm text-muted-foreground tabular-nums"
        >
          {filteredJobs.length === 0
            ? "No open roles match your search"
            : `${filteredJobs.length} open ${filteredJobs.length === 1 ? "role" : "roles"}`}
        </p>
        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearFilters}
          >
            <X aria-hidden="true" />
            Clear filters
          </Button>
        )}
      </div>

      {filteredJobs.length > 0 ? (
        <ul className="space-y-4">
          {filteredJobs.map((job) => {
            const salary = formatSalaryRange(job);
            return (
              <li key={job.slug}>
                <Card className="p-5 transition-all hover:border-primary/30 hover:shadow-md sm:p-6">
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary">{job.department}</Badge>
                        <Badge variant="outline">{humanize(job.type)}</Badge>
                      </div>

                      <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
                        <Link
                          href={`/careers/${job.slug}`}
                          className="break-words hover:text-primary hover:underline"
                        >
                          {job.title}
                        </Link>
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <MapPin
                            className="size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="break-words">{job.location}</span>
                        </span>
                        {salary && (
                          <span className="inline-flex min-w-0 items-center gap-1.5 tabular-nums">
                            <Banknote
                              className="size-4 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="break-words">{salary}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/careers/${job.slug}`}>View role</Link>
                      </Button>
                      <Button size="sm" asChild>
                        <Link href={`/careers/${job.slug}/apply`}>
                          Apply
                          <ArrowRight aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      ) : (
        <Card>
          <EmptyState
            title="No matching roles"
            description="Try adjusting your search or clearing the department and location filters."
          >
            <Button type="button" variant="outline" onClick={clearFilters}>
              Clear filters
            </Button>
          </EmptyState>
        </Card>
      )}
    </section>
  );
}
