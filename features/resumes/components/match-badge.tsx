"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  Info,
  Minus,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { isMatchStale, type MatchDetails } from "@/features/resumes/matcher";
import { postJson } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type MatchResultPayload = {
  id: string;
  matchScore: number | null;
  matchDetails: MatchDetails;
  matchCalculatedAt: string | null;
  matchJobVersion: number | null;
  matchResumeId: string | null;
};

export function parseMatchDetails(value: unknown): MatchDetails | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  const requiredKeywords = Array.isArray(obj.requiredKeywords)
    ? obj.requiredKeywords.filter((k): k is string => typeof k === "string")
    : [];
  const matchedKeywords = Array.isArray(obj.matchedKeywords)
    ? obj.matchedKeywords.filter((k): k is string => typeof k === "string")
    : [];
  const missingKeywords = Array.isArray(obj.missingKeywords)
    ? obj.missingKeywords.filter((k): k is string => typeof k === "string")
    : [];
  const reason =
    obj.reason === "NO_KEYWORDS" || obj.reason === "NO_RESUME_TEXT"
      ? obj.reason
      : undefined;
  return {
    algorithmVersion:
      typeof obj.algorithmVersion === "string" ? obj.algorithmVersion : "1.0",
    requiredKeywords,
    matchedKeywords,
    missingKeywords,
    ...(reason ? { reason } : {}),
  };
}

