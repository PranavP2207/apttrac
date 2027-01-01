"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Mail, Pencil, Plus } from "lucide-react";
import {
  TEMPLATE_VARIABLES,
  renderEmailTemplate,
} from "@/features/email/templates";
import { postJson } from "@/lib/client-api";
import { formatDate } from "@/lib/dates";
import { humanize } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";

const TEMPLATE_TYPES = [
  "ACKNOWLEDGEMENT",
  "INTERVIEW_INVITE",
  "REJECTION",
  "OFFER",
  "CUSTOM",
] as const;

export type EmailTemplateRow = {
  id: string;
  name: string;
  type: string;
  subject: string;
  body: string;
  isActive: boolean;
  updatedAt: string;
};

export function EmailTemplatesManager({
  templates,
  companyName,
  senderName,
  timezone,
}: {
  templates: EmailTemplateRow[];
  companyName: string;
  senderName: string;
  timezone: string;
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EmailTemplateRow | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("CUSTOM");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function openCreate() {
    setEditing(null);
    setName("");
    setType("CUSTOM");
    setSubject("");
    setBody("");
    setIsActive(true);
    setError("");
    setDialogOpen(true);
  }

  function openEdit(template: EmailTemplateRow) {
    setEditing(template);
    setName(template.name);
    setType(template.type);
    setSubject(template.subject);
    setBody(template.body);
    setIsActive(template.isActive);
    setError("");
    setDialogOpen(true);
  }

  function insertVariable(token: string) {
    setBody(
      (prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${token}`,
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Enter a template name.");
      return;
    }
    if (!subject.trim()) {
      setError("Enter an email subject.");
      return;
    }
    if (!body.trim()) {
      setError("Enter an email body.");
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        const response = await fetch(`/api/email-templates/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedUpdatedAt: editing.updatedAt,
            name: name.trim(),
            type,
            subject: subject.trim(),
            body: body.trim(),
            isActive,
          }),
        });
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error || "Couldn’t update template.");
        }
        toast.success("Template updated");
      } else {
        await postJson("/api/email-templates", {
          name: name.trim(),
          type,
          subject: subject.trim(),
          body: body.trim(),
          isActive,
        });
        toast.success("Template created");
      }
      setDialogOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t save template.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(template: EmailTemplateRow) {
    try {
      const response = await fetch(`/api/email-templates/${template.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedUpdatedAt: template.updatedAt,
          isActive: !template.isActive,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Couldn’t update template status.");
      }
      toast.success(
        template.isActive ? "Template deactivated" : "Template activated",
      );
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Couldn’t update template.",
      );
    }
  }

  const previewVars = {
    candidate_name: "Priya Sharma",
    candidate_email: "priya@example.com",
    job_title: "Senior Frontend Engineer",
    job_department: "Engineering",
    job_location: "Bengaluru · Hybrid",
    company_name: companyName,
    sender_name: senderName,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {templates.length} {templates.length === 1 ? "template" : "templates"}{" "}
          configured for simulated candidate emails.
        </p>
        <Button onClick={openCreate}>
          <Plus className="size-4" aria-hidden="true" />
          New template
        </Button>
      </div>

      {templates.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {templates.map((t) => (
            <Card key={t.id} className="flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base">
                      {t.name}
                    </CardTitle>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Updated {formatDate(t.updatedAt, timezone)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge variant="outline">{humanize(t.type)}</Badge>
                    <Badge variant={t.isActive ? "success" : "secondary"}>
                      {t.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3">
                <div className="rounded-md border bg-muted/30 p-3 text-xs">
                  <p className="font-medium text-foreground">{t.subject}</p>
                  <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-muted-foreground">
                    {t.body}
                  </p>
                </div>
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEdit(t)}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void toggleActive(t)}
                  >
                    {t.isActive ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            title="No email templates yet"
            description="Create reusable message templates with candidate and job placeholders."
            icon={Mail}
          >
            <Button onClick={openCreate}>Create template</Button>
          </EmptyState>
        </Card>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit email template" : "New email template"}
            </DialogTitle>
            <DialogDescription>
              Use placeholder variables to personalize candidate messages.
              Delivery is simulated locally in AptTraC.
            </DialogDescription>
          </DialogHeader>

          <form noValidate onSubmit={(e) => void save(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="template-name">Template name</Label>
                <Input
                  id="template-name"
                  placeholder="e.g. Interview follow-up"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={120}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="template-type">Type</Label>
                <Select
                  id="template-type"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                >
                  {TEMPLATE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {humanize(t)}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="template-subject">Subject</Label>
              <Input
                id="template-subject"
                placeholder="e.g. Update on your {{job_title}} application at {{company_name}}"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={200}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="template-body">Body</Label>
              <Textarea
                id="template-body"
                rows={6}
                placeholder="Hi {{candidate_name}}, thank you for applying for {{job_title}}…"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={10000}
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {TEMPLATE_VARIABLES.map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => insertVariable(token)}
                    className="rounded border bg-muted/50 px-2 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-accent hover:text-primary"
                  >
                    {token}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="size-4 accent-primary"
              />
              Active (available when composing emails)
            </label>

            {(subject.trim() || body.trim()) && (
              <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Sample preview
                </p>
                <p className="font-semibold">
                  {renderEmailTemplate(subject, previewVars) || "(No subject)"}
                </p>
                <p className="mt-1.5 whitespace-pre-wrap text-muted-foreground">
                  {renderEmailTemplate(body, previewVars) || "(No body)"}
                </p>
              </div>
            )}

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
                disabled={saving}
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving
                  ? "Saving…"
                  : editing
                    ? "Save changes"
                    : "Create template"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
