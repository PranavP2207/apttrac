"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Plus, Search, Tag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { FormField } from "@/components/shared/form-field";

const PRESET_COLORS = [
  "#6366f1",
  "#0ea5e9",
  "#8b5cf6",
  "#14b8a6",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#64748b",
] as const;

export type SettingsTagView = {
  id: string;
  name: string;
  color: string;
  updatedAt: string;
  candidateCount: number;
};

function extractApiError(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object" && "error" in payload) {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === "string" && error.trim()) return error;
  }
  return fallback;
}

function normalizeTagFromApi(
  raw: unknown,
  fallbackCount = 0,
): SettingsTagView | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as {
    id?: unknown;
    name?: unknown;
    color?: unknown;
    updatedAt?: unknown;
    candidateCount?: unknown;
    _count?: { candidates?: unknown };
  };
  if (
    typeof record.id !== "string" ||
    typeof record.name !== "string" ||
    typeof record.color !== "string" ||
    typeof record.updatedAt !== "string"
  ) {
    return null;
  }
  const candidateCount =
    typeof record.candidateCount === "number"
      ? record.candidateCount
      : typeof record._count?.candidates === "number"
        ? record._count.candidates
        : fallbackCount;
  return {
    id: record.id,
    name: record.name,
    color: record.color,
    updatedAt: record.updatedAt,
    candidateCount,
  };
}

