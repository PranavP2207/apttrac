"use client";

import Link from "next/link";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowRightLeft, Check, GripVertical, Star } from "lucide-react";
import { MatchBadge } from "@/features/resumes/components/match-badge";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type PipelineStageOption = {
  id: string;
  name: string;
  kind: string;
  color: string;
  position: number;
};

export type PipelineApplicationItem = {
  id: string;
  jobId: string;
  stageId: string;
  position: number;
  version: number;
  appliedAt: string | Date;
  stageEnteredAt: string | Date;
  hiredAt: string | Date | null;
  rejectedAt: string | Date | null;
  matchScore: number | null;
  matchDetails: unknown;
  matchCalculatedAt: string | Date | null;
  matchJobVersion: number | null;
  matchResumeId: string | null;
  resumeId: string | null;
  resume: { id: string; originalName: string; parseStatus: string } | null;
  candidate: {
    id: string;
    name: string;
    email: string;
    rating: number | null;
    source: string;
    resumeId: string | null;
    resume: { id: string; originalName: string; parseStatus: string } | null;
    tags: { tag: { id: string; name: string; color: string } }[];
  };
};

export function PipelineCard({
  application,
  stages,
  jobRequirementsVersion,
  hasKeywords,
  timezone,
  editable,
  selected,
  moving,
  isOverlay = false,
  onToggleSelect,
  onMoveToStage,
}: {
  application: PipelineApplicationItem;
  stages: PipelineStageOption[];
  jobRequirementsVersion: number;
  hasKeywords: boolean;
  timezone: string;
  editable: boolean;
  selected: boolean;
  moving: boolean;
  isOverlay?: boolean;
  onToggleSelect: (id: string, checked: boolean) => void;
  onMoveToStage: (applicationId: string, targetStageId: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: application.id,
    disabled: !editable || isOverlay,
    data: {
      type: "application",
      stageId: application.stageId,
      application,
    },
  });

  const style = isOverlay
    ? undefined
    : {
        transform: CSS.Transform.toString(transform),
        transition,
      };

  const effectiveResumeId =
    application.resumeId ?? application.candidate.resumeId;
  const effectiveParseStatus =
    application.resume?.parseStatus ??
    application.candidate.resume?.parseStatus ??
    null;

  const visibleTags = application.candidate.tags.slice(0, 3);
  const extraTagCount = application.candidate.tags.length - visibleTags.length;

  return (
    <article
      ref={isOverlay ? undefined : setNodeRef}
      style={style}
      data-pipeline-card={application.id}
      className={cn(
        "group rounded-lg border bg-card p-3.5 shadow-sm transition-shadow",
        isDragging && "opacity-40 ring-2 ring-primary/30",
        isOverlay && "rotate-1 shadow-lg ring-2 ring-primary/40",
        selected && "border-primary/50 bg-accent/30",
        moving && "opacity-75",
      )}
    >
      <div className="flex items-start gap-2">
        {editable && (
          <input
            type="checkbox"
            aria-label={`Select ${application.candidate.name}`}
            checked={selected}
            onChange={(e) => onToggleSelect(application.id, e.target.checked)}
            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
          />
        )}
        <div className="min-w-0 flex-1">
          <Link
            href={`/candidates/${application.candidate.id}`}
            className="block truncate text-sm font-semibold text-foreground hover:text-primary hover:underline"
          >
            {application.candidate.name}
          </Link>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {application.candidate.email}
          </p>
        </div>
        {editable && !isOverlay && (
          <button
            type="button"
            aria-label={`Drag ${application.candidate.name}`}
            title="Drag to move or reorder"
            className="-mr-1 -mt-1 flex size-7 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {application.candidate.rating !== null && (
          <span
            className="inline-flex items-center gap-1 font-medium text-foreground"
            aria-label={`Rated ${application.candidate.rating} out of 5`}
          >
            <Star
              className="size-3.5 fill-amber-400 text-amber-400"
              aria-hidden="true"
            />
            {application.candidate.rating}
          </span>
        )}
        <span className="tabular-nums">
          In stage {formatDate(application.stageEnteredAt, timezone, "MMM d")}
        </span>
      </div>

      <div className="mt-2.5">
        <MatchBadge
          applicationId={application.id}
          matchScore={application.matchScore}
          matchDetails={application.matchDetails}
          matchCalculatedAt={application.matchCalculatedAt}
          matchJobVersion={application.matchJobVersion}
          matchResumeId={application.matchResumeId}
          jobRequirementsVersion={jobRequirementsVersion}
          effectiveResumeId={effectiveResumeId}
          resumeParseStatus={effectiveParseStatus}
          hasKeywords={hasKeywords}
          editable={editable}
          compact
        />
      </div>

      {visibleTags.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1">
          {visibleTags.map(({ tag }) => (
            <Badge
              key={tag.id}
              variant="secondary"
              className="px-2 py-0.5 text-[11px] font-normal"
            >
              {tag.name}
            </Badge>
          ))}
          {extraTagCount > 0 && (
            <Badge
              variant="outline"
              className="px-2 py-0.5 text-[11px] font-normal tabular-nums"
            >
              +{extraTagCount}
            </Badge>
          )}
        </div>
      )}

      {editable && !isOverlay && (
        <div className="mt-3 border-t pt-2.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={moving}
                aria-label={`Move ${application.candidate.name} to stage`}
                className="h-8 w-full justify-between px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ArrowRightLeft className="size-3.5" aria-hidden="true" />
                  {moving ? "Moving…" : "Move to stage"}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-52">
              {stages.map((stage) => {
                const isCurrent = stage.id === application.stageId;
                return (
                  <DropdownMenuItem
                    key={stage.id}
                    disabled={isCurrent}
                    onSelect={() => {
                      if (!isCurrent) {
                        onMoveToStage(application.id, stage.id);
                      }
                    }}
                    className="justify-between"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: stage.color || "#6366f1" }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{stage.name}</span>
                    </span>
                    {isCurrent && (
                      <Check
                        className="size-3.5 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </article>
  );
}
