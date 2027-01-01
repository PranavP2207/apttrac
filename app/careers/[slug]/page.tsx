import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Banknote, MapPin } from "lucide-react";
import { formatSalaryRange } from "@/features/careers/components/careers-job-list";
import { getPublicOpenJobBySlug } from "@/features/careers/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    title: job.title,
    description: `${job.department} · ${job.location} · ${humanize(job.type)}`,
  };
}

export default async function CareersJobDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const job = await getPublicOpenJobBySlug(slug);
  if (!job) notFound();

  const salary = formatSalaryRange(job);

  return (
    <div className="space-y-8">
      <Link
        href="/careers"
        className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        All open roles
      </Link>

      <div className="flex flex-col gap-6 border-b pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{job.department}</Badge>
            <Badge variant="outline">{humanize(job.type)}</Badge>
          </div>

          <h1 className="text-balance break-words text-2xl font-semibold tracking-tight sm:text-3xl lg:text-4xl">
            {job.title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <MapPin className="size-4 shrink-0" aria-hidden="true" />
              <span className="break-words">{job.location}</span>
            </span>
            {salary && (
              <span className="inline-flex min-w-0 items-center gap-1.5 tabular-nums">
                <Banknote className="size-4 shrink-0" aria-hidden="true" />
                <span className="break-words">{salary}</span>
              </span>
            )}
          </div>
        </div>

        <Button size="lg" asChild className="w-full shrink-0 sm:w-auto">
          <Link href={`/careers/${job.slug}/apply`}>
            Apply for this role
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>About the role</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap break-words text-sm leading-7 text-foreground/90 sm:text-[15px]">
                {job.description}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Requirements</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap break-words text-sm leading-7 text-foreground/90 sm:text-[15px]">
                {job.requirements}
              </p>
            </CardContent>
          </Card>
        </div>

        <aside aria-label="Role summary" className="lg:sticky lg:top-28">
          <Card>
            <CardHeader>
              <CardTitle>Ready to apply?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <p className="text-sm leading-relaxed text-muted-foreground">
                We read every application carefully and aim to follow up with
                clear next steps.
              </p>

              <dl className="space-y-3 border-t pt-4 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Department</dt>
                  <dd className="min-w-0 break-words text-right font-medium">
                    {job.department}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Location</dt>
                  <dd className="min-w-0 break-words text-right font-medium">
                    {job.location}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Employment type</dt>
                  <dd className="min-w-0 break-words text-right font-medium">
                    {humanize(job.type)}
                  </dd>
                </div>
                {salary && (
                  <div className="flex items-start justify-between gap-4">
                    <dt className="text-muted-foreground">Compensation</dt>
                    <dd className="min-w-0 break-words text-right font-medium tabular-nums">
                      {salary}
                    </dd>
                  </div>
                )}
              </dl>

              <Button size="lg" className="w-full" asChild>
                <Link href={`/careers/${job.slug}/apply`}>
                  Apply for this role
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
