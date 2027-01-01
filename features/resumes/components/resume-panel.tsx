"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  Download,
  FileText,
  RefreshCw,
  Upload,
} from "lucide-react";
import { postJson } from "@/lib/client-api";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export type ResumeSummary = {
  id: string;
  originalName: string;
  parseStatus: string;
  parseError: string | null;
  sizeBytes: number;
  parsedAt: Date | string | null;
};

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx"];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseStatusMeta(status: string): {
  label: string;
  variant: "success" | "warning" | "secondary" | "destructive";
} {
  switch (status) {
    case "PARSED":
      return { label: "Text extracted", variant: "success" };
    case "FAILED":
      return { label: "Parse failed", variant: "warning" };
    case "PENDING":
      return { label: "Parsing…", variant: "secondary" };
    default:
      return { label: "Not parsed", variant: "secondary" };
  }
}

export function ResumePanel({
  candidateId,
  resume,
  editable,
  timezone,
}: {
  candidateId: string;
  resume: ResumeSummary | null;
  editable: boolean;
  timezone: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [reparsing, setReparsing] = useState(false);
  const [uploadError, setUploadError] = useState("");

  async function uploadFile(file: File) {
    setUploadError("");
    const lowerName = file.name.toLowerCase();
    if (!ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
      const msg = "Please upload a PDF or DOCX file.";
      setUploadError(msg);
      toast.error(msg);
      return;
    }
    if (file.size === 0) {
      const msg = "The selected file is empty.";
      setUploadError(msg);
      toast.error(msg);
      return;
    }
    if (file.size > MAX_BYTES) {
      const msg = "Resume files must be 5 MB or smaller.";
      setUploadError(msg);
      toast.error(msg);
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("candidateId", candidateId);
      const response = await fetch("/api/uploads", {
        method: "POST",
        body: formData,
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Upload failed. Please try again.");
      }

      if (result.attachment?.parseStatus === "FAILED") {
        toast.warning(
          result.attachment.parseError ||
            "Resume uploaded, but text could not be extracted. The file is still available to download.",
        );
      } else {
        toast.success("Resume uploaded and parsed");
      }
      router.refresh();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Upload failed. Please try again.";
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function reparse() {
    if (!resume) return;
    setReparsing(true);
    try {
      const result = await postJson<{
        attachment: { parseStatus: string; parseError: string | null };
      }>(`/api/resumes/${resume.id}/reparse`, {});
      if (result.attachment?.parseStatus === "FAILED") {
        toast.warning(
          result.attachment.parseError ||
            "Text could not be extracted from this file.",
        );
      } else {
        toast.success("Resume text extracted and match scores updated");
      }
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn’t re-parse this resume.",
      );
    } finally {
      setReparsing(false);
    }
  }

  const statusMeta = resume ? parseStatusMeta(resume.parseStatus) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Resume</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {resume ? (
          <div className="rounded-lg border bg-muted/30 p-4">
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <FileText className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p
                  className="truncate text-sm font-medium"
                  title={resume.originalName}
                >
                  {resume.originalName}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  {formatBytes(resume.sizeBytes)}
                  {resume.parsedAt
                    ? ` · Checked ${formatDate(resume.parsedAt, timezone)}`
                    : ""}
                </p>
                {statusMeta && (
                  <div className="mt-2">
                    <Badge variant={statusMeta.variant}>
                      {statusMeta.label}
                    </Badge>
                  </div>
                )}
              </div>
            </div>

            {resume.parseStatus === "FAILED" && resume.parseError && (
              <div
                role="status"
                className="mt-3 flex items-start gap-2 rounded-md border border-amber-500/25 bg-amber-500/10 p-2.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200"
              >
                <AlertTriangle
                  className="mt-0.5 size-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{resume.parseError}</span>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/files/${resume.id}`} download>
                  <Download className="size-3.5" aria-hidden="true" />
                  Download
                </a>
              </Button>
              {editable && resume.parseStatus === "FAILED" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={reparsing || uploading}
                  onClick={() => void reparse()}
                >
                  <RefreshCw
                    className={cn("size-3.5", reparsing && "animate-spin")}
                    aria-hidden="true"
                  />
                  {reparsing ? "Retrying…" : "Retry parse"}
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center rounded-lg border border-dashed p-5 text-center">
            <FileText
              className="mb-2 size-5 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-sm font-medium">No resume attached</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {editable
                ? "Upload a PDF or DOCX to extract text and calculate keyword matches."
                : "A recruiter has not uploaded a resume yet."}
            </p>
          </div>
        )}

        {editable && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void uploadFile(file);
            }}
            className={cn(
              "rounded-lg border border-dashed p-4 text-center transition-colors",
              dragging
                ? "border-primary bg-accent/60"
                : "border-border bg-background hover:bg-muted/30",
            )}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              aria-label="Upload resume file"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadFile(file);
              }}
            />
            <Upload
              className="mx-auto mb-2 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="text-xs text-muted-foreground">
              Drag and drop a file here, or{" "}
              <button
                type="button"
                disabled={uploading}
                onClick={() => inputRef.current?.click()}
                className="font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50"
              >
                {uploading
                  ? "uploading…"
                  : resume
                    ? "replace resume"
                    : "choose a file"}
              </button>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              PDF or DOCX up to 5 MB
            </p>
            {uploadError && (
              <p
                role="alert"
                className="mt-2 text-xs font-medium text-destructive"
              >
                {uploadError}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