export function TagsManager({
  initialTags,
}: {
  initialTags: SettingsTagView[];
}) {
  const router = useRouter();
  const [tags, setTags] = useState<SettingsTagView[]>(initialTags);
  const [query, setQuery] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<SettingsTagView | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>("#6366f1");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [listError, setListError] = useState("");

  useEffect(() => {
    setTags(initialTags);
  }, [initialTags]);

  const filteredTags = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return tags;
    return tags.filter((tag) => tag.name.toLowerCase().includes(trimmed));
  }, [tags, query]);

  function openCreate() {
    setEditing(null);
    setName("");
    setColor("#6366f1");
    setFormError("");
    setDialogOpen(true);
  }

  function openEdit(tag: SettingsTagView) {
    setEditing(tag);
    setName(tag.name);
    setColor(tag.color);
    setFormError("");
    setDialogOpen(true);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError("Enter a tag name.");
      return;
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
      setFormError("Enter a valid 6-digit hex color (e.g., #6366f1).");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(
        editing ? `/api/settings/tags/${editing.id}` : "/api/settings/tags",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            editing
              ? {
                  expectedUpdatedAt: editing.updatedAt,
                  name: trimmedName,
                  color: color.toLowerCase(),
                }
              : {
                  name: trimmedName,
                  color: color.toLowerCase(),
                },
          ),
        },
      );

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setFormError(
          extractApiError(
            payload,
            editing ? "Couldn’t update tag." : "Couldn’t create tag.",
          ),
        );
        return;
      }

      const rawTag =
        payload && typeof payload === "object" && "tag" in payload
          ? (payload as { tag?: unknown }).tag
          : payload;
      const saved = normalizeTagFromApi(rawTag, editing?.candidateCount ?? 0);

      if (saved) {
        setTags((current) => {
          const next = editing
            ? current.map((item) => (item.id === saved.id ? saved : item))
            : [...current, saved];
          return next.sort((a, b) => a.name.localeCompare(b.name));
        });
      }

      setDialogOpen(false);
      toast.success(editing ? "Tag updated." : "Tag created.");
      router.refresh();
    } catch {
      setFormError("Network error while saving tag. Please retry.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(tag: SettingsTagView) {
    setListError("");
    setDeletingId(tag.id);
    try {
      const response = await fetch(`/api/settings/tags/${tag.id}`, {
        method: "DELETE",
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setListError(extractApiError(payload, "Couldn’t delete tag."));
        return;
      }

      setTags((current) => current.filter((item) => item.id !== tag.id));
      toast.success(`Deleted “${tag.name}”.`);
      router.refresh();
    } catch {
      setListError("Network error while deleting tag. Please retry.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {listError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {listError}
        </div>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Candidate tags</CardTitle>
              <CardDescription>
                {tags.length} tag{tags.length === 1 ? "" : "s"} available across
                candidates and filters.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {tags.length > 0 && (
                <div className="relative min-w-0 flex-1 sm:w-56 sm:flex-none">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter tags…"
                    aria-label="Filter tags"
                    className="h-10 pl-9"
                  />
                </div>
              )}
              <Button type="button" onClick={openCreate}>
                <Plus className="size-4" aria-hidden="true" />
                New tag
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {tags.length === 0 ? (
            <EmptyState
              icon={Tag}
              title="No tags yet"
              description="Create reusable tags to group candidates by skill, cohort, or priority."
            >
              <Button type="button" onClick={openCreate}>
                <Plus className="size-4" aria-hidden="true" />
                New tag
              </Button>
            </EmptyState>
          ) : filteredTags.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No tags match “{query.trim()}”.
            </p>
          ) : (
            <div className="divide-y">
              {filteredTags.map((tag) => {
                const countText =
                  tag.candidateCount === 1
                    ? "1 candidate"
                    : `${tag.candidateCount} candidates`;
                return (
                  <div
                    key={tag.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium"
                        style={{
                          borderColor: `${tag.color}55`,
                          backgroundColor: `${tag.color}18`,
                        }}
                      >
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: tag.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{tag.name}</span>
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {countText}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Edit ${tag.name}`}
                        onClick={() => openEdit(tag)}
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <ConfirmDialog
                        title={`Delete “${tag.name}”?`}
                        description={`This removes “${tag.name}” from ${countText}. This cannot be undone.`}
                        pending={deletingId === tag.id}
                        onConfirm={() => void handleDelete(tag)}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={`Delete ${tag.name}`}
                          disabled={deletingId === tag.id}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </ConfirmDialog>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit tag" : "Create tag"}</DialogTitle>
            <DialogDescription>
              {editing
                ? "Rename or recolor this tag across all linked candidates."
                : "Add a color-coded label to organize your candidate pool."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {formError && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {formError}
              </div>
            )}

            <FormField id="tag-name" label="Tag name">
              <Input
                id="tag-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={50}
                placeholder="e.g., Referral"
                required
              />
            </FormField>

            <div className="space-y-2">
              <FormField id="tag-color-hex" label="Color">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="cursor-pointer">
                    <span className="sr-only">Pick tag color</span>
                    <input
                      type="color"
                      value={
                        /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#6366f1"
                      }
                      onChange={(e) => setColor(e.target.value)}
                      className="h-11 w-12 cursor-pointer rounded-md border bg-background p-1"
                    />
                  </label>
                  <Input
                    id="tag-color-hex"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    maxLength={7}
                    placeholder="#6366f1"
                    className="w-32 font-mono"
                  />
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
                    style={{
                      borderColor: `${/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#6366f1"}55`,
                      backgroundColor: `${/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#6366f1"}18`,
                    }}
                  >
                    <span
                      className="size-2 rounded-full"
                      style={{
                        backgroundColor: /^#[0-9a-fA-F]{6}$/.test(color)
                          ? color
                          : "#6366f1",
                      }}
                      aria-hidden="true"
                    />
                    {name.trim() || "Preview"}
                  </span>
                </div>
              </FormField>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {PRESET_COLORS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setColor(preset)}
                    aria-label={`Select color ${preset}`}
                    className={`size-6 rounded-full border transition-transform ${
                      color.toLowerCase() === preset
                        ? "scale-110 ring-2 ring-ring ring-offset-2"
                        : ""
                    }`}
                    style={{ backgroundColor: preset }}
                  />
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : editing ? "Save changes" : "Create tag"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
