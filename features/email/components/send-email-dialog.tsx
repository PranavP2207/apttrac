"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Info, Mail, Send } from "lucide-react";
import { renderEmailTemplate } from "@/features/email/templates";
import { postJson } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export type SendEmailApplicationOption = {
  id: string;
  jobId: string;
  jobTitle: string;
  jobDepartment: string;
  jobLocation: string;
};

export type SendEmailTemplateOption = {
  id: string;
  name: string;
  type: string;
  subject: string;
  body: string;
  isActive: boolean;
};

export function SendEmailDialog({
  candidate,
  applications,
  templates,
  companyName,
  senderName,
  disabled = false,
}: {
  candidate: { id: string; name: string; email: string };
  applications: SendEmailApplicationOption[];
  templates: SendEmailTemplateOption[];
  companyName: string;
  senderName: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [applicationId, setApplicationId] = useState(applications[0]?.id ?? "");
  const [templateId, setTemplateId] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const activeTemplates = useMemo(
    () => templates.filter((t) => t.isActive),
    [templates],
  );

  function buildVars(appId: string) {
    const app = applications.find((a) => a.id === appId) ?? null;
    return {
      candidate_name: candidate.name,
      candidate_email: candidate.email,
      job_title: app?.jobTitle ?? "",
      job_department: app?.jobDepartment ?? "",
      job_location: app?.jobLocation ?? "",
      company_name: companyName,
      sender_name: senderName,
    };
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      setError("");
      setIdempotencyKey(
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `email-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      );
      if (!applicationId && applications[0]) {
        setApplicationId(applications[0].id);
      }
    }
  }

  function applyTemplate(nextTemplateId: string, appId = applicationId) {
    setTemplateId(nextTemplateId);
    const tpl = activeTemplates.find((t) => t.id === nextTemplateId);
    if (!tpl) return;
    const vars = buildVars(appId);
    setSubject(renderEmailTemplate(tpl.subject, vars));
    setBody(renderEmailTemplate(tpl.body, vars));
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!subject.trim()) {
      setError("Enter a subject line.");
      return;
    }
    if (!body.trim()) {
      setError("Enter an email message.");
      return;
    }

    setSending(true);
    try {
      await postJson("/api/emails/send", {
        candidateId: candidate.id,
        ...(applicationId ? { applicationId } : {}),
        ...(templateId ? { templateId } : {}),
        subject: subject.trim(),
        body: body.trim(),
        ...(idempotencyKey ? { idempotencyKey } : {}),
      });
      toast.success("Email logged (simulated delivery)");
      setOpen(false);
      setTemplateId("");
      setSubject("");
      setBody("");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn’t send email. Please try again.",
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={disabled}>
          <Mail className="size-4" aria-hidden="true" />
          Send email
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Email {candidate.name}</DialogTitle>
          <DialogDescription>To: {candidate.email}</DialogDescription>
        </DialogHeader>

        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-indigo-500/25 bg-accent/60 p-3 text-xs text-accent-foreground"
        >
          <Info
            className="mt-0.5 size-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            Simulated delivery — logged locally, no external email sent.
          </p>
        </div>

        <form noValidate onSubmit={(e) => void send(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="send-email-application">Application</Label>
              <Select
                id="send-email-application"
                value={applicationId}
                onChange={(e) => {
                  const nextAppId = e.target.value;
                  setApplicationId(nextAppId);
                  if (templateId) {
                    applyTemplate(templateId, nextAppId);
                  }
                }}
              >
                <option value="">General (no specific job)</option>
                {applications.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.jobTitle}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="send-email-template">Template</Label>
              <Select
                id="send-email-template"
                value={templateId}
                onChange={(e) => applyTemplate(e.target.value)}
              >
                <option value="">Blank message…</option>
                {activeTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="send-email-subject">Subject</Label>
            <Input
              id="send-email-subject"
              placeholder="Write a clear subject line"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              maxLength={200}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="send-email-body">Message</Label>
            <Textarea
              id="send-email-body"
              rows={7}
              placeholder="Write your message to the candidate…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={10000}
            />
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
              disabled={sending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={sending}>
              <Send className="size-4" aria-hidden="true" />
              {sending ? "Logging…" : "Send simulated email"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
