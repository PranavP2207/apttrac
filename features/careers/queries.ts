import "server-only";
import type { JobType, SalaryPeriod } from "@prisma/client";
import { db } from "@/lib/db";

export type PublicCompany = {
  name: string;
  website: string | null;
  logoUrl: string | null;
  contactEmail: string | null;
  careersHeadline: string | null;
  careersDescription: string | null;
  timezone: string;
  currency: string;
};

export type PublicJobSummary = {
  id: string;
  slug: string;
  title: string;
  department: string;
  location: string;
  type: JobType;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string;
  salaryPeriod: SalaryPeriod;
  publishedAt: Date | null;
};

export type PublicJobDetail = PublicJobSummary & {
  description: string;
  requirements: string;
};

export type PublicJobsListing = {
  jobs: PublicJobSummary[];
  departments: string[];
  locations: string[];
};

const DEFAULT_COMPANY: PublicCompany = {
  name: "AptTraC",
  website: null,
  logoUrl: null,
  contactEmail: null,
  careersHeadline: "Open roles",
  careersDescription: null,
  timezone: "UTC",
  currency: "USD",
};

export async function getPublicCompany(): Promise<PublicCompany> {
  const company = await db.company.findUnique({
    where: { id: "singleton" },
    select: {
      name: true,
      website: true,
      logoUrl: true,
      contactEmail: true,
      careersHeadline: true,
      careersDescription: true,
      timezone: true,
      currency: true,
    },
  });

  return company ?? DEFAULT_COMPANY;
}

export async function listPublicOpenJobs(filters?: {
  q?: string;
  department?: string;
  location?: string;
}): Promise<PublicJobsListing> {
  const openJobs = await db.job.findMany({
    where: {
      status: "OPEN",
      archivedAt: null,
    },
    select: {
      id: true,
      slug: true,
      title: true,
      department: true,
      location: true,
      type: true,
      salaryMin: true,
      salaryMax: true,
      salaryCurrency: true,
      salaryPeriod: true,
      publishedAt: true,
    },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
  });

  // Collect facet options across all open roles so filters remain navigable.
  const departments = Array.from(
    new Set(openJobs.map((job) => job.department.trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));
  const locations = Array.from(
    new Set(openJobs.map((job) => job.location.trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const query = filters?.q?.trim().toLowerCase() ?? "";
  const department = filters?.department?.trim().toLowerCase() ?? "";
  const location = filters?.location?.trim().toLowerCase() ?? "";

  // Case-insensitive filtering in JS keeps behavior identical across SQLite and PostgreSQL.
  const jobs = openJobs.filter((job) => {
    if (department && job.department.trim().toLowerCase() !== department) {
      return false;
    }
    if (location && job.location.trim().toLowerCase() !== location) {
      return false;
    }
    if (query) {
      const searchable =
        `${job.title} ${job.department} ${job.location}`.toLowerCase();
      if (!searchable.includes(query)) {
        return false;
      }
    }
    return true;
  });

  return { jobs, departments, locations };
}

export async function getPublicOpenJobBySlug(
  slug: string,
): Promise<PublicJobDetail | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) return null;

  return db.job.findFirst({
    where: {
      slug: cleanSlug,
      status: "OPEN",
      archivedAt: null,
    },
    select: {
      id: true,
      slug: true,
      title: true,
      department: true,
      location: true,
      type: true,
      salaryMin: true,
      salaryMax: true,
      salaryCurrency: true,
      salaryPeriod: true,
      description: true,
      requirements: true,
      publishedAt: true,
    },
  });
}