export function MatchBadge({
  applicationId,
  matchScore,
  matchDetails,
  matchCalculatedAt,
  matchJobVersion,
  matchResumeId,
  jobRequirementsVersion,
  effectiveResumeId,
  resumeParseStatus,
  hasKeywords,
  editable = false,
  compact = false,
  showRecalculateInline = false,
  onRecalculated,
  className,
}: {
  applicationId: string;
  matchScore: number | null;
  matchDetails: unknown;
  matchCalculatedAt: Date | string | null;
  matchJobVersion: number | null;
  matchResumeId: string | null;
  jobRequirementsVersion: number;
  effectiveResumeId: string | null;
  resumeParseStatus?: string | null;
  hasKeywords?: boolean;
  editable?: boolean;
  compact?: boolean;
  showRecalculateInline?: boolean;
  onRecalculated?: (result: MatchResultPayload) => void;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [override, setOverride] = useState<MatchResultPayload | null>(null);

  const effectiveScore = override ? override.matchScore : matchScore;
  const effectiveDetails = parseMatchDetails(
    override ? override.matchDetails : matchDetails,
  );
  const effectiveCalcAt = override
    ? override.matchCalculatedAt
    : matchCalculatedAt;
  const effectiveJobVer = override ? override.matchJobVersion : matchJobVersion;
  const effectiveMatchResumeId = override
    ? override.matchResumeId
    : matchResumeId;

  const isStale = isMatchStale(
    {
      matchCalculatedAt: effectiveCalcAt,
      matchJobVersion: effectiveJobVer,
      matchResumeId: effectiveMatchResumeId,
    },
    jobRequirementsVersion,
    effectiveResumeId,
  );

  // Only show the warning "Stale" chip when there was a previous calculation
  // that no longer matches the current job keywords or effective resume.
  const showStale = effectiveCalcAt !== null && isStale;

  const matchedCount = effectiveDetails?.matchedKeywords.length ?? 0;
  const requiredCount = effectiveDetails?.requiredKeywords.length ?? 0;

  let toneClasses =
    "border-border bg-muted/60 text-muted-foreground hover:bg-muted";
  let label = "Not scored";

  if (effectiveScore !== null) {
    if (effectiveScore >= 75) {
      toneClasses =
        "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300";
    } else if (effectiveScore >= 40) {
      toneClasses =
        "border-amber-500/25 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300";
    } else {
      toneClasses =
        "border-rose-500/25 bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300";
    }
    label =
      requiredCount > 0
        ? `${effectiveScore}% · ${matchedCount}/${requiredCount}`
        : `${effectiveScore}%`;
  } else if (
    effectiveDetails?.reason === "NO_RESUME_TEXT" ||
    resumeParseStatus === "FAILED"
  ) {
    label = "Parse failed";
    toneClasses =
      "border-amber-500/25 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300";
  } else if (
    effectiveDetails?.reason === "NO_KEYWORDS" ||
    hasKeywords === false
  ) {
    label = "No keywords";
  }

  async function recalculate() {
    setRecalculating(true);
    try {
      const result = await postJson<MatchResultPayload>(
        `/api/applications/${applicationId}/match`,
        {},
      );
      setOverride(result);
      onRecalculated?.(result);
      if (result.matchScore !== null) {
        toast.success(`Match updated to ${result.matchScore}%`);
      } else if (result.matchDetails?.reason === "NO_RESUME_TEXT") {
        toast.warning(
          "No extractable resume text is available for this application.",
        );
      } else if (result.matchDetails?.reason === "NO_KEYWORDS") {
        toast.info("Add matching keywords to this job to calculate a score.");
      } else {
        toast.success("Match score refreshed");
      }
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Couldn’t recalculate the match score.",
      );
    } finally {
      setRecalculating(false);
    }
  }

  function stopEvent(e: React.SyntheticEvent) {
    e.stopPropagation();
  }

  return (
    <div
      className={cn("inline-flex flex-wrap items-center gap-1.5", className)}
      onClick={stopEvent}
      onPointerDown={stopEvent}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.stopPropagation();
          }
        }}
        aria-label={`Keyword match: ${label}${showStale ? ", stale" : ""}. View details`}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
          compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs",
          toneClasses,
        )}
      >
        <Sparkles className="size-3 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </button>

      {showStale && (
        <Badge
          variant="warning"
          className={cn(
            "border border-amber-500/25",
            compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]",
          )}
        >
          <AlertTriangle className="size-3" aria-hidden="true" />
          Stale
        </Badge>
      )}

      {showRecalculateInline && editable && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={recalculating}
          onClick={(e) => {
            e.stopPropagation();
            void recalculate();
          }}
          className="h-7 gap-1 px-2.5 text-xs"
        >
          <RefreshCw
            className={cn("size-3", recalculating && "animate-spin")}
            aria-hidden="true"
          />
          {recalculating ? "Updating…" : "Recalculate"}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-w-md"
          onClick={stopEvent}
          onPointerDown={stopEvent}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              Keyword match breakdown
            </DialogTitle>
            <DialogDescription>
              {effectiveScore !== null && requiredCount > 0
                ? `${matchedCount} of ${requiredCount} keywords found (${effectiveScore}%)`
                : effectiveScore !== null
                  ? `${effectiveScore}% keyword match`
                  : label === "Parse failed"
                    ? "Resume text could not be extracted, so no match score was produced."
                    : label === "No keywords"
                      ? "This job has no matching keywords configured yet."
                      : "Match score has not been calculated yet."}
            </DialogDescription>
          </DialogHeader>

          {showStale && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200"
            >
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                This score is stale because the job’s matching keywords or the
                candidate’s resume changed since it was last calculated.
              </p>
            </div>
          )}

          {effectiveScore !== null && requiredCount > 0 && (
            <div className="space-y-4">
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <Check className="size-3.5" aria-hidden="true" />
                  Matched keywords (
                  {effectiveDetails?.matchedKeywords.length ?? 0})
                </p>
                {effectiveDetails?.matchedKeywords.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {effectiveDetails.matchedKeywords.map((kw) => (
                      <Badge
                        key={kw}
                        variant="success"
                        className="border border-emerald-500/20"
                      >
                        {kw}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    None of the required keywords appeared in the resume text.
                  </p>
                )}
              </div>

              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Minus className="size-3.5" aria-hidden="true" />
                  Missing keywords (
                  {effectiveDetails?.missingKeywords.length ?? 0})
                </p>
                {effectiveDetails?.missingKeywords.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {effectiveDetails.missingKeywords.map((kw) => (
                      <Badge key={kw} variant="outline">
                        {kw}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    All required keywords were found.
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <p className="leading-relaxed">
              Keyword overlap score — not an automated hiring decision.
            </p>
          </div>

          {editable && (
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
              >
                Close
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={recalculating}
                onClick={() => void recalculate()}
              >
                <RefreshCw
                  className={cn("size-3.5", recalculating && "animate-spin")}
                  aria-hidden="true"
                />
                {recalculating ? "Recalculating…" : "Recalculate"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
