"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type StageDraftSource = {
  id: string;
  name: string;
  kind: string;
  color: string;
  position: number;
  applicationCount: number;
};

type StageDraft = {
  key: string;
  id?: string;
  name: string;
  kind: string;
  color: string;
  applicationCount: number;
};

const CORE_KINDS = new Set(["APPLIED", "HIRED", "REJECTED"]);

const PRESET_COLORS = [
  "#6366f1",
  "#8b5cf6",
  "#0ea5e9",
  "#14b8a6",
  "#10b981",
  "#f59e0b",
  "#f43f5e",
  "#64748b",
];

export function StageManagerDialog({
  open,
  onOpenChange,
  jobId,
  pipelineVersion,
  stages,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  pipelineVersion: number;
  stages: StageDraftSource[];
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<StageDraft[]>([]);
  const [retireIds, setRetireIds] = useState<string[]>([]);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#6366f1");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDrafts(
        [...stages]
          .sort((a, b) => a.position - b.position)
          .map((s) => ({
            key: s.id,
            id: s.id,
            name: s.name,
            kind: s.kind,
            color: s.color || "#6366f1",
            applicationCount: s.applicationCount,
          })),
      );
      setRetireIds([]);
      setNewName("");
      setNewColor("#6366f1");
      setError("");
    }
  }, [open, stages]);

  function moveStage(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= drafts.length) return;
    setDrafts((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function updateField(
    key: string,
    patch: Partial<Pick<StageDraft, "name" | "color">>,
  ) {
    setDrafts((current) =>
      current.map((s) => (s.key === key ? { ...s, ...patch } : s)),
    );
  }

  function retireStage(stage: StageDraft) {
    if (CORE_KINDS.has(stage.kind)) return;
    if (stage.applicationCount > 0) return;
    setDrafts((current) => current.filter((s) => s.key !== stage.key));
    if (stage.id) {
      setRetireIds((current) => [...current, stage.id!]);
    }
  }

  function addStage() {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError("Enter a name for the new stage.");
      return;
    }
    if (
      drafts.some((s) => s.name.trim().toLowerCase() === trimmed.toLowerCase())
    ) {
      setError("Each stage needs a unique name.");
      return;
    }
    setError("");
    setDrafts((current) => [
      ...current,
      {
        key: `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: trimmed,
        kind: "CUSTOM",
        color: /^#[0-9a-fA-F]{6}$/.test(newColor) ? newColor : "#6366f1",
        applicationCount: 0,
      },
    ]);
    setNewName("");
  }

  async function save() {
    setError("");
    const names = new Set<string>();
    for (const s of drafts) {
      const trimmed = s.name.trim();
      if (!trimmed) {
        setError("Every stage must have a name.");
        return;
      }
      const lower = trimmed.toLowerCase();
      if (names.has(lower)) {
        setError(`Duplicate stage name: "${trimmed}".`);
        return;
      }
      names.add(lower);
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/jobs/${jobId}/stages`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedPipelineVersion: pipelineVersion,
          stages: drafts.map((s, idx) => ({
            ...(s.id ? { id: s.id } : {}),
            name: s.name.trim(),
            ...(s.id ? {} : { kind: "CUSTOM" as const }),
            color: /^#[0-9a-fA-F]{6}$/.test(s.color) ? s.color : "#6366f1",
            position: idx,
          })),
          ...(retireIds.length ? { retireStageIds: retireIds } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Couldn’t update pipeline stages.");
      }
      toast.success("Pipeline stages updated");
      onOpenChange(false);
      onSaved?.();
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn’t update pipeline stages.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage pipeline stages</DialogTitle>
          <DialogDescription>
            Rename, reorder, add custom stages, or retire empty custom stages.
            Core Applied, Hired, and Rejected stages must stay in the pipeline.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-2.5">
          {drafts.map((stage, index) => {
            const isCore = CORE_KINDS.has(stage.kind);
            const hasApps = stage.applicationCount > 0;
            const cannotRetire = isCore || hasApps;
            const retireHint = isCore
              ? "Core stage — cannot be retired"
              : hasApps
                ? `Move ${stage.applicationCount} applicant${stage.applicationCount === 1 ? "" : "s"} out before retiring`
                : `Retire ${stage.name}`;

            return (
              <li
                key={stage.key}
                className="flex flex-col gap-2 rounded-lg border bg-card p-3 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <input
                    type="color"
                    aria-label={`Color for ${stage.name}`}
                    value={
                      /^#[0-9a-fA-F]{6}$/.test(stage.color)
                        ? stage.color
                        : "#6366f1"
                    }
                    onChange={(e) =>
                      updateField(stage.key, { color: e.target.value })
                    }
                    className="size-8 shrink-0 cursor-pointer rounded border bg-transparent p-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <Input
                      aria-label={`Stage name ${index + 1}`}
                      value={stage.name}
                      onChange={(e) =>
                        updateField(stage.key, { name: e.target.value })
                      }
                      maxLength={60}
                      className="h-9"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  <div className="flex items-center gap-1.5">
                    {isCore && (
                      <Badge variant="outline" className="text-[11px]">
                        Core
                      </Badge>
                    )}
                    <Badge
                      variant="secondary"
                      className="text-[11px] tabular-nums"
                    >
                      {stage.applicationCount}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={index === 0}
                      aria-label={`Move ${stage.name} up`}
                      onClick={() => moveStage(index, -1)}
                    >
                      <ArrowUp className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      disabled={index === drafts.length - 1}
                      aria-label={`Move ${stage.name} down`}
                      onClick={() => moveStage(index, 1)}
                    >
                      <ArrowDown className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={cn(
                        "size-8",
                        !cannotRetire &&
                          "text-destructive hover:bg-destructive/10 hover:text-destructive",
                      )}
                      disabled={cannotRetire}
                      title={retireHint}
                      aria-label={retireHint}
                      onClick={() => retireStage(stage)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="rounded-lg border border-dashed bg-muted/30 p-3.5">
          <Label htmlFor="new-stage-name" className="text-xs font-medium">
            Add custom stage
          </Label>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              type="color"
              aria-label="New stage color"
              value={newColor}
              onChange={(e) => setNewColor(e.target.value)}
              className="size-9 shrink-0 cursor-pointer rounded border bg-transparent p-0.5"
            />
            <Input
              id="new-stage-name"
              placeholder="e.g. Portfolio review"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addStage();
                }
              }}
              maxLength={60}
              className="h-9 min-w-40 flex-1"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addStage}
            >
              <Plus className="size-4" />
              Add stage
            </Button>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {PRESET_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Select color ${hex}`}
                onClick={() => setNewColor(hex)}
                className={cn(
                  "size-5 rounded-full border-2 transition-transform",
                  newColor.toLowerCase() === hex.toLowerCase()
                    ? "scale-110 border-foreground"
                    : "border-transparent",
                )}
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-md bg-destructive/10 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : "Save stages"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
