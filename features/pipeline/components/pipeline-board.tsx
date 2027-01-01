"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { toast } from "sonner";
import { Settings2, UsersRound, X } from "lucide-react";
import { postJson } from "@/lib/client-api";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  PipelineCard,
  type PipelineApplicationItem,
  type PipelineStageOption,
} from "./pipeline-card";
import { StageManagerDialog } from "./stage-manager-dialog";

export type PipelineStageColumn = PipelineStageOption & {
  totalApplicationCount: number;
  applications: PipelineApplicationItem[];
};

export type PipelineBoardProps = {
  job: {
    id: string;
    title: string;
    department: string;
    status: string;
    archivedAt: string | Date | null;
    pipelineVersion: number;
    requirementsVersion: number;
    matchKeywords: string[];
  };
  stages: PipelineStageColumn[];
  editable: boolean;
  timezone: string;
};

type StageMoveResponse = {
  id: string;
  stageId: string;
  position: number;
  version: number;
  stageEnteredAt: string;
  hiredAt: string | null;
  rejectedAt: string | null;
};

function StageColumn({
  stage,
  allStages,
  jobRequirementsVersion,
  hasKeywords,
  timezone,
  editable,
  selectedIds,
  movingIds,
  onToggleSelect,
  onMoveToStage,
}: {
  stage: PipelineStageColumn;
  allStages: PipelineStageOption[];
  jobRequirementsVersion: number;
  hasKeywords: boolean;
  timezone: string;
  editable: boolean;
  selectedIds: Set<string>;
  movingIds: Set<string>;
  onToggleSelect: (id: string, checked: boolean) => void;
  onMoveToStage: (applicationId: string, targetStageId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `stage:${stage.id}`,
    data: { type: "stage", stageId: stage.id },
  });

  const itemIds = useMemo(
    () => stage.applications.map((a) => a.id),
    [stage.applications],
  );

  return (
    <section
      ref={setNodeRef}
      data-pipeline-stage={stage.id}
      aria-label={`${stage.name} stage, ${stage.applications.length} ${stage.applications.length === 1 ? "applicant" : "applicants"}`}
      className={cn(
        "flex w-[280px] shrink-0 flex-col rounded-xl border bg-muted/40 transition-colors sm:w-[300px]",
        isOver && "border-primary/60 bg-accent/40",
      )}
    >
      <header className="flex items-center justify-between gap-2 border-b px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="size-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: stage.color || "#6366f1" }}
            aria-hidden="true"
          />
          <h2 className="truncate text-sm font-semibold">{stage.name}</h2>
        </div>
        <Badge variant="secondary" className="shrink-0 tabular-nums">
          {stage.applications.length}
        </Badge>
      </header>

      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        <div className="flex min-h-[140px] flex-1 flex-col gap-2.5 p-2.5">
          {stage.applications.length ? (
            stage.applications.map((app) => (
              <PipelineCard
                key={app.id}
                application={app}
                stages={allStages}
                jobRequirementsVersion={jobRequirementsVersion}
                hasKeywords={hasKeywords}
                timezone={timezone}
                editable={editable}
                selected={selectedIds.has(app.id)}
                moving={movingIds.has(app.id)}
                onToggleSelect={onToggleSelect}
                onMoveToStage={onMoveToStage}
              />
            ))
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed px-3 py-8 text-center">
              <UsersRound
                className="mb-1.5 size-4 text-muted-foreground/70"
                aria-hidden="true"
              />
              <p className="text-xs text-muted-foreground">No applicants</p>
            </div>
          )}
        </div>
      </SortableContext>
    </section>
  );
}

function findStageIndexByItemOrDropId(
  columns: PipelineStageColumn[],
  id: string,
): { stageIndex: number; appIndex: number } | null {
  if (id.startsWith("stage:")) {
    const stageId = id.slice("stage:".length);
    const stageIndex = columns.findIndex((s) => s.id === stageId);
    return stageIndex >= 0 ? { stageIndex, appIndex: -1 } : null;
  }
  for (let i = 0; i < columns.length; i++) {
    const appIndex = columns[i].applications.findIndex((a) => a.id === id);
    if (appIndex >= 0) return { stageIndex: i, appIndex };
  }
  return null;
}

