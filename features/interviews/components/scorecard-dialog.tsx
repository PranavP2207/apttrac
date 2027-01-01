"use client";

import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, ClipboardCheck, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/form-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const RATING_LABELS: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Strong",
  5: "Exceptional",
};

const SCORES = [1, 2, 3, 4, 5] as const;

export type ScorecardDialogProps = {
  interview: {
    id: string;
    title: string;
    candidateName: string;
    jobTitle: string;
    interviewerId: string;
    status: string;
  };
  existingScorecard?: {
    technicalRating: number;
    communicationRating: number;
    cultureFitRating: number;
    comments: string | null;
  } | null;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline" | "secondary" | "ghost";
  triggerSize?: "default" | "sm" | "lg" | "icon";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSuccess?: () => void;
};

function RatingGroup({
  id,
  label,
  value,
  onChange,
  error,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (score: number) => void;
  error?: string;
}) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentScore: number,
  ) {
    let nextScore: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      nextScore = Math.min(5, currentScore + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      nextScore = Math.max(1, currentScore - 1);
    } else if (event.key === "Home") {
      nextScore = 1;
    } else if (event.key === "End") {
      nextScore = 5;
    }

    if (nextScore !== null) {
      event.preventDefault();
      onChange(nextScore);
      buttonRefs.current[nextScore - 1]?.focus();
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span id={`${id}-label`} className="text-sm font-medium leading-none">
          {label}
        </span>
        <span className="text-xs font-medium text-muted-foreground">
          {value >= 1 && value <= 5
            ? `${value}/5 · ${RATING_LABELS[value]}`
            : "Select 1–5"}
        </span>
      </div>
      <div
        role="radiogroup"
        aria-label={`${label} rating`}
        aria-describedby={error ? `${id}-error` : undefined}
        className="grid grid-cols-5 gap-2"
      >
        {SCORES.map((score, index) => {
          const isSelected = value === score;
          const isFilled = value >= score;
          const isTabbable = value > 0 ? isSelected : score === 1;
          return (
            <button
              key={score}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`${label} ${score} out of 5, ${RATING_LABELS[score]}`}
              tabIndex={isTabbable ? 0 : -1}
              onClick={() => onChange(score)}
              onKeyDown={(event) => handleKeyDown(event, score)}
              className={cn(
                "flex h-11 flex-col items-center justify-center rounded-md border text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                isSelected
                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                  : isFilled
                    ? "border-primary/40 bg-accent text-accent-foreground"
                    : "border-input bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
            >
              <span className="flex items-center gap-1">
                <Star
                  className={cn(
                    "size-3.5",
                    isFilled ? "fill-current" : "opacity-50",
                  )}
                  aria-hidden="true"
                />
                {score}
              </span>
            </button>
          );
        })}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function ScorecardDialog({
  interview,
  existingScorecard,
  triggerLabel,
  triggerVariant,
  triggerSize = "sm",
  open: controlledOpen,
  onOpenChange,
  onSuccess,
}: ScorecardDialogProps) {
  const router = useRouter();
  const isControlled = controlledOpen !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = (next: boolean) => {
    if (!isControlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  const isEdit = Boolean(existingScorecard);
  const [technicalRating, setTechnicalRating] = useState(0);
  const [communicationRating, setCommunicationRating] = useState(0);
  const [cultureFitRating, setCultureFitRating] = useState(0);
  const [comments, setComments] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    technicalRating?: string;
    communicationRating?: string;
    cultureFitRating?: string;
  }>({});

  useEffect(() => {
    if (!open) return;
    setError("");
    setFieldErrors({});
    setTechnicalRating(existingScorecard?.technicalRating ?? 0);
    setCommunicationRating(existingScorecard?.communicationRating ?? 0);
    setCultureFitRating(existingScorecard?.cultureFitRating ?? 0);
    setComments(existingScorecard?.comments ?? "");
  }, [open, existingScorecard]);

  const allRated =
    technicalRating >= 1 && communicationRating >= 1 && cultureFitRating >= 1;
  const average = allRated
    ? ((technicalRating + communicationRating + cultureFitRating) / 3).toFixed(
        1,
      )
    : null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const nextFieldErrors: typeof fieldErrors = {};
    if (technicalRating < 1 || technicalRating > 5) {
      nextFieldErrors.technicalRating = "Choose a Technical rating (1–5).";
    }
    if (communicationRating < 1 || communicationRating > 5) {
      nextFieldErrors.communicationRating =
        "Choose a Communication rating (1–5).";
    }
    if (cultureFitRating < 1 || cultureFitRating > 5) {
      nextFieldErrors.cultureFitRating = "Choose a Culture fit rating (1–5).";
    }
    setFieldErrors(nextFieldErrors);
    if (Object.values(nextFieldErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/interviews/${interview.id}/scorecard`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            technicalRating,
            communicationRating,
            cultureFitRating,
            comments: comments.trim() || null,
          }),
        },
      );
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(
          result.error || "Couldn’t save your scorecard. Please try again.",
        );
        return;
      }

      toast.success(isEdit ? "Scorecard updated" : "Scorecard submitted");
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

  const label =
    triggerLabel ?? (isEdit ? "Edit scorecard" : "Submit scorecard");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!isControlled && (
        <DialogTrigger asChild>
          <Button
            type="button"
            variant={triggerVariant ?? (isEdit ? "outline" : "default")}
            size={triggerSize}
          >
            <ClipboardCheck className="size-4" aria-hidden="true" />
            {label}
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardCheck
              className="size-5 text-primary"
              aria-hidden="true"
            />
            {isEdit ? "Edit scorecard" : "Submit scorecard"}
          </DialogTitle>
          <DialogDescription>
            {interview.title} · {interview.candidateName} ({interview.jobTitle})
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={handleSubmit} className="space-y-5">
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

          <RatingGroup
            id="scorecard-technical"
            label="Technical"
            value={technicalRating}
            onChange={(score) => {
              setTechnicalRating(score);
              setFieldErrors((prev) => ({
                ...prev,
                technicalRating: undefined,
              }));
            }}
            error={fieldErrors.technicalRating}
          />

          <RatingGroup
            id="scorecard-communication"
            label="Communication"
            value={communicationRating}
            onChange={(score) => {
              setCommunicationRating(score);
              setFieldErrors((prev) => ({
                ...prev,
                communicationRating: undefined,
              }));
            }}
            error={fieldErrors.communicationRating}
          />

          <RatingGroup
            id="scorecard-culture-fit"
            label="Culture fit"
            value={cultureFitRating}
            onChange={(score) => {
              setCultureFitRating(score);
              setFieldErrors((prev) => ({
                ...prev,
                cultureFitRating: undefined,
              }));
            }}
            error={fieldErrors.cultureFitRating}
          />

          {average && (
            <div className="flex items-center justify-between rounded-lg border bg-accent/50 px-3.5 py-2.5 text-sm">
              <span className="text-muted-foreground">Overall average</span>
              <span className="font-semibold tabular-nums text-primary">
                {average} / 5.0
              </span>
            </div>
          )}

          <FormField
            id="scorecard-comments"
            label="Comments"
            hint="Optional structured notes, strengths, or follow-up questions."
          >
            <Textarea
              id="scorecard-comments"
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Summarize key observations from the conversation…"
              maxLength={4000}
              rows={4}
            />
          </FormField>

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
                ? "Saving…"
                : isEdit
                  ? "Update scorecard"
                  : "Submit scorecard"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
