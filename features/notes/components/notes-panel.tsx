"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AtSign,
  Download,
  MessageSquarePlus,
  Paperclip,
  X,
} from "lucide-react";
import { postJson } from "@/lib/client-api";
import { formatDate } from "@/lib/dates";
import { cn, humanize } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const MAX_FILES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTS = [
  ".pdf",
  ".docx",
  ".txt",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
];

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type NoteApplicationOption = {
  id: string;
  jobId: string;
  jobTitle: string;
};

export type MentionableUserOption = {
  id: string;
  name: string;
  email: string;
  role: string;
  assignedJobIds: string[];
};

export type NoteDisplayItem = {
  id: string;
  body: string;
  applicationId: string | null;
  createdAt: string | Date;
  author: { id: string; name: string; role: string };
  application: {
    id: string;
    jobId: string;
    job: { id: string; title: string };
  } | null;
  mentions: { userId: string; user: { id: string; name: string } }[];
  attachments: {
    id: string;
    originalName: string;
    sizeBytes: number;
    mimeType: string;
  }[];
};

export function NotesPanel({
  candidateId,
  applications,
  mentionableUsers,
  notes,
  currentUserId,
  currentUserRole,
  timezone,
  disabled = false,
}: {
  candidateId: string;
  applications: NoteApplicationOption[];
  mentionableUsers: MentionableUserOption[];
  notes: NoteDisplayItem[];
  currentUserId: string;
  currentUserRole: string;
  timezone: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isHiringManager = currentUserRole === "HIRING_MANAGER";

  const [body, setBody] = useState("");
  const [applicationId, setApplicationId] = useState(
    isHiringManager ? (applications[0]?.id ?? "") : "",
  );
  const [mentionedIds, setMentionedIds] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const selectedApplication = useMemo(
    () => applications.find((a) => a.id === applicationId) ?? null,
    [applications, applicationId],
  );

  const authorizedMentions = useMemo(() => {
    return mentionableUsers.filter((u) => {
      if (u.id === currentUserId) return false;
      if (u.role === "ADMIN" || u.role === "RECRUITER") return true;
      if (!selectedApplication) return false;
      return u.assignedJobIds.includes(selectedApplication.jobId);
    });
  }, [mentionableUsers, currentUserId, selectedApplication]);

  const activeMentionIds = useMemo(
    () =>
      mentionedIds.filter((id) => authorizedMentions.some((u) => u.id === id)),
    [mentionedIds, authorizedMentions],
  );

  function handleApplicationChange(nextAppId: string) {
    setApplicationId(nextAppId);
    const nextApp = applications.find((a) => a.id === nextAppId) ?? null;
    setMentionedIds((prev) =>
      prev.filter((id) => {
        const user = mentionableUsers.find((u) => u.id === id);
        if (!user) return false;
        if (user.role === "ADMIN" || user.role === "RECRUITER") return true;
        return !!nextApp && user.assignedJobIds.includes(nextApp.jobId);
      }),
    );
  }

  function toggleMention(userId: string) {
    setMentionedIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  }

  function handleFilePick(selectedList: FileList | null) {
    if (!selectedList?.length) return;
    setError("");
    const incoming = Array.from(selectedList);
    const next = [...files];
    for (const file of incoming) {
      if (next.length >= MAX_FILES) {
        setError(`You can attach up to ${MAX_FILES} files per note.`);
        break;
      }
      const lower = file.name.toLowerCase();
      if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
        setError(
          `Unsupported file "${file.name}". Use PDF, DOCX, TXT, PNG, JPG, or WebP.`,
        );
        continue;
      }
      if (file.size === 0) {
        setError(`"${file.name}" is empty.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError(`"${file.name}" exceeds the 5 MB limit.`);
        continue;
      }
      next.push(file);
    }
    setFiles(next);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function submitNote(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const trimmed = body.trim();
    if (!trimmed) {
      setError("Write a note before saving.");
      return;
    }
    if (isHiringManager && !applicationId) {
      setError("Select an assigned application for this note.");
      return;
    }

    setSubmitting(true);
    try {
      if (files.length > 0) {
        const formData = new FormData();
        formData.append("body", trimmed);
        if (applicationId) formData.append("applicationId", applicationId);
        if (activeMentionIds.length) {
          formData.append("mentionedUserIds", JSON.stringify(activeMentionIds));
        }
        for (const file of files) {
          formData.append("files", file);
        }
        const response = await fetch(`/api/candidates/${candidateId}/notes`, {
          method: "POST",
          body: formData,
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Couldn’t save note.");
        }
      } else {
        await postJson(`/api/candidates/${candidateId}/notes`, {
          body: trimmed,
          ...(applicationId ? { applicationId } : {}),
          ...(activeMentionIds.length
            ? { mentionedUserIds: activeMentionIds }
            : {}),
        });
      }

      toast.success(
        activeMentionIds.length
          ? "Note saved and mentions notified"
          : "Note saved",
      );
      setBody("");
      setMentionedIds([]);
      setFiles([]);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn’t save note. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquarePlus
            className="size-4 text-primary"
            aria-hidden="true"
          />
          Internal notes
          <span className="ml-1 text-sm font-normal text-muted-foreground tabular-nums">
            {notes.length}
          </span>
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Share context with your team, @mention colleagues, and attach
          reference files privately.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {!disabled && (
          <form
            noValidate
            onSubmit={(e) => void submitNote(e)}
            className="space-y-4 rounded-lg border bg-muted/20 p-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="note-application">
                  {isHiringManager
                    ? "Application (required)"
                    : "Application context"}
                </Label>
                <Select
                  id="note-application"
                  value={applicationId}
                  onChange={(e) => handleApplicationChange(e.target.value)}
                  className="h-9 bg-background text-sm"
                >
                  {!isHiringManager && (
                    <option value="">General candidate note</option>
                  )}
                  {applications.map((app) => (
                    <option key={app.id} value={app.id}>
                      {app.jobTitle}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex items-end">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp"
                  className="sr-only"
                  aria-label="Attach files to note"
                  onChange={(e) => handleFilePick(e.target.files)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9"
                  disabled={files.length >= MAX_FILES || submitting}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip className="size-3.5" aria-hidden="true" />
                  Attach files ({files.length}/{MAX_FILES})
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="note-body">Note</Label>
              <Textarea
                id="note-body"
                rows={3}
                placeholder="Write feedback, context from a call, or next steps…"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={5000}
                className="bg-background"
              />
            </div>

            {authorizedMentions.length > 0 && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <AtSign className="size-3.5" aria-hidden="true" />
                  Mention teammates
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {authorizedMentions.map((u) => {
                    const selected = activeMentionIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleMention(u.id)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          selected
                            ? "border-primary bg-primary/10 text-primary"
                            : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <span>@{u.name}</span>
                        <span className="opacity-65">
                          ·{" "}
                          {u.role === "HIRING_MANAGER"
                            ? "HM"
                            : humanize(u.role)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {files.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {files.map((file, idx) => (
                  <li
                    key={`${file.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 text-xs"
                  >
                    <Paperclip
                      className="size-3 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="max-w-[180px] truncate">{file.name}</span>
                    <span className="text-muted-foreground tabular-nums">
                      ({formatBytes(file.size)})
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      onClick={() =>
                        setFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-md bg-destructive/10 p-2.5 text-xs font-medium text-destructive"
              >
                {error}
              </p>
            )}

            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] text-muted-foreground">
                PDF, DOCX, TXT, PNG, JPG, or WebP up to 5 MB each.
              </p>
              <Button
                type="submit"
                size="sm"
                disabled={
                  submitting || (isHiringManager && !applications.length)
                }
              >
                {submitting ? "Saving…" : "Save note"}
              </Button>
            </div>
          </form>
        )}

        {notes.length ? (
          <ul className="divide-y">
            {notes.map((note) => (
              <li
                key={note.id}
                className="space-y-2.5 py-4 first:pt-0 last:pb-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">
                      {note.author.name}
                    </span>
                    {note.application && (
                      <Badge variant="outline" className="text-[11px]">
                        {note.application.job.title}
                      </Badge>
                    )}
                  </div>
                  <time
                    dateTime={new Date(note.createdAt).toISOString()}
                    className="text-xs text-muted-foreground"
                  >
                    {formatDate(
                      note.createdAt,
                      timezone,
                      "MMM d, yyyy · h:mm a",
                    )}
                  </time>
                </div>

                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                  {note.body}
                </p>

                {note.mentions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {note.mentions.map(({ user }) => (
                      <Badge
                        key={user.id}
                        variant="default"
                        className="text-[11px] font-medium"
                      >
                        @{user.name}
                      </Badge>
                    ))}
                  </div>
                )}

                {note.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {note.attachments.map((att) => (
                      <a
                        key={att.id}
                        href={`/api/files/${att.id}`}
                        download
                        className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-primary"
                      >
                        <Download
                          className="size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="max-w-[200px] truncate">
                          {att.originalName}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                          {formatBytes(att.sizeBytes)}
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            No internal notes yet. Start the conversation above.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