export function PipelineBoard({
  job,
  stages: initialStages,
  editable,
  timezone,
}: PipelineBoardProps) {
  const router = useRouter();
  const [columns, setColumns] = useState<PipelineStageColumn[]>(initialStages);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [movingIds, setMovingIds] = useState<Set<string>>(new Set());
  const [bulkTargetStageId, setBulkTargetStageId] = useState("");
  const [bulkPending, setBulkPending] = useState(false);
  const [stageManagerOpen, setStageManagerOpen] = useState(false);

  // Sync server refreshes into local board state
  useEffect(() => {
    setColumns(initialStages);
  }, [initialStages]);

  const canEdit = editable && !job.archivedAt;
  const hasKeywords = job.matchKeywords.length > 0;

  const stageOptions: PipelineStageOption[] = useMemo(
    () =>
      columns.map((c) => ({
        id: c.id,
        name: c.name,
        kind: c.kind,
        color: c.color,
        position: c.position,
      })),
    [columns],
  );

  const stageManagerSources = useMemo(
    () =>
      columns.map((c) => ({
        id: c.id,
        name: c.name,
        kind: c.kind,
        color: c.color,
        position: c.position,
        applicationCount: c.totalApplicationCount,
      })),
    [columns],
  );

  const activeApplication = useMemo(() => {
    if (!activeId) return null;
    for (const col of columns) {
      const found = col.applications.find((a) => a.id === activeId);
      if (found) return found;
    }
    return null;
  }, [activeId, columns]);

  const allAppIds = useMemo(
    () => new Set(columns.flatMap((c) => c.applications.map((a) => a.id))),
    [columns],
  );
  const activeSelection = useMemo(
    () => [...selectedIds].filter((id) => allAppIds.has(id)),
    [selectedIds, allAppIds],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const announcements = useMemo(() => {
    const findName = (id: string) => {
      for (const col of columns) {
        const app = col.applications.find((a) => a.id === id);
        if (app) return app.candidate.name;
      }
      return "applicant";
    };
    const findStageName = (id: string) => {
      if (id.startsWith("stage:")) {
        return (
          columns.find((c) => c.id === id.slice("stage:".length))?.name ??
          "stage"
        );
      }
      for (const col of columns) {
        if (col.applications.some((a) => a.id === id)) return col.name;
      }
      return "stage";
    };

    return {
      onDragStart({ active }: { active: { id: string | number } }) {
        return `Picked up ${findName(String(active.id))}. Use arrow keys to move across stages, Space to drop, or Escape to cancel.`;
      },
      onDragOver({
        active,
        over,
      }: {
        active: { id: string | number };
        over: { id: string | number } | null;
      }) {
        if (!over) return `${findName(String(active.id))} is not over a stage.`;
        return `${findName(String(active.id))} is over ${findStageName(String(over.id))}.`;
      },
      onDragEnd({
        active,
        over,
      }: {
        active: { id: string | number };
        over: { id: string | number } | null;
      }) {
        if (!over) return `Dropped ${findName(String(active.id))}. No change.`;
        return `Dropped ${findName(String(active.id))} in ${findStageName(String(over.id))}.`;
      },
      onDragCancel({ active }: { active: { id: string | number } }) {
        return `Cancelled moving ${findName(String(active.id))}.`;
      },
    };
  }, [columns]);

  function toggleSelect(id: string, checked: boolean) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function persistMove(
    applicationId: string,
    targetStageId: string,
    targetPosition: number | undefined,
    expectedVersion: number,
    previousColumns: PipelineStageColumn[],
    nextColumns: PipelineStageColumn[],
    movedToLabel: string,
  ) {
    setColumns(nextColumns);
    setMovingIds((prev) => new Set(prev).add(applicationId));
    try {
      const updated = await postJson<StageMoveResponse>(
        `/api/applications/${applicationId}/stage`,
        {
          targetStageId,
          ...(targetPosition !== undefined ? { targetPosition } : {}),
          expectedVersion,
        },
      );
      setColumns((current) =>
        current.map((col) => ({
          ...col,
          applications: col.applications.map((a) =>
            a.id === applicationId
              ? {
                  ...a,
                  stageId: updated.stageId,
                  position: updated.position,
                  version: updated.version,
                  stageEnteredAt: updated.stageEnteredAt,
                  hiredAt: updated.hiredAt,
                  rejectedAt: updated.rejectedAt,
                }
              : a,
          ),
        })),
      );
      toast.success(movedToLabel);
      router.refresh();
    } catch (err) {
      setColumns(previousColumns);
      toast.error(
        err instanceof Error
          ? err.message
          : "Couldn’t move this application. Please refresh and try again.",
      );
      router.refresh();
    } finally {
      setMovingIds((prev) => {
        const next = new Set(prev);
        next.delete(applicationId);
        return next;
      });
    }
  }

  function handleMoveToStage(applicationId: string, targetStageId: string) {
    const sourceInfo = findStageIndexByItemOrDropId(columns, applicationId);
    const targetStageIndex = columns.findIndex((s) => s.id === targetStageId);
    if (!sourceInfo || targetStageIndex < 0) return;
    if (sourceInfo.stageIndex === targetStageIndex) return;

    const previousColumns = columns;
    const app =
      columns[sourceInfo.stageIndex].applications[sourceInfo.appIndex];
    const targetStage = columns[targetStageIndex];
    const targetPosition = targetStage.applications.length;

    const nextColumns = columns.map((col, idx) => {
      if (idx === sourceInfo.stageIndex) {
        return {
          ...col,
          totalApplicationCount: Math.max(0, col.totalApplicationCount - 1),
          applications: col.applications.filter((a) => a.id !== applicationId),
        };
      }
      if (idx === targetStageIndex) {
        return {
          ...col,
          totalApplicationCount: col.totalApplicationCount + 1,
          applications: [
            ...col.applications,
            {
              ...app,
              stageId: targetStage.id,
              position: targetPosition,
              stageEnteredAt: new Date().toISOString(),
            },
          ],
        };
      }
      return col;
    });

    void persistMove(
      applicationId,
      targetStage.id,
      targetPosition,
      app.version,
      previousColumns,
      nextColumns,
      `Moved ${app.candidate.name} to ${targetStage.name}`,
    );
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveId(null);
    if (!canEdit || !over) return;

    const activeKey = String(active.id);
    const overKey = String(over.id);
    if (activeKey === overKey) return;

    const from = findStageIndexByItemOrDropId(columns, activeKey);
    const to = findStageIndexByItemOrDropId(columns, overKey);
    if (!from || !to || from.appIndex < 0) return;

    const previousColumns = columns;
    const app = columns[from.stageIndex].applications[from.appIndex];
    const targetStage = columns[to.stageIndex];

    if (from.stageIndex === to.stageIndex) {
      const targetIndex =
        to.appIndex >= 0 ? to.appIndex : targetStage.applications.length - 1;
      if (from.appIndex === targetIndex) return;

      const reordered = arrayMove(
        targetStage.applications,
        from.appIndex,
        targetIndex,
      ).map((item, idx) => ({ ...item, position: idx }));

      const nextColumns = columns.map((col, idx) =>
        idx === from.stageIndex ? { ...col, applications: reordered } : col,
      );

      void persistMove(
        app.id,
        targetStage.id,
        targetIndex,
        app.version,
        previousColumns,
        nextColumns,
        `Reordered ${app.candidate.name} in ${targetStage.name}`,
      );
      return;
    }

    const insertIndex =
      to.appIndex >= 0 ? to.appIndex : targetStage.applications.length;

    const nextColumns = columns.map((col, idx) => {
      if (idx === from.stageIndex) {
        return {
          ...col,
          totalApplicationCount: Math.max(0, col.totalApplicationCount - 1),
          applications: col.applications
            .filter((a) => a.id !== app.id)
            .map((a, p) => ({ ...a, position: p })),
        };
      }
      if (idx === to.stageIndex) {
        const updatedApps = [...col.applications];
        updatedApps.splice(insertIndex, 0, {
          ...app,
          stageId: targetStage.id,
          stageEnteredAt: new Date().toISOString(),
        });
        return {
          ...col,
          totalApplicationCount: col.totalApplicationCount + 1,
          applications: updatedApps.map((a, p) => ({ ...a, position: p })),
        };
      }
      return col;
    });

    void persistMove(
      app.id,
      targetStage.id,
      insertIndex,
      app.version,
      previousColumns,
      nextColumns,
      `Moved ${app.candidate.name} to ${targetStage.name}`,
    );
  }

  async function handleBulkMove() {
    if (!activeSelection.length || !bulkTargetStageId) return;
    setBulkPending(true);
    try {
      const targetName =
        columns.find((c) => c.id === bulkTargetStageId)?.name ?? "stage";
      const result = await postJson<{ count: number; movedCount: number }>(
        `/api/jobs/${job.id}/applications/bulk`,
        {
          action: "move-stage",
          applicationIds: activeSelection,
          targetStageId: bulkTargetStageId,
        },
      );
      toast.success(
        `Moved ${result.movedCount} applicant${result.movedCount === 1 ? "" : "s"} to ${targetName}`,
      );
      setSelectedIds(new Set());
      setBulkTargetStageId("");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Bulk move failed. Please try again.",
      );
    } finally {
      setBulkPending(false);
    }
  }

  async function handleBulkReject() {
    if (!activeSelection.length) return;
    setBulkPending(true);
    try {
      const result = await postJson<{ count: number; movedCount: number }>(
        `/api/jobs/${job.id}/applications/bulk`,
        {
          action: "reject",
          applicationIds: activeSelection,
        },
      );
      toast.success(
        `Rejected ${result.movedCount} applicant${result.movedCount === 1 ? "" : "s"}`,
      );
      setSelectedIds(new Set());
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Couldn’t reject selected applicants.",
      );
    } finally {
      setBulkPending(false);
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {activeSelection.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-accent/50 px-3 py-2">
              <span className="text-xs font-medium tabular-nums">
                {activeSelection.length} selected
              </span>
              <Select
                aria-label="Target stage for selected applicants"
                value={bulkTargetStageId}
                onChange={(e) => setBulkTargetStageId(e.target.value)}
                className="h-8 w-auto min-w-36 bg-background text-xs"
              >
                <option value="">Move to stage…</option>
                {stageOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
              <Button
                type="button"
                size="sm"
                disabled={!bulkTargetStageId || bulkPending}
                onClick={() => void handleBulkMove()}
                className="h-8 text-xs"
              >
                {bulkPending ? "Moving…" : "Move selected"}
              </Button>
              <ConfirmDialog
                title={`Reject ${activeSelection.length} selected applicant${activeSelection.length === 1 ? "" : "s"}?`}
                description={`This moves ${activeSelection.length} selected applicant${activeSelection.length === 1 ? "" : "s"} to the Rejected stage and records stage history.`}
                pending={bulkPending}
                onConfirm={() => void handleBulkReject()}
              >
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={bulkPending}
                  className="h-8 text-xs"
                >
                  Reject selected
                </Button>
              </ConfirmDialog>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Clear selection"
                onClick={() => setSelectedIds(new Set())}
                className="size-8"
              >
                <X className="size-3.5" />
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Drag cards between stages, use the card menu, or select cards for
              bulk actions.
            </p>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setStageManagerOpen(true)}
          >
            <Settings2 className="size-4" aria-hidden="true" />
            Manage stages
          </Button>
        </div>
      )}

      <DndContext
        id={`pipeline-dnd-${job.id}`}
        sensors={sensors}
        collisionDetection={closestCorners}
        accessibility={{ announcements }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div
          className="scrollbar-thin -mx-1 flex gap-4 overflow-x-auto px-1 pb-4"
          role="region"
          aria-label="Hiring pipeline board"
        >
          {columns.map((stage) => (
            <StageColumn
              key={stage.id}
              stage={stage}
              allStages={stageOptions}
              jobRequirementsVersion={job.requirementsVersion}
              hasKeywords={hasKeywords}
              timezone={timezone}
              editable={canEdit}
              selectedIds={selectedIds}
              movingIds={movingIds}
              onToggleSelect={toggleSelect}
              onMoveToStage={handleMoveToStage}
            />
          ))}
        </div>

        <DragOverlay>
          {activeApplication ? (
            <div className="w-[280px] sm:w-[300px]">
              <PipelineCard
                application={activeApplication}
                stages={stageOptions}
                jobRequirementsVersion={job.requirementsVersion}
                hasKeywords={hasKeywords}
                timezone={timezone}
                editable={canEdit}
                selected={selectedIds.has(activeApplication.id)}
                moving={false}
                isOverlay
                onToggleSelect={() => {}}
                onMoveToStage={() => {}}
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {canEdit && (
        <StageManagerDialog
          open={stageManagerOpen}
          onOpenChange={setStageManagerOpen}
          jobId={job.id}
          pipelineVersion={job.pipelineVersion}
          stages={stageManagerSources}
        />
      )}
    </div>
  );
}
