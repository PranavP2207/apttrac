"use client";

import * as React from "react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  List,
  MapPin,
  Pencil,
  Star,
  Video,
  XCircle,
} from "lucide-react";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { InterviewItem, InterviewsWorkspaceData } from "../queries";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { InterviewDialog } from "./interview-dialog";
import { ScorecardDialog } from "./scorecard-dialog";
import { InterviewCalendar } from "./interview-calendar";

type ViewMode = "list" | "calendar";
type StatusFilter = "ALL" | "SCHEDULED" | "COMPLETED" | "CANCELLED";

const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

function isSafeHttpUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export function InterviewsWorkspace({
  data,
  initialMonth,
  initialToday,
}: {
  data: InterviewsWorkspaceData;
  initialMonth?: string;
  initialToday?: string;
}) {
  const router = useRouter();
  const {
    timezone,
    currentUser,
    interviews,
    schedulableApplications,
    interviewers,
  } = data;

  const [view, setView] = useState<ViewMode>("list");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [createOpen, setCreateOpen] = useState(false);
  const [editingInterview, setEditingInterview] =
    useState<InterviewItem | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const next = {
      ALL: interviews.length,
      SCHEDULED: 0,
      COMPLETED: 0,
      CANCELLED: 0,
    };
    for (const item of interviews) {
      if (item.status === "SCHEDULED") next.SCHEDULED += 1;
      else if (item.status === "COMPLETED") next.COMPLETED += 1;
      else if (item.status === "CANCELLED") next.CANCELLED += 1;
    }
    return next;
  }, [interviews]);

  const orderedInterviews = useMemo(() => {
    const filtered =
      statusFilter === "ALL"
        ? interviews
        : interviews.filter((item) => item.status === statusFilter);

    const scheduled = filtered
      .filter((item) => item.status === "SCHEDULED")
      .sort(
        (a, b) =>
          new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
      );
    const others = filtered
      .filter((item) => item.status !== "SCHEDULED")
      .sort(
        (a, b) =>
          new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
      );
    return [...scheduled, ...others];
  }, [interviews, statusFilter]);

  async function mutateStatus(
    interview: InterviewItem,
    action: "complete" | "cancel",
  ) {
    setPendingId(interview.id);
    try {
      const response = await fetch(`/api/interviews/${interview.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          expectedUpdatedAt: new Date(interview.updatedAt).toISOString(),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(
          result.error ||
            (action === "complete"
              ? "Couldn’t mark interview as completed."
              : "Couldn’t cancel interview."),
        );
        return;
      }
      toast.success(
        action === "complete"
          ? "Interview marked as completed"
          : "Interview cancelled",
      );
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setPendingId(null);
    }
  }

  function renderInterviewCard(interview: InterviewItem, highlighted = false) {
    const isAssignedInterviewer = interview.interviewerId === currentUser.id;
    const isPrivileged =
      currentUser.role === "ADMIN" || currentUser.role === "RECRUITER";
    const canComplete =
      interview.status === "SCHEDULED" &&
      (isPrivileged || isAssignedInterviewer);
    const canReschedule = interview.status === "SCHEDULED";
    const canCancel = interview.status === "SCHEDULED";
    const canScorecard =
      isAssignedInterviewer && interview.status !== "CANCELLED";

    const ownScorecard =
      interview.scorecards.find((s) => s.authorId === currentUser.id) ?? null;
    const primaryScorecard = ownScorecard ?? interview.scorecards[0] ?? null;
    const isPending = pendingId === interview.id;

    return (
      <Card
        key={interview.id}
        className={cn(
          "flex flex-col justify-between p-5 transition-shadow",
          highlighted && "ring-2 ring-primary/40",
        )}
      >
        <div>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-primary">
                {formatDate(
                  interview.startsAt,
                  timezone,
                  "EEE, MMM d · h:mm a",
                )}{" "}
                – {formatDate(interview.endsAt, timezone, "h:mm a")}
              </p>
              {interview.timezone !== timezone && (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {formatDate(interview.startsAt, interview.timezone, "h:mm a")}{" "}
                  – {formatDate(interview.endsAt, interview.timezone, "h:mm a")}{" "}
                  ({interview.timezone})
                </p>
              )}
            </div>
            <StatusBadge status={interview.status} />
          </div>

          <h2 className="text-base font-semibold">
            <Link
              href={`/candidates/${interview.application.candidate.id}`}
              className="hover:text-primary hover:underline"
            >
              {interview.application.candidate.name}
            </Link>
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {interview.application.job.title}
          </p>

          <div className="mt-4 space-y-2 border-t pt-3.5 text-xs text-muted-foreground">
            <p className="text-foreground/90">
              <span className="font-medium">{interview.title}</span> · With{" "}
              {interview.interviewer.name}
            </p>
            <p className="flex items-center gap-1.5">
              {interview.mode === "ONLINE" ? (
                <>
                  <Video className="size-3.5 shrink-0" aria-hidden="true" />
                  {isSafeHttpUrl(interview.meetingUrl) ? (
                    <a
                      href={interview.meetingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-w-0 items-center gap-1 truncate text-primary hover:underline"
                    >
                      <span className="truncate">Join online meeting</span>
                      <ExternalLink
                        className="size-3 shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                  ) : (
                    <span>Online interview</span>
                  )}
                </>
              ) : (
                <>
                  <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {interview.location || "Onsite interview"}
                  </span>
                </>
              )}
            </p>
          </div>

          {primaryScorecard && (
            <div className="mt-3.5 rounded-lg border bg-muted/40 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <Star
                    className="size-3.5 fill-amber-500 text-amber-500"
                    aria-hidden="true"
                  />
                  Scorecard ·{" "}
                  {(
                    (primaryScorecard.technicalRating +
                      primaryScorecard.communicationRating +
                      primaryScorecard.cultureFitRating) /
                    3
                  ).toFixed(1)}
                  /5
                </span>
                <span className="text-muted-foreground tabular-nums">
                  Tech {primaryScorecard.technicalRating} · Comm{" "}
                  {primaryScorecard.communicationRating} · Fit{" "}
                  {primaryScorecard.cultureFitRating}
                </span>
              </div>
              {primaryScorecard.comments && (
                <p className="mt-1.5 line-clamp-2 leading-relaxed text-muted-foreground">
                  {primaryScorecard.comments}
                </p>
              )}
            </div>
          )}
        </div>

        {(canReschedule || canComplete || canCancel || canScorecard) && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3.5">
            {canScorecard && (
              <ScorecardDialog
                interview={{
                  id: interview.id,
                  title: interview.title,
                  candidateName: interview.application.candidate.name,
                  jobTitle: interview.application.job.title,
                  interviewerId: interview.interviewerId,
                  status: interview.status,
                }}
                existingScorecard={
                  ownScorecard
                    ? {
                        technicalRating: ownScorecard.technicalRating,
                        communicationRating: ownScorecard.communicationRating,
                        cultureFitRating: ownScorecard.cultureFitRating,
                        comments: ownScorecard.comments,
                      }
                    : null
                }
                triggerLabel={
                  ownScorecard ? "Edit scorecard" : "Submit scorecard"
                }
                triggerSize="sm"
              />
            )}

            {canReschedule && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={() => setEditingInterview(interview)}
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                Reschedule
              </Button>
            )}

            {canComplete && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={() => void mutateStatus(interview, "complete")}
              >
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Mark completed
              </Button>
            )}

            {canCancel && (
              <ConfirmDialog
                title={`Cancel ${interview.title}?`}
                description={`Cancel the ${interview.title} interview with ${interview.application.candidate.name} for ${interview.application.job.title}. Pending reminders for this interview will be removed.`}
                pending={isPending}
                onConfirm={() => void mutateStatus(interview, "cancel")}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isPending}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <XCircle className="size-3.5" aria-hidden="true" />
                  Cancel
                </Button>
              </ConfirmDialog>
            )}
          </div>
        )}
      </Card>
    );
  }

  return (
    <>
      <PageHeader
        title="Interviews"
        description="A little preparation. A better conversation."
      >
        <Button
          type="button"
          disabled={schedulableApplications.length === 0}
          onClick={() => setCreateOpen(true)}
        >
          <CalendarPlus className="size-4" aria-hidden="true" />
          Schedule interview
        </Button>
      </PageHeader>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Interview view"
            className="inline-flex rounded-lg border bg-card p-1 shadow-sm"
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === "list"}
              onClick={() => setView("list")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                view === "list"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <List className="size-4" aria-hidden="true" />
              List
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === "calendar"}
              onClick={() => setView("calendar")}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                view === "calendar"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <CalendarDays className="size-4" aria-hidden="true" />
              Calendar
            </button>
          </div>

          <div
            role="group"
            aria-label="Filter interviews by status"
            className="flex flex-wrap items-center gap-1.5"
          >
            {STATUS_FILTERS.map((filter) => {
              const active = statusFilter === filter.value;
              return (
                <button
                  key={filter.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(filter.value)}
                  className={cn(
                    "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                >
                  <span>{filter.label}</span>
                  <span className="tabular-nums opacity-75">
                    {counts[filter.value]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground sm:text-sm">
          <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
          <span>
            {counts.SCHEDULED} scheduled · Times shown in {timezone}
          </span>
        </div>
      </div>

      {view === "list" ? (
        orderedInterviews.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {orderedInterviews.map((interview) =>
              renderInterviewCard(interview, false),
            )}
          </div>
        ) : (
          <Card>
            <EmptyState
              title={
                statusFilter === "ALL"
                  ? "No interviews scheduled"
                  : `No ${statusFilter.toLowerCase()} interviews`
              }
              description={
                statusFilter === "ALL"
                  ? "Schedule your first interview to coordinate interviewers and collect structured scorecards."
                  : "Try switching the status filter to view other interviews."
              }
              icon={CalendarDays}
            >
              {statusFilter === "ALL" && schedulableApplications.length > 0 && (
                <Button type="button" onClick={() => setCreateOpen(true)}>
                  <CalendarPlus className="size-4" aria-hidden="true" />
                  Schedule interview
                </Button>
              )}
            </EmptyState>
          </Card>
        )
      ) : (
        <InterviewCalendar
          interviews={orderedInterviews}
          timezone={timezone}
          initialMonth={initialMonth}
          initialToday={initialToday}
          renderInterviewCard={renderInterviewCard}
        />
      )}

      <InterviewDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        mode="create"
        applications={schedulableApplications}
        interviewers={interviewers}
        defaultTimezone={timezone}
      />

      <InterviewDialog
        open={Boolean(editingInterview)}
        onOpenChange={(next) => {
          if (!next) setEditingInterview(null);
        }}
        mode="edit"
        interview={editingInterview ?? undefined}
        applications={schedulableApplications}
        interviewers={interviewers}
        defaultTimezone={timezone}
      />
    </>
  );
}
