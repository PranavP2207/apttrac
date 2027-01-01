import "server-only";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { jobScope } from "@/lib/auth/permissions";

export async function getJobPipeline(jobId: string) {
  const user = await requireUser();
  return db.job.findFirst({
    where: { id: jobId, ...jobScope(user) },
    select: {
      id: true,
      title: true,
      department: true,
      status: true,
      archivedAt: true,
      pipelineVersion: true,
      requirementsVersion: true,
      matchKeywords: true,
      stages: {
        where: { archivedAt: null },
        orderBy: { position: "asc" },
        select: {
          id: true,
          jobId: true,
          name: true,
          kind: true,
          position: true,
          color: true,
          archivedAt: true,
          // Includes archived-candidate apps so stage retirement UI mirrors server rules.
          _count: {
            select: { applications: true },
          },
          applications: {
            where: { candidate: { archivedAt: null } },
            orderBy: [{ position: "asc" }, { appliedAt: "asc" }, { id: "asc" }],
            select: {
              id: true,
              jobId: true,
              stageId: true,
              position: true,
              version: true,
              appliedAt: true,
              stageEnteredAt: true,
              hiredAt: true,
              rejectedAt: true,
              matchScore: true,
              matchDetails: true,
              matchCalculatedAt: true,
              matchJobVersion: true,
              matchResumeId: true,
              resumeId: true,
              resume: {
                select: {
                  id: true,
                  originalName: true,
                  parseStatus: true,
                },
              },
              candidate: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  rating: true,
                  source: true,
                  archivedAt: true,
                  resumeId: true,
                  resume: {
                    select: {
                      id: true,
                      originalName: true,
                      parseStatus: true,
                    },
                  },
                  tags: {
                    orderBy: { tag: { name: "asc" } },
                    select: {
                      tag: {
                        select: {
                          id: true,
                          name: true,
                          color: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
}

export type JobPipelineData = NonNullable<
  Awaited<ReturnType<typeof getJobPipeline>>
>;
export type PipelineStageData = JobPipelineData["stages"][number];
export type PipelineApplicationData = PipelineStageData["applications"][number];
