"use client";

import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, CalendarClock, MapPin, Video } from "lucide-react";
import { utcToZonedLocalInput } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type {
  InterviewItem,
  InterviewerOption,
  SchedulableApplication,
} from "../queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/shared/form-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const COMMON_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
] as const;

type InterviewModeValue = "ONLINE" | "ONSITE";

export type InterviewDialogProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  mode?: "create" | "edit";
  interview?: InterviewItem;
  applications: SchedulableApplication[];
  interviewers: InterviewerOption[];
  defaultApplicationId?: string;
  defaultTimezone: string;
  onSuccess?: () => void;
};

type FieldErrors = Record<string, string | undefined>;

function buildDefaultWindow(timezone: string): {
  startsAtLocal: string;
  endsAtLocal: string;
} {
  const base = new Date();
  base.setUTCMinutes(0, 0, 0);
  base.setUTCHours(base.getUTCHours() + 24);
  const end = new Date(base.getTime() + 60 * 60 * 1000);
  try {
    return {
      startsAtLocal: utcToZonedLocalInput(base, timezone),
      endsAtLocal: utcToZonedLocalInput(end, timezone),
    };
  } catch {
    return {
      startsAtLocal: utcToZonedLocalInput(base, "UTC"),
      endsAtLocal: utcToZonedLocalInput(end, "UTC"),
    };
  }
}

