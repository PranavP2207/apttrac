import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { requirePageUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getJobPipeline } from "@/features/pipeline/queries";
import { PipelineBoard } from "@/features/pipeline/components/pipeline-board";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default async function JobPipelinePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePageUser();
  const { id } = await params;
  const [pipeline, company] = await Promise.all([
    getJobPipeline(id),
    db.company.findUnique({
      where: { id: "singleton" },
      select: { timezone: true },
    }),
  ]);
  if (!pipeline) notFound();

  const timezone = company?.timezone || "UTC";
  const editable = user.role !== "HIRING_MANAGER";
  const keywords = Array.isArray(pipeline.matchKeywords)
    ? pipeline.matchKeywords.filter((k): k is string => typeof k === "string")
    : [];

  const totalApplicants = pipeline.stages.reduce(
    (sum, s) => sum + s.applications.length,
    0,
  );

  return (
    <div className="min-w-0">
      <Link
        href={`/jobs/${id}`}
        className="mb-5 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="size-4" />
        Back to {pipeline.title}
      </Link>

      <PageHeader
        title={`${pipeline.title} pipeline`}
        description={`${pipeline.department} · ${totalApplicants} active ${totalApplicants === 1 ? "applicant" : "applicants"}`}
      >
        <StatusBadge status={pipeline.status} />
        {pipeline.archivedAt && <Badge variant="secondary">Archived</Badge>}
        {editable && pipeline.status === "OPEN" && !pipeline.archivedAt && (
          <Button size="sm" asChild>
            <Link href={`/candidates/new?jobId=${id}`}>
              <Plus />
              Add candidate
            </Link>
          </Button>
        )}
      </PageHeader>

      <PipelineBoard
        job={{
          id: pipeline.id,
          title: pipeline.title,
          department: pipeline.department,
          status: pipeline.status,
          archivedAt: pipeline.archivedAt
            ? pipeline.archivedAt.toISOString()
            : null,
          pipelineVersion: pipeline.pipelineVersion,
          requirementsVersion: pipeline.requirementsVersion,
          matchKeywords: keywords,
        }}
        stages={pipeline.stages.map((s) => ({
          id: s.id,
          name: s.name,
          kind: s.kind,
          color: s.color,
          position: s.position,
          totalApplicationCount: s._count.applications,
          applications: s.applications.map((a) => ({
            ...a,
            appliedAt: a.appliedAt.toISOString(),
            stageEnteredAt: a.stageEnteredAt.toISOString(),
            hiredAt: a.hiredAt ? a.hiredAt.toISOString() : null,
            rejectedAt: a.rejectedAt ? a.rejectedAt.toISOString() : null,
            matchCalculatedAt: a.matchCalculatedAt
              ? a.matchCalculatedAt.toISOString()
              : null,
          })),
        }))}
        editable={editable}
        timezone={timezone}
      />
    </div>
  );
}
