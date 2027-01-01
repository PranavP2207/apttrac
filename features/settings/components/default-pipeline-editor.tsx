"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Info, Plus, Trash2 } from "lucide-react";
import type { StageKind } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { humanize } from "@/lib/utils";

const CORE_KINDS = new Set<StageKind>(["APPLIED", "HIRED", "REJECTED"]);

const PRESET_COLORS = [
  "#6366f1",
  "#0ea5e9",
  "#8b5cf6",
  "#14b8a6",
  "#f59e0b",
  "#10b981",
  "#ef4444",
  "#64748b",
] as const;

export type DefaultPipelineStageView = {
  id: string;
  name: string;
  kind: StageKind;
  color: string;
  position: number;
};

type EditableStage = DefaultPipelineStageView & {
  clientKey: string;
  isNew?: boolean;
};

function toEditable(stages: DefaultPipelineStageView[]): EditableStage[] {
  return [...stages]
    .sort((a, b) => a.position - b.position)
    .map((stage) => ({ ...stage, clientKey: stage.id }));
}

function extractApiError(payload: unknown): string {
  if (payload && typeof payload === "object" && "error" in payload) {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === "string" && error.trim()) return error;
  }
  return "Couldn’t save default pipeline stages. Please try again.";
}

export function DefaultPipelineEditor({
  initialStages,
}: {
  initialStages: DefaultPipelineStageView[];
}) {
  const router = useRouter();
  const [stages, setStages] = useState<EditableStage[]>(() =>
    toEditable(initialStages),
  );
  const [savedSnapshot, setSavedSnapshot] = useState<
    DefaultPipelineStageView[]
  >(() => initialStages);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<string>("#6366f1");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  function updateStage(
    clientKey: string,
    patch: Partial<Pick<EditableStage, "name" | "color">>,
  ) {
    setStages((current) =>
      current.map((stage) =>
        stage.clientKey === clientKey ? { ...stage, ...patch } : stage,
      ),
    );
    setDirty(true);
    setError("");
  }

  function moveStage(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= stages.length) return;
    setStages((current) => {
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((stage, pos) => ({ ...stage, position: pos }));
    });
    setDirty(true);
    setError("");
  }

  function removeStage(clientKey: string) {
    const stage = stages.find((item) => item.clientKey === clientKey);
    if (!stage || CORE_KINDS.has(stage.kind)) return;
    setStages((current) =>
      current
        .filter((item) => item.clientKey !== clientKey)
        .map((item, pos) => ({ ...item, position: pos })),
    );
    setDirty(true);
    setError("");
  }

  function addStage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const trimmed = newName.trim();
    if (!trimmed) {
      setError("Enter a name for the new stage.");
      return;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(newColor)) {
      setError("Choose a valid 6-digit hex color (e.g., #6366f1).");
      return;
    }
    if (
      stages.some(
        (stage) => stage.name.trim().toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      setError(`A stage named “${trimmed}” already exists.`);
      return;
    }

    const newStage: EditableStage = {
      id: "",
      clientKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      kind: "CUSTOM",
      color: newColor.toLowerCase(),
      position: stages.length,
      isNew: true,
    };

    setStages((current) => {
      const next = [...current];
      const hiredIndex = next.findIndex((item) => item.kind === "HIRED");
      if (hiredIndex >= 0) {
        next.splice(hiredIndex, 0, newStage);
      } else {
        next.push(newStage);
      }
      return next.map((item, pos) => ({ ...item, position: pos }));
    });

    setNewName("");
    setDirty(true);
  }

  function resetChanges() {
    setStages(toEditable(savedSnapshot));
    setDirty(false);
    setError("");
  }

  async function handleSave() {
    setError("");

    const seen = new Set<string>();
    for (const stage of stages) {
      const trimmed = stage.name.trim();
      if (!trimmed) {
        setError("Every stage must have a name.");
        return;
      }
      if (!/^#[0-9a-fA-F]{6}$/.test(stage.color)) {
        setError(`Stage “${trimmed}” needs a valid hex color (e.g., #6366f1).`);
        return;
      }
      const key = trimmed.toLowerCase();
      if (seen.has(key)) {
        setError(
          `Duplicate stage name “${trimmed}”. Stage names must be unique.`,
        );
        return;
      }
      seen.add(key);
    }

    setSaving(true);
    try {
      const response = await fetch("/api/settings/pipeline-stages", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stages: stages.map((stage, index) => ({
            ...(stage.isNew ? {} : { id: stage.id }),
            name: stage.name.trim(),
            kind: stage.kind,
            color: stage.color,
            position: index,
          })),
        }),
      });

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(extractApiError(payload));
        return;
      }

      if (
        payload &&
        typeof payload === "object" &&
        "stages" in payload &&
        Array.isArray((payload as { stages?: unknown }).stages)
      ) {
        const updated = (payload as { stages: DefaultPipelineStageView[] })
          .stages;
        setSavedSnapshot(updated);
        setStages(toEditable(updated));
      }

      setDirty(false);
      toast.success("Default pipeline saved.");
      router.refresh();
    } catch {
      setError("Network error while saving pipeline stages. Please retry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-lg border bg-accent/40 p-4 text-sm text-foreground">
        <Info
          className="mt-0.5 size-4 shrink-0 text-primary"
          aria-hidden="true"
        />
        <p className="leading-relaxed">
          Changes apply to <strong>newly created jobs</strong>. Existing jobs
          keep their own pipeline stages and history intact. Core stages (
          <strong>Applied</strong>, <strong>Hired</strong>, and{" "}
          <strong>Rejected</strong>) are required and cannot be removed.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Default stages</CardTitle>
              <CardDescription>
                {stages.length} stage{stages.length === 1 ? "" : "s"} copied
                into every new job.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {dirty && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetChanges}
                  disabled={saving}
                >
                  Reset
                </Button>
              )}
              <Button type="button" onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : "Save pipeline"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="divide-y">
          {stages.map((stage, index) => {
            const isCore = CORE_KINDS.has(stage.kind);
            const labelName = stage.name.trim() || `Stage ${index + 1}`;
            return (
              <div
                key={stage.clientKey}
                className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums text-muted-foreground"
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>

                  <label className="relative shrink-0 cursor-pointer">
                    <span className="sr-only">Color for {labelName}</span>
                    <input
                      type="color"
                      value={
                        /^#[0-9a-fA-F]{6}$/.test(stage.color)
                          ? stage.color
                          : "#6366f1"
                      }
                      onChange={(e) =>
                        updateStage(stage.clientKey, { color: e.target.value })
                      }
                      className="size-9 cursor-pointer rounded-md border bg-background p-0.5"
                    />
                  </label>

                  <div className="min-w-0 flex-1">
                    <Input
                      value={stage.name}
                      onChange={(e) =>
                        updateStage(stage.clientKey, { name: e.target.value })
                      }
                      maxLength={60}
                      aria-label={`Stage name ${index + 1}`}
                      className="h-10"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pl-10 sm:justify-end sm:pl-0">
                  <div className="flex items-center gap-2">
                    <Badge variant={isCore ? "default" : "secondary"}>
                      {humanize(stage.kind)}
                    </Badge>
                    {isCore && (
                      <span className="text-xs text-muted-foreground">
                        Core
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-9"
                      aria-label={`Move ${labelName} up`}
                      disabled={index === 0 || saving}
                      onClick={() => moveStage(index, -1)}
                    >
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="size-9"
                      aria-label={`Move ${labelName} down`}
                      disabled={index === stages.length - 1 || saving}
                      onClick={() => moveStage(index, 1)}
                    >
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9 text-muted-foreground hover:text-destructive"
                      aria-label={
                        isCore
                          ? `${labelName} is a core stage and cannot be removed`
                          : `Remove ${labelName}`
                      }
                      disabled={isCore || saving}
                      onClick={() => removeStage(stage.clientKey)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add custom stage</CardTitle>
          <CardDescription>
            Custom stages are inserted before Hired so you can fine-tune their
            order above.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={addStage}
            className="flex flex-col gap-4 sm:flex-row sm:items-end"
          >
            <div className="min-w-0 flex-1 space-y-2">
              <Label htmlFor="new-stage-name">Stage name</Label>
              <Input
                id="new-stage-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={60}
                placeholder="e.g., Portfolio Review"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="new-stage-color">Stage color</Label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="new-stage-color"
                  type="color"
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value)}
                  className="h-11 w-12 cursor-pointer rounded-md border bg-background p-1"
                />
                <div className="flex items-center gap-1.5">
                  {PRESET_COLORS.slice(0, 5).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewColor(preset)}
                      aria-label={`Use color ${preset}`}
                      className={`size-6 rounded-full border transition-transform ${
                        newColor.toLowerCase() === preset
                          ? "scale-110 ring-2 ring-ring ring-offset-2"
                          : ""
                      }`}
                      style={{ backgroundColor: preset }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <Button type="submit" variant="outline" className="shrink-0">
              <Plus className="size-4" aria-hidden="true" />
              Add stage
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
