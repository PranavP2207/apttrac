import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  Star,
  Video,
} from "lucide-react";
import { requirePageUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { getCandidate, candidateOptions } from "@/features/candidates/queries";
import { CandidateTimeline } from "@/features/candidates/components/candidate-timeline";
import { ApplicationDialog } from "@/features/candidates/components/application-dialog";
import { ResumePanel } from "@/features/resumes/components/resume-panel";
import { MatchBadge } from "@/features/resumes/components/match-badge";
import { getMentionableUsers } from "@/features/notes/queries";
import { NotesPanel } from "@/features/notes/components/notes-panel";
import { listEmailTemplates } from "@/features/email/queries";
import { SendEmailDialog } from "@/features/email/components/send-email-dialog";
import { InterviewDialog } from "@/features/interviews/components/interview-dialog";
import { ScorecardDialog } from "@/features/interviews/components/scorecard-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { RecordActions } from "@/components/shared/record-actions";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { humanize, initials } from "@/lib/utils";
import { formatDate } from "@/lib/dates";

export default async function CandidatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePageUser(),
    { id } = await params;
  const editable = user.role !== "HIRING_MANAGER";

  const [candidate, options, company, mentionableUsers, emailTemplates] =
    await Promise.all([
      getCandidate(id),
      candidateOptions(),
      db.company.findUnique({
        where: { id: "singleton" },
        select: { name: true, timezone: true },
      }),
      getMentionableUsers(id),
      editable ? listEmailTemplates(true) : Promise.resolve([]),
    ]);
  if (!candidate) notFound();

  const timezone = company?.timezone || "UTC";
  const companyName = company?.name || "AptTraC";

  const jobs = options.jobs.filter(
    (j) =>
      j.status === "OPEN" &&
      !j.archivedAt &&
      !candidate.applications.some((a) => a.jobId === j.id),
  );

  const schedulableApplications = candidate.archivedAt
    ? []
    : candidate.applications
        .filter((a) => !a.job.archivedAt)
        .map((a) => ({
          id: a.id,
          candidateId: candidate.id,
          candidateName: candidate.name,
          jobId: a.jobId,
          jobTitle: a.job.title,
        }));

  const noteApplications = candidate.applications.map((a) => ({
    id: a.id,
    jobId: a.jobId,
    jobTitle: a.job.title,
  }));

  const emailApplications = candidate.applications.map((a) => ({
    id: a.id,
    jobId: a.jobId,
    jobTitle: a.job.title,
    jobDepartment: a.job.department,
    jobLocation: a.job.location,
  }));

  const allInterviews = candidate.applications
    .flatMap((a) =>
      a.interviews.map((interview) => ({
        ...interview,
        jobId: a.jobId,
        jobTitle: a.job.title,
      })),
    )
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());

  const scorecards = allInterviews.flatMap((i) => i.scorecards);
  const avg = (values: number[]) =>
    values.length
      ? (values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(1)
      : null;

  const technicalAvg = avg(scorecards.map((s) => s.technicalRating));
  const communicationAvg = avg(scorecards.map((s) => s.communicationRating));
  const cultureFitAvg = avg(scorecards.map((s) => s.cultureFitRating));
  const overallAvg = scorecards.length
    ? (
        scorecards.reduce(
          (sum, s) =>
            sum +
            s.technicalRating +
            s.communicationRating +
            s.cultureFitRating,
          0,
        ) /
        (scorecards.length * 3)
      ).toFixed(1)
    : null;

  return (
    <>
      <Link
        href="/candidates"
        className="mb-5 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="size-4" />
        All candidates
      </Link>
      <PageHeader
        title={candidate.name}
        description="Every conversation, connected."
      >
        {editable && (
          <SendEmailDialog
            candidate={{
              id: candidate.id,
              name: candidate.name,
              email: candidate.email,
            }}
            applications={emailApplications}
            templates={emailTemplates.map((t) => ({
              id: t.id,
              name: t.name,
              type: t.type,
              subject: t.subject,
              body: t.body,
              isActive: t.isActive,
            }))}
            companyName={companyName}
            senderName={user.name}
            disabled={!!candidate.archivedAt}
          />
        )}
        {editable && (
          <RecordActions
            kind="candidate"
            id={id}
            revision={candidate.updatedAt.toISOString()}
            archived={!!candidate.archivedAt}
          />
        )}
      </PageHeader>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <Card>
            <CardContent className="pt-6">
              <div className="mb-5 flex items-center gap-4">
                <Avatar className="size-14">
                  <AvatarFallback>{initials(candidate.name)}</AvatarFallback>
                </Avatar>
                <div>
                  <p className="text-sm font-semibold">
                    {humanize(candidate.source)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Added {formatDate(candidate.createdAt, timezone)}
                  </p>
                </div>
              </div>
              {candidate.archivedAt && (
                <Badge variant="secondary" className="mb-4">
                  Archived candidate
                </Badge>
              )}
              <div className="space-y-3 text-sm">
                <a
                  href={`mailto:${candidate.email}`}
                  className="flex items-start gap-2 hover:text-primary"
                >
                  <Mail className="mt-0.5 size-4 shrink-0" />
                  <span className="break-all">{candidate.email}</span>
                </a>
                {candidate.phone && (
                  <p className="flex gap-2">
                    <Phone className="size-4 shrink-0" />
                    {candidate.phone}
                  </p>
                )}
                {candidate.linkedinUrl && (
                  <a
                    href={candidate.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex gap-2 text-primary hover:underline"
                  >
                    <ExternalLink className="size-4" />
                    LinkedIn profile
                  </a>
                )}
              </div>
              {candidate.sourceDetails && (
                <p className="mt-4 break-words text-xs text-muted-foreground">
                  {candidate.sourceDetails}
                </p>
              )}
              <div className="mt-6 border-t pt-5">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  Recruiter rating
                </p>
                {candidate.rating ? (
                  <span
                    className="flex items-center gap-2 text-sm font-semibold"
                    aria-label={`${candidate.rating} out of 5 stars`}
                  >
                    <Star className="size-4 fill-amber-400 text-amber-400" />
                    {candidate.rating} / 5
                  </span>
                ) : (
                  <p className="text-sm text-muted-foreground">Unrated</p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  {candidate.tags.map(({ tag }) => (
                    <Badge key={tag.id} variant="secondary">
                      {tag.name}
                    </Badge>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>At a glance</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                {candidate.summary ||
                  "Add a summary to help the team get to know this person."}
              </p>
              <div className="mt-5 border-t pt-4">
                <p className="text-sm font-medium">Interview feedback</p>
                <p className="mt-2 text-2xl font-semibold tabular-nums">
                  {overallAvg ? `${overallAvg} / 5` : "Awaiting feedback"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {overallAvg
                    ? `Average across ${scorecards.length} visible scorecard${scorecards.length === 1 ? "" : "s"}, with equal weight for all three criteria.`
                    : "Submitted scorecards will appear here."}
                </p>
                {overallAvg && (
                  <dl className="mt-4 space-y-2 border-t pt-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Technical</dt>
                      <dd className="font-semibold tabular-nums">
                        {technicalAvg} / 5
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Communication</dt>
                      <dd className="font-semibold tabular-nums">
                        {communicationAvg} / 5
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">Culture fit</dt>
                      <dd className="font-semibold tabular-nums">
                        {cultureFitAvg} / 5
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
            </CardContent>
          </Card>
          <ResumePanel
            candidateId={candidate.id}
            resume={
              candidate.resume
                ? {
                    id: candidate.resume.id,
                    originalName: candidate.resume.originalName,
                    parseStatus: candidate.resume.parseStatus,
                    parseError: candidate.resume.parseError,
                    sizeBytes: candidate.resume.sizeBytes,
                    parsedAt: candidate.resume.parsedAt
                      ? candidate.resume.parsedAt.toISOString()
                      : null,
                  }
                : null
            }
            editable={editable && !candidate.archivedAt}
            timezone={timezone}
          />
        </div>
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
              <CardTitle>Applications</CardTitle>
              {editable && !candidate.archivedAt && (
                <ApplicationDialog candidateId={id} jobs={jobs} />
              )}
            </CardHeader>
            <CardContent>
              {candidate.applications.length ? (
                <ul className="divide-y">
                  {candidate.applications.map((a) => {
                    const effectiveResumeId = a.resumeId ?? candidate.resumeId;
                    const effectiveParseStatus =
                      a.resume?.parseStatus ??
                      candidate.resume?.parseStatus ??
                      null;
                    const hasKeywords =
                      Array.isArray(a.job.matchKeywords) &&
                      a.job.matchKeywords.length > 0;
                    return (
                      <li
                        key={a.id}
                        className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0"
                      >
                        <div className="min-w-0 space-y-2">
                          <div>
                            <Link
                              href={`/jobs/${a.jobId}`}
                              className="text-sm font-semibold hover:text-primary"
                            >
                              {a.job.title}
                            </Link>
                            <p className="mt-1 text-xs text-muted-foreground">
                              Applied {formatDate(a.appliedAt, timezone)}
                              {a.job.archivedAt ? " · Archived job" : ""}
                            </p>
                          </div>
                          <MatchBadge
                            applicationId={a.id}
                            matchScore={a.matchScore}
                            matchDetails={a.matchDetails}
                            matchCalculatedAt={
                              a.matchCalculatedAt
                                ? a.matchCalculatedAt.toISOString()
                                : null
                            }
                            matchJobVersion={a.matchJobVersion}
                            matchResumeId={a.matchResumeId}
                            jobRequirementsVersion={a.job.requirementsVersion}
                            effectiveResumeId={effectiveResumeId}
                            resumeParseStatus={effectiveParseStatus}
                            hasKeywords={hasKeywords}
                            editable={
                              editable &&
                              !candidate.archivedAt &&
                              !a.job.archivedAt
                            }
                            showRecalculateInline
                          />
                        </div>
                        <Badge variant="secondary">{a.stage.name}</Badge>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="py-3 text-sm text-muted-foreground">
                  No applications yet. Add this candidate to an open job when
                  the right opportunity comes along.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CalendarDays
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                  Interviews &amp; scorecards
                </CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">
                  Scheduled conversations and structured feedback.
                </p>
              </div>
              {schedulableApplications.length > 0 && (
                <InterviewDialog
                  applications={schedulableApplications}
                  interviewers={mentionableUsers}
                  defaultApplicationId={schedulableApplications[0]?.id}
                  defaultTimezone={timezone}
                  trigger={
                    <Button size="sm" type="button">
                      <CalendarDays className="size-4" aria-hidden="true" />
                      Schedule interview
                    </Button>
                  }
                />
              )}
            </CardHeader>
            <CardContent>
              {allInterviews.length ? (
                <ul className="divide-y">
                  {allInterviews.map((interview) => {
                    const isAssignedInterviewer =
                      interview.interviewerId === user.id;
                    const ownScorecard =
                      interview.scorecards.find(
                        (s) => s.authorId === user.id,
                      ) ?? null;
                    return (
                      <li
                        key={interview.id}
                        className="space-y-3 py-4 first:pt-0 last:pb-0"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold">
                                {interview.title}
                              </p>
                              <StatusBadge status={interview.status} />
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {interview.jobTitle} · Interviewer:{" "}
                              {interview.interviewer.name}
                            </p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {formatDate(
                                interview.startsAt,
                                interview.timezone,
                                "MMM d, yyyy · h:mm a",
                              )}{" "}
                              –{" "}
                              {formatDate(
                                interview.endsAt,
                                interview.timezone,
                                "h:mm a",
                              )}{" "}
                              ({interview.timezone})
                            </p>
                            <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs text-muted-foreground">
                              {interview.mode === "ONLINE" &&
                                interview.meetingUrl && (
                                  <a
                                    href={interview.meetingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-primary hover:underline"
                                  >
                                    <Video
                                      className="size-3.5"
                                      aria-hidden="true"
                                    />
                                    Meeting link
                                  </a>
                                )}
                              {interview.mode === "ONSITE" &&
                                interview.location && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin
                                      className="size-3.5"
                                      aria-hidden="true"
                                    />
                                    {interview.location}
                                  </span>
                                )}
                            </div>
                          </div>
                          {isAssignedInterviewer &&
                            interview.status !== "CANCELLED" && (
                              <ScorecardDialog
                                interview={{
                                  id: interview.id,
                                  title: interview.title,
                                  candidateName: candidate.name,
                                  jobTitle: interview.jobTitle,
                                  interviewerId: interview.interviewerId,
                                  status: interview.status,
                                }}
                                existingScorecard={
                                  ownScorecard
                                    ? {
                                        technicalRating:
                                          ownScorecard.technicalRating,
                                        communicationRating:
                                          ownScorecard.communicationRating,
                                        cultureFitRating:
                                          ownScorecard.cultureFitRating,
                                        comments: ownScorecard.comments,
                                      }
                                    : null
                                }
                                triggerLabel={
                                  ownScorecard
                                    ? "Edit scorecard"
                                    : "Submit scorecard"
                                }
                                triggerVariant="outline"
                                triggerSize="sm"
                              />
                            )}
                        </div>
                        {interview.scorecards.length > 0 && (
                          <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                            {interview.scorecards.map((sc) => (
                              <div key={sc.id} className="space-y-1 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-medium">
                                    Scorecard by {sc.author.name}
                                  </span>
                                  <span className="text-muted-foreground tabular-nums">
                                    Technical {sc.technicalRating}/5 ·
                                    Communication {sc.communicationRating}/5 ·
                                    Culture fit {sc.cultureFitRating}/5
                                  </span>
                                </div>
                                {sc.comments && (
                                  <p className="whitespace-pre-wrap break-words text-muted-foreground">
                                    {sc.comments}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="py-2 text-sm text-muted-foreground">
                  No interviews scheduled yet.
                </p>
              )}
            </CardContent>
          </Card>

          <NotesPanel
            candidateId={candidate.id}
            applications={noteApplications}
            mentionableUsers={mentionableUsers}
            notes={candidate.notes.map((n) => ({
              ...n,
              createdAt: n.createdAt.toISOString(),
            }))}
            currentUserId={user.id}
            currentUserRole={user.role}
            timezone={timezone}
            disabled={!!candidate.archivedAt}
          />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mail className="size-4 text-primary" aria-hidden="true" />
                Email history
                <span className="ml-1 text-sm font-normal text-muted-foreground tabular-nums">
                  {candidate.emailLogs.length}
                </span>
              </CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                Rendered message snapshots stored locally (simulated delivery).
              </p>
            </CardHeader>
            <CardContent>
              {candidate.emailLogs.length ? (
                <ul className="divide-y">
                  {candidate.emailLogs.map((log) => (
                    <li
                      key={log.id}
                      className="space-y-2 py-4 first:pt-0 last:pb-0"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{log.subject}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            To {log.toEmail}
                            {log.application
                              ? ` · ${log.application.job.title}`
                              : ""}
                            {log.sentBy ? ` · by ${log.sentBy.name}` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant="secondary">
                            {humanize(log.status)}
                          </Badge>
                          <time
                            dateTime={(
                              log.sentAt ?? log.createdAt
                            ).toISOString()}
                            className="text-xs text-muted-foreground"
                          >
                            {formatDate(
                              log.sentAt ?? log.createdAt,
                              timezone,
                              "MMM d, yyyy · h:mm a",
                            )}
                          </time>
                        </div>
                      </div>
                      <p className="whitespace-pre-wrap break-words rounded-md bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
                        {log.body}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-2 text-sm text-muted-foreground">
                  No emails logged for this candidate yet.
                </p>
              )}
            </CardContent>
          </Card>

          <CandidateTimeline candidate={candidate} timezone={timezone} />
        </div>
      </div>
    </>
  );
}
