import "server-only";
import type { InterviewMode, InterviewStatus, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { applicationScope, jobScope } from "@/lib/auth/permissions";

export type InterviewScorecardItem = {
  id: string;
  authorId: string;
  technicalRating: number;
  communicationRating: number;
  cultureFitRating: number;
  comments: string | null;
  submittedAt: string;
  updatedAt: string;
  author: {
    id: string;
    name: string;
  };
};

export type InterviewItem = {
  id: string;
  applicationId: string;
  title: string;
  interviewerId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  mode: InterviewMode;
  meetingUrl: string | null;
  location: string | null;
  status: InterviewStatus;
  completedAt: string | null;
  cancelledAt: string | null;
  updatedAt: string;
  interviewer: {
    id: string;
    name: string;
    email: string;
    role: Role;
  };
  application: {
    id: string;
    candidateId: string;
    jobId: string;
    candidate: {
      id: string;
      name: string;
      email: string;
    };
    job: {
      id: string;
      title: string;
      department: string;
    };
  };
  scorecards: InterviewScorecardItem[];
};

export type SchedulableApplication = {
  id: string;
  candidateId: string;
  candidateName: string;
  jobId: string;
  jobTitle: string;
};

export type InterviewerOption = {
  id: string;
  name: string;
  role: Role;
  assignedJobIds: string[];
};

export type InterviewsWorkspaceData = {
  timezone: string;
  currentUser: {
    id: string;
    name: string;
    role: Role;
  };
  interviews: InterviewItem[];
  schedulableApplications: SchedulableApplication[];
  interviewers: InterviewerOption[];
};

export async function getInterviewsWorkspaceData(): Promise<InterviewsWorkspaceData> {
  const user = await requireUser();
  const [company, interviews, applications, users] = await Promise.all([
    db.company.findUniqueOrThrow({
      where: { id: "singleton" },
      select: { timezone: true },
    }),
    db.interview.findMany({
      where: {
        application: applicationScope(user),
      },
      select: {
        id: true,
        applicationId: true,
        title: true,
        interviewerId: true,
        startsAt: true,
        endsAt: true,
        timezone: true,
        mode: true,
        meetingUrl: true,
        location: true,
        status: true,
        completedAt: true,
        cancelledAt: true,
        updatedAt: true,
        interviewer: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        application: {
          select: {
            id: true,
            candidateId: true,
            jobId: true,
            candidate: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
            job: {
              select: {
                id: true,
                title: true,
                department: true,
              },
            },
          },
        },
        scorecards: {
          select: {
            id: true,
            authorId: true,
            technicalRating: true,
            communicationRating: true,
            cultureFitRating: true,
            comments: true,
            submittedAt: true,
            updatedAt: true,
            author: {
              select: {
                id: true,
                name: true,
              },
            },
          },
          orderBy: { submittedAt: "asc" },
        },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    }),
    db.application.findMany({
      where: {
        ...applicationScope(user),
        candidate: { archivedAt: null },
        job: { ...jobScope(user), archivedAt: null },
      },
      select: {
        id: true,
        candidateId: true,
        jobId: true,
        candidate: { select: { name: true } },
        job: { select: { title: true } },
      },
      orderBy: [
        { candidate: { name: "asc" } },
        { job: { title: "asc" } },
        { id: "asc" },
      ],
    }),
    db.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        role: true,
        jobMemberships: {
          select: { jobId: true },
        },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  ]);

  return {
    timezone: company.timezone,
    currentUser: {
      id: user.id,
      name: user.name,
      role: user.role,
    },
    interviews: interviews.map((interview) => ({
      ...interview,
      startsAt: interview.startsAt.toISOString(),
      endsAt: interview.endsAt.toISOString(),
      completedAt: interview.completedAt?.toISOString() ?? null,
      cancelledAt: interview.cancelledAt?.toISOString() ?? null,
      updatedAt: interview.updatedAt.toISOString(),
      scorecards: interview.scorecards.map((scorecard) => ({
        ...scorecard,
        submittedAt: scorecard.submittedAt.toISOString(),
        updatedAt: scorecard.updatedAt.toISOString(),
      })),
    })),
    schedulableApplications: applications.map((app) => ({
      id: app.id,
      candidateId: app.candidateId,
      candidateName: app.candidate.name,
      jobId: app.jobId,
      jobTitle: app.job.title,
    })),
    interviewers: users.map((member) => ({
      id: member.id,
      name: member.name,
      role: member.role,
      assignedJobIds: member.jobMemberships.map((m) => m.jobId),
    })),
  };
}
