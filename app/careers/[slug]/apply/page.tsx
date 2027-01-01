import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin } from "lucide-react";
import { PublicApplyForm } from "@/features/careers/components/public-apply-form";
import {
  getPublicCompany,
  getPublicOpenJobBySlug,
} from "@/features/careers/queries";
import { Badge } from "@/components/ui/badge";
import { humanize } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const job = await getPublicOpenJobBySlug(slug);
  if (!job) return { title: "Role not found" };
  return {
    title: `Apply — ${job.title}`,
    description: `Submit your application for ${job.title}.`,
  };
}

export default async function CareersApplyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [company, job] = await Promise.all([
    getPublicCompany(),
    getPublicOpenJobBySlug(slug),
  ]);
  if (!job) notFound();

  return (
    <div className="space-y-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <Link
            href={`/careers/${job.slug}`}
            className="inline-flex items-center gap-2 font-medium text-muted-foreground transition-colors hover:text-primary"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to role
          </Link>
          <span className="text-border" aria-hidden="true">
            |
          </span>
          <Link
            href="/careers"
            className="text-muted-foreground transition-colors hover:text-primary hover:underline"
          >
            All open roles
          </Link>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{job.department}</Badge>
            <Badge variant="outline">{humanize(job.type)}</Badge>
          </div>

          <h1 className="text-balance break-words text-2xl font-semibold tracking-tight sm:text-3xl">
            Apply for {job.title}
          </h1>

          <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin className="size-4 shrink-0" aria-hidden="true" />
            <span className="break-words">{job.location}</span>
          </p>
        </div>
      </div>

      <PublicApplyForm
        job={{
          slug: job.slug,
          title: job.title,
          department: job.department,
          location: job.location,
        }}
        companyName={company.name}
      />
    </div>
  );
}
