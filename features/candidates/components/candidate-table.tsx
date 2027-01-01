"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Star } from "lucide-react";
import type { CandidateRow } from "../queries";
import { MatchBadge } from "@/features/resumes/components/match-badge";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { postJson } from "@/lib/client-api";
import { cn, humanize, initials } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export type FilteredJobOption = {
  id: string;
  title: string;
  archivedAt: Date | string | null;
  stages: {
    id: string;
    name: string;
    kind: string;
    color: string;
    position: number;
  }[];
};

export function CandidateTable({
  candidates,
  tags,
  editable,
  highlight,
  exportUrl,
  filteredJob = null,
}: {
  candidates: CandidateRow[];
  tags: { id: string; name: string }[];
  editable: boolean;
  highlight: string;
  exportUrl: string;
  filteredJob?: FilteredJobOption | null;
}) {
  const [selected, setSelected] = useState<string[]>([]),
    [tagId, setTagId] = useState(""),
    [targetStageId, setTargetStageId] = useState(""),
    [pending, setPending] = useState(false);
  const router = useRouter();
  const activeSelection = selected.filter((id) =>
    candidates.some((c) => c.id === id),
  );
  const canBulkMove =
    editable &&
    !!filteredJob &&
    !filteredJob.archivedAt &&
    filteredJob.stages.length > 0;

  async function tag() {
    setPending(true);
    try {
      const result = await postJson<{ count: number }>("/api/candidates/bulk", {
        action: "tag",
        ids: activeSelection,
        tagId,
      });
      toast.success(
        `Tag added to ${result.count} candidate${result.count === 1 ? "" : "s"}`,
      );
      setSelected([]);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setPending(false);
    }
  }

  async function moveStage() {
    if (!filteredJob || !targetStageId || !activeSelection.length) return;
    setPending(true);
    try {
      const stageName =
        filteredJob.stages.find((s) => s.id === targetStageId)?.name ?? "stage";
      const result = await postJson<{ count: number; movedCount?: number }>(
        "/api/candidates/bulk",
        {
          action: "move-stage",
          ids: activeSelection,
          jobId: filteredJob.id,
          targetStageId,
        },
      );
      const count = result.movedCount ?? result.count;
      toast.success(
        `Moved ${count} candidate${count === 1 ? "" : "s"} to ${stageName}`,
      );
      setSelected([]);
      setTargetStageId("");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn’t move candidates.",
      );
    } finally {
      setPending(false);
    }
  }

  async function rejectSelected() {
    if (!activeSelection.length) return;
    setPending(true);
    try {
      const result = await postJson<{ count: number; movedCount?: number }>(
        "/api/candidates/bulk",
        {
          action: "reject",
          ids: activeSelection,
          ...(filteredJob ? { jobId: filteredJob.id } : {}),
        },
      );
      const count = result.movedCount ?? result.count;
      toast.success(`Rejected ${count} application${count === 1 ? "" : "s"}`);
      setSelected([]);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn’t reject candidates.",
      );
    } finally {
      setPending(false);
    }
  }

  async function download() {
    try {
      const response = await fetch(
        activeSelection.length
          ? `/api/candidates/export?ids=${activeSelection.join(",")}`
          : exportUrl,
      );
      if (!response.ok) throw new Error((await response.json()).error);
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "apttrac-candidates.csv";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed.");
    }
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        {editable && (
          <>
            <span className="text-sm text-muted-foreground">
              {activeSelection.length} selected on this page
            </span>
            <Select
              aria-label="Bulk tag"
              value={tagId}
              onChange={(e) => setTagId(e.target.value)}
              className="h-9 w-auto max-w-full text-xs"
            >
              <option value="">Choose a tag…</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant="outline"
              disabled={!activeSelection.length || !tagId || pending}
              onClick={tag}
            >
              {pending ? "Working…" : "Apply tag"}
            </Button>

            {canBulkMove && filteredJob && (
              <>
                <Select
                  aria-label="Bulk move stage"
                  value={targetStageId}
                  onChange={(e) => setTargetStageId(e.target.value)}
                  className="h-9 w-auto max-w-full text-xs"
                >
                  <option value="">Move to stage…</option>
                  {filteredJob.stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    !activeSelection.length || !targetStageId || pending
                  }
                  onClick={() => void moveStage()}
                >
                  Move selected
                </Button>
              </>
            )}

            <ConfirmDialog
              title={`Reject ${activeSelection.length} selected candidate${activeSelection.length === 1 ? "" : "s"}?`}
              description={
                filteredJob
                  ? `This moves ${activeSelection.length} selected candidate${activeSelection.length === 1 ? "’s" : "s’"} application for ${filteredJob.title} to Rejected and records stage history.`
                  : `This moves active applications for ${activeSelection.length} selected candidate${activeSelection.length === 1 ? "" : "s"} to each job’s Rejected stage and records stage history.`
              }
              pending={pending}
              onConfirm={() => void rejectSelected()}
            >
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={!activeSelection.length || pending}
              >
                Reject selected
              </Button>
            </ConfirmDialog>
          </>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={download}
          className="sm:ml-auto"
        >
          <Download />
          {activeSelection.length ? "Export selected" : "Export filtered CSV"}
        </Button>
      </div>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Candidates visible to your role
            </caption>
            <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
              <tr>
                {editable && (
                  <th scope="col" className="p-4">
                    <input
                      type="checkbox"
                      aria-label="Select all candidates on this page"
                      checked={
                        !!candidates.length &&
                        activeSelection.length === candidates.length
                      }
                      onChange={(e) =>
                        setSelected(
                          e.target.checked ? candidates.map((c) => c.id) : [],
                        )
                      }
                      className="size-4 accent-primary"
                    />
                  </th>
                )}
                {["Candidate", "Applications", "Source", "Rating", "Tags"].map(
                  (h) => (
                    <th scope="col" className="px-4 py-4 font-medium" key={h}>
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {candidates.map((c) => (
                <tr
                  id={c.id}
                  key={c.id}
                  className={cn(
                    "hover:bg-muted/40",
                    highlight === c.id && "bg-accent/60",
                  )}
                >
                  {editable && (
                    <td className="p-4">
                      <input
                        type="checkbox"
                        aria-label={`Select ${c.name}`}
                        checked={activeSelection.includes(c.id)}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...activeSelection, c.id]
                              : activeSelection.filter((id) => id !== c.id),
                          )
                        }
                        className="size-4 accent-primary"
                      />
                    </td>
                  )}
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-3">
                      <Avatar className="size-9">
                        <AvatarFallback className="text-xs">
                          {initials(c.name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-40">
                        <Link
                          href={`/candidates/${c.id}`}
                          data-candidate-link
                          className="font-semibold hover:text-primary hover:underline"
                        >
                          {c.name}
                        </Link>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {c.email}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="min-w-60 px-4 py-4">
                    <div className="space-y-2.5">
                      {c.applications.map((a) => {
                        const effectiveResumeId = a.resumeId ?? c.resumeId;
                        const effectiveParseStatus =
                          a.resume?.parseStatus ??
                          c.resume?.parseStatus ??
                          null;
                        const hasKeywords =
                          Array.isArray(a.job.matchKeywords) &&
                          a.job.matchKeywords.length > 0;
                        return (
                          <div key={a.id} className="space-y-1">
                            <div>
                              <Link
                                href={`/jobs/${a.job.id}`}
                                className="text-xs font-medium hover:text-primary"
                              >
                                {a.job.title}
                              </Link>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {a.stage.name}
                                {a.job.archivedAt ? " · Archived job" : ""}
                              </p>
                            </div>
                            <MatchBadge
                              applicationId={a.id}
                              matchScore={a.matchScore}
                              matchDetails={a.matchDetails}
                              matchCalculatedAt={a.matchCalculatedAt}
                              matchJobVersion={a.matchJobVersion}
                              matchResumeId={a.matchResumeId}
                              jobRequirementsVersion={a.job.requirementsVersion}
                              effectiveResumeId={effectiveResumeId}
                              resumeParseStatus={effectiveParseStatus}
                              hasKeywords={hasKeywords}
                              editable={editable}
                              compact
                            />
                          </div>
                        );
                      })}
                      {!c.applications.length && (
                        <span className="text-xs text-muted-foreground">
                          No applications yet
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-4 text-xs text-muted-foreground">
                    {humanize(c.source)}
                  </td>
                  <td className="px-4 py-4">
                    {c.rating ? (
                      <span
                        className="flex items-center gap-1.5 whitespace-nowrap"
                        aria-label={`${c.rating} out of 5 stars`}
                      >
                        <Star
                          className="size-3.5 fill-amber-400 text-amber-400"
                          aria-hidden="true"
                        />
                        {c.rating}
                        <span className="text-xs text-muted-foreground">
                          /5
                        </span>
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Unrated
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex min-w-28 flex-wrap gap-1.5">
                      {c.tags.map(({ tag }) => (
                        <Badge key={tag.name} variant="secondary">
                          {tag.name}
                        </Badge>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
