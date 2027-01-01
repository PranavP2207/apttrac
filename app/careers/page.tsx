import type { Metadata } from "next";
import { BriefcaseBusiness } from "lucide-react";
import { CareersJobList } from "@/features/careers/components/careers-job-list";
import {
  getPublicCompany,
  listPublicOpenJobs,
} from "@/features/careers/queries";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const company = await getPublicCompany();
  return {
    title: `Careers at ${company.name}`,
    description:
      company.careersDescription ??
      `Explore open opportunities at ${company.name}.`,
  };
}

export default async function CareersPage() {
  const [company, listing] = await Promise.all([
    getPublicCompany(),
    listPublicOpenJobs(),
  ]);
  const { jobs, departments, locations } = listing;

  const headline =
    company.careersHeadline?.trim() || `Careers at ${company.name}`;
  const description =
    company.careersDescription?.trim() ||
    "Explore our open roles and find a team where you can do meaningful work.";

  return (
    <div className="space-y-10 sm:space-y-12">
      <section className="max-w-3xl space-y-5">
        <div className="inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground shadow-sm">
          <BriefcaseBusiness
            className="size-3.5 text-primary"
            aria-hidden="true"
          />
          <span className="tabular-nums">
            {jobs.length} open {jobs.length === 1 ? "role" : "roles"} at{" "}
            {company.name}
          </span>
        </div>

        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl">
          {headline}
        </h1>

        <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          {description}
        </p>
      </section>

      <CareersJobList
        jobs={jobs}
        departments={departments}
        locations={locations}
      />
    </div>
  );
}