export function InterviewDialog({
  open: controlledOpen,
  onOpenChange,
  trigger,
  mode = "create",
  interview,
  applications,
  interviewers,
  defaultApplicationId,
  defaultTimezone,
  onSuccess,
}: InterviewDialogProps) {
  const router = useRouter();
  const isControlled = controlledOpen !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = (next: boolean) => {
    if (!isControlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  const isEdit = mode === "edit" && Boolean(interview);

  const timezoneOptions = useMemo(() => {
    const set = new Set<string>(COMMON_TIMEZONES);
    if (defaultTimezone) set.add(defaultTimezone);
    if (interview?.timezone) set.add(interview.timezone);
    return Array.from(set);
  }, [defaultTimezone, interview?.timezone]);

  const [applicationId, setApplicationId] = useState("");
  const [title, setTitle] = useState("Interview");
  const [interviewerId, setInterviewerId] = useState("");
  const [timezone, setTimezone] = useState(defaultTimezone || "UTC");
  const [startsAtLocal, setStartsAtLocal] = useState("");
  const [endsAtLocal, setEndsAtLocal] = useState("");
  const [interviewMode, setInterviewMode] =
    useState<InterviewModeValue>("ONLINE");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [location, setLocation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  useEffect(() => {
    if (!open) return;

    setError("");
    setFieldErrors({});

    if (isEdit && interview) {
      const tz = interview.timezone || defaultTimezone || "UTC";
      setApplicationId(interview.applicationId);
      setTitle(interview.title);
      setInterviewerId(interview.interviewerId);
      setTimezone(tz);
      setStartsAtLocal(utcToZonedLocalInput(interview.startsAt, tz));
      setEndsAtLocal(utcToZonedLocalInput(interview.endsAt, tz));
      setInterviewMode(interview.mode);
      setMeetingUrl(interview.meetingUrl ?? "");
      setLocation(interview.location ?? "");
      return;
    }

    const tz = defaultTimezone || "UTC";
    const initialAppId =
      (defaultApplicationId &&
      applications.some((app) => app.id === defaultApplicationId)
        ? defaultApplicationId
        : "") || (applications.length === 1 ? applications[0].id : "");
    const defaults = buildDefaultWindow(tz);

    setApplicationId(initialAppId);
    setTitle("Technical interview");
    setTimezone(tz);
    setStartsAtLocal(defaults.startsAtLocal);
    setEndsAtLocal(defaults.endsAtLocal);
    setInterviewMode("ONLINE");
    setMeetingUrl("");
    setLocation("");

    if (initialAppId) {
      const app = applications.find((item) => item.id === initialAppId);
      const firstEligible = interviewers.find(
        (person) =>
          person.role === "ADMIN" ||
          person.role === "RECRUITER" ||
          (app ? person.assignedJobIds.includes(app.jobId) : false),
      );
      setInterviewerId(firstEligible?.id ?? "");
    } else {
      setInterviewerId("");
    }
  }, [
    open,
    isEdit,
    interview,
    defaultTimezone,
    defaultApplicationId,
    applications,
    interviewers,
  ]);

  const selectedJobId = useMemo(() => {
    if (isEdit && interview) return interview.application.jobId;
    return (
      applications.find((app) => app.id === applicationId)?.jobId ?? undefined
    );
  }, [isEdit, interview, applications, applicationId]);

  const eligibleInterviewers = useMemo(() => {
    if (!selectedJobId) return [];
    return interviewers.filter(
      (person) =>
        person.role === "ADMIN" ||
        person.role === "RECRUITER" ||
        person.assignedJobIds.includes(selectedJobId),
    );
  }, [interviewers, selectedJobId]);

  useEffect(() => {
    if (!open || !selectedJobId || !interviewerId) return;
    if (!eligibleInterviewers.some((person) => person.id === interviewerId)) {
      setInterviewerId(eligibleInterviewers[0]?.id ?? "");
    }
  }, [open, selectedJobId, interviewerId, eligibleInterviewers]);

  function handleApplicationChange(nextAppId: string) {
    setApplicationId(nextAppId);
    setFieldErrors((prev) => ({ ...prev, applicationId: undefined }));
    const app = applications.find((item) => item.id === nextAppId);
    if (!app) {
      setInterviewerId("");
      return;
    }
    const eligible = interviewers.filter(
      (person) =>
        person.role === "ADMIN" ||
        person.role === "RECRUITER" ||
        person.assignedJobIds.includes(app.jobId),
    );
    if (!eligible.some((person) => person.id === interviewerId)) {
      setInterviewerId(eligible[0]?.id ?? "");
    }
  }

  function validateClient(): FieldErrors {
    const nextErrors: FieldErrors = {};
    if (!isEdit && !applicationId) {
      nextErrors.applicationId = "Choose a candidate application.";
    }
    if (!title.trim()) {
      nextErrors.title = "Enter an interview title.";
    }
    if (!interviewerId) {
      nextErrors.interviewerId = "Select an interviewer.";
    }
    if (!timezone) {
      nextErrors.timezone = "Select a timezone.";
    }
    if (!startsAtLocal) {
      nextErrors.startsAtLocal = "Select a start date and time.";
    }
    if (!endsAtLocal) {
      nextErrors.endsAtLocal = "Select an end date and time.";
    }
    if (startsAtLocal && endsAtLocal && endsAtLocal <= startsAtLocal) {
      nextErrors.endsAtLocal = "End time must be after the start time.";
    }
    if (interviewMode === "ONLINE") {
      const trimmedUrl = meetingUrl.trim();
      if (!trimmedUrl) {
        nextErrors.meetingUrl = "Provide an online meeting URL.";
      } else {
        try {
          const parsed = new URL(trimmedUrl);
          if (
            (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
            parsed.username ||
            parsed.password
          ) {
            nextErrors.meetingUrl =
              "Meeting URL must start with http:// or https:// without credentials.";
          }
        } catch {
          nextErrors.meetingUrl = "Enter a valid meeting URL.";
        }
      }
    } else if (!location.trim()) {
      nextErrors.location = "Enter the onsite interview location.";
    }
    return nextErrors;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const clientErrors = validateClient();
    setFieldErrors(clientErrors);
    if (Object.values(clientErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const payload = isEdit
        ? {
            action: "reschedule" as const,
            expectedUpdatedAt: new Date(interview!.updatedAt).toISOString(),
            title: title.trim(),
            interviewerId,
            startsAtLocal,
            endsAtLocal,
            timezone,
            mode: interviewMode,
            meetingUrl:
              interviewMode === "ONLINE" ? meetingUrl.trim() : undefined,
            location: interviewMode === "ONSITE" ? location.trim() : undefined,
          }
        : {
            applicationId,
            title: title.trim(),
            interviewerId,
            startsAtLocal,
            endsAtLocal,
            timezone,
            mode: interviewMode,
            meetingUrl:
              interviewMode === "ONLINE" ? meetingUrl.trim() : undefined,
            location: interviewMode === "ONSITE" ? location.trim() : undefined,
          };

      const url = isEdit
        ? `/api/interviews/${interview!.id}`
        : "/api/interviews";
      const response = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (result.fieldErrors && typeof result.fieldErrors === "object") {
          const mapped: FieldErrors = {};
          for (const [key, val] of Object.entries(result.fieldErrors)) {
            if (Array.isArray(val) && typeof val[0] === "string") {
              mapped[key] = val[0];
            } else if (typeof val === "string") {
              mapped[key] = val;
            }
          }
          setFieldErrors(mapped);
        }
        setError(
          result.error ||
            (response.status === 409
              ? "This interviewer already has a scheduled interview during that time."
              : "Couldn’t save this interview. Please check the details and try again."),
        );
        return;
      }

      toast.success(isEdit ? "Interview rescheduled" : "Interview scheduled");
      setOpen(false);
      if (onSuccess) {
        onSuccess();
      } else {
        router.refresh();
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="size-5 text-primary" aria-hidden="true" />
            {isEdit ? "Reschedule interview" : "Schedule interview"}
          </DialogTitle>
          <DialogDescription>
            {isEdit && interview
              ? `Update timing, interviewer, or format for ${interview.application.candidate.name} (${interview.application.job.title}).`
              : "Pick an application, interviewer, and time window. We’ll automatically block overlapping interviews."}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-sm text-destructive"
            >
              <AlertCircle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {isEdit && interview ? (
            <div className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm">
              <p className="font-medium text-foreground">
                {interview.application.candidate.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {interview.application.job.title} ·{" "}
                {interview.application.job.department}
              </p>
            </div>
          ) : (
            <FormField
              id="interview-application"
              label="Application"
              error={fieldErrors.applicationId}
            >
              <Select
                id="interview-application"
                value={applicationId}
                onChange={(e) => handleApplicationChange(e.target.value)}
                aria-invalid={!!fieldErrors.applicationId}
                aria-describedby={
                  fieldErrors.applicationId
                    ? "interview-application-error"
                    : undefined
                }
              >
                <option value="">Choose a candidate &amp; job</option>
                {applications.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.candidateName} — {app.jobTitle}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="interview-title"
              label="Interview title"
              error={fieldErrors.title}
            >
              <Input
                id="interview-title"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, title: undefined }));
                }}
                placeholder="e.g. System design round"
                maxLength={150}
                aria-invalid={!!fieldErrors.title}
                aria-describedby={
                  fieldErrors.title ? "interview-title-error" : undefined
                }
              />
            </FormField>

            <FormField
              id="interview-interviewer"
              label="Interviewer"
              error={fieldErrors.interviewerId}
              hint={
                !selectedJobId
                  ? "Select an application first to see eligible interviewers."
                  : undefined
              }
            >
              <Select
                id="interview-interviewer"
                value={interviewerId}
                disabled={!selectedJobId}
                onChange={(e) => {
                  setInterviewerId(e.target.value);
                  setFieldErrors((prev) => ({
                    ...prev,
                    interviewerId: undefined,
                  }));
                }}
                aria-invalid={!!fieldErrors.interviewerId}
                aria-describedby={
                  fieldErrors.interviewerId
                    ? "interview-interviewer-error"
                    : undefined
                }
              >
                <option value="">
                  {selectedJobId
                    ? "Choose an interviewer"
                    : "Choose an application first"}
                </option>
                {eligibleInterviewers.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name} (
                    {person.role
                      .toLowerCase()
                      .replace(/_/g, " ")
                      .replace(/\b\w/g, (l) => l.toUpperCase())}
                    )
                  </option>
                ))}
              </Select>
            </FormField>
          </div>

          <FormField
            id="interview-timezone"
            label="Timezone"
            error={fieldErrors.timezone}
          >
            <Select
              id="interview-timezone"
              value={timezone}
              onChange={(e) => {
                setTimezone(e.target.value);
                setFieldErrors((prev) => ({ ...prev, timezone: undefined }));
              }}
              aria-invalid={!!fieldErrors.timezone}
              aria-describedby={
                fieldErrors.timezone ? "interview-timezone-error" : undefined
              }
            >
              {timezoneOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </Select>
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="interview-starts-at"
              label="Start time"
              error={fieldErrors.startsAtLocal}
            >
              <Input
                id="interview-starts-at"
                type="datetime-local"
                value={startsAtLocal}
                onChange={(e) => {
                  setStartsAtLocal(e.target.value);
                  setFieldErrors((prev) => ({
                    ...prev,
                    startsAtLocal: undefined,
                    endsAtLocal: undefined,
                  }));
                }}
                aria-invalid={!!fieldErrors.startsAtLocal}
                aria-describedby={
                  fieldErrors.startsAtLocal
                    ? "interview-starts-at-error"
                    : undefined
                }
              />
            </FormField>

            <FormField
              id="interview-ends-at"
              label="End time"
              error={fieldErrors.endsAtLocal}
            >
              <Input
                id="interview-ends-at"
                type="datetime-local"
                value={endsAtLocal}
                onChange={(e) => {
                  setEndsAtLocal(e.target.value);
                  setFieldErrors((prev) => ({
                    ...prev,
                    endsAtLocal: undefined,
                  }));
                }}
                aria-invalid={!!fieldErrors.endsAtLocal}
                aria-describedby={
                  fieldErrors.endsAtLocal
                    ? "interview-ends-at-error"
                    : undefined
                }
              />
            </FormField>
          </div>

          <div className="space-y-2">
            <span
              id="interview-mode-label"
              className="text-sm font-medium leading-none"
            >
              Interview mode
            </span>
            <div
              role="radiogroup"
              aria-labelledby="interview-mode-label"
              className="grid grid-cols-2 gap-2"
            >
              <button
                type="button"
                role="radio"
                aria-checked={interviewMode === "ONLINE"}
                onClick={() => {
                  setInterviewMode("ONLINE");
                  setFieldErrors((prev) => ({ ...prev, location: undefined }));
                }}
                className={cn(
                  "flex h-11 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  interviewMode === "ONLINE"
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-input bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <Video className="size-4" aria-hidden="true" />
                Online
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={interviewMode === "ONSITE"}
                onClick={() => {
                  setInterviewMode("ONSITE");
                  setFieldErrors((prev) => ({
                    ...prev,
                    meetingUrl: undefined,
                  }));
                }}
                className={cn(
                  "flex h-11 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  interviewMode === "ONSITE"
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-input bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <MapPin className="size-4" aria-hidden="true" />
                Onsite
              </button>
            </div>
          </div>

          {interviewMode === "ONLINE" ? (
            <FormField
              id="interview-meeting-url"
              label="Meeting URL"
              error={fieldErrors.meetingUrl}
              hint="Include https:// (Google Meet, Zoom, Teams, etc.)."
            >
              <Input
                id="interview-meeting-url"
                type="url"
                value={meetingUrl}
                onChange={(e) => {
                  setMeetingUrl(e.target.value);
                  setFieldErrors((prev) => ({
                    ...prev,
                    meetingUrl: undefined,
                  }));
                }}
                placeholder="https://meet.google.com/abc-defg-hij"
                maxLength={500}
                aria-invalid={!!fieldErrors.meetingUrl}
                aria-describedby={
                  fieldErrors.meetingUrl
                    ? "interview-meeting-url-error"
                    : undefined
                }
              />
            </FormField>
          ) : (
            <FormField
              id="interview-location"
              label="Location"
              error={fieldErrors.location}
              hint="Building, floor, or conference room details."
            >
              <Input
                id="interview-location"
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, location: undefined }));
                }}
                placeholder="HQ · Conference room B, 3rd floor"
                maxLength={300}
                aria-invalid={!!fieldErrors.location}
                aria-describedby={
                  fieldErrors.location ? "interview-location-error" : undefined
                }
              />
            </FormField>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? isEdit
                  ? "Saving…"
                  : "Scheduling…"
                : isEdit
                  ? "Save changes"
                  : "Schedule interview"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
