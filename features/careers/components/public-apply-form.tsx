"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Send,
  X,
} from "lucide-react";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx"];

type FieldErrors = Partial<
  Record<
    "name" | "email" | "phone" | "linkedinUrl" | "resume" | "coverLetter",
    string
  >
>;

type SubmissionReceipt = {
  referenceId: string;
  jobTitle: string;
  companyName: string;
};

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isValidHttpUrl(raw: string) {
  try {
    const url = new URL(raw);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function PublicApplyForm({
  job,
  companyName,
}: {
  job: {
    slug: string;
    title: string;
    department: string;
    location: string;
  };
  companyName: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const errorBannerRef = useRef<HTMLDivElement>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [coverLetter, setCoverLetter] = useState("");
  const [resume, setResume] = useState<File | null>(null);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<SubmissionReceipt | null>(null);

  function validateClient(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const trimmedLinkedin = linkedinUrl.trim();
    const trimmedCoverLetter = coverLetter.trim();

    if (trimmedName.length < 2) {
      errors.name = "Please enter your full name.";
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = "Please enter a valid email address.";
    }
    if (trimmedPhone.length > 40) {
      errors.phone = "Phone number must be 40 characters or fewer.";
    }
    if (trimmedLinkedin && !isValidHttpUrl(trimmedLinkedin)) {
      errors.linkedinUrl =
        "Please enter a full URL starting with https:// or http://.";
    }
    if (trimmedCoverLetter.length > 5000) {
      errors.coverLetter = "Cover letter must be 5,000 characters or fewer.";
    }
    if (resume) {
      const lower = resume.name.toLowerCase();
      if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
        errors.resume = "Please attach a PDF or DOCX file.";
      } else if (resume.size === 0) {
        errors.resume = "The selected file is empty.";
      } else if (resume.size > MAX_RESUME_BYTES) {
        errors.resume = "Resume files must be 5 MB or smaller.";
      }
    }
    return errors;
  }

  function clearResume() {
    setResume(null);
    setFieldErrors((prev) => ({ ...prev, resume: undefined }));
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setSubmitError("");
    if (!file) {
      setResume(null);
      setFieldErrors((prev) => ({ ...prev, resume: undefined }));
      return;
    }

    const lower = file.name.toLowerCase();
    if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      setResume(file);
      setFieldErrors((prev) => ({
        ...prev,
        resume: "Please attach a PDF or DOCX file.",
      }));
      return;
    }
    if (file.size === 0) {
      setResume(file);
      setFieldErrors((prev) => ({
        ...prev,
        resume: "The selected file is empty.",
      }));
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      setResume(file);
      setFieldErrors((prev) => ({
        ...prev,
        resume: "Resume files must be 5 MB or smaller.",
      }));
      return;
    }

    setResume(file);
    setFieldErrors((prev) => ({ ...prev, resume: undefined }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError("");

    const errors = validateClient();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      const firstInvalidId = errors.name
        ? "apply-name"
        : errors.email
          ? "apply-email"
          : errors.phone
            ? "apply-phone"
            : errors.linkedinUrl
              ? "apply-linkedin"
              : errors.resume
                ? "apply-resume"
                : "apply-cover-letter";
      document.getElementById(firstInvalidId)?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("jobSlug", job.slug);
      formData.append("name", name.trim());
      formData.append("email", email.trim());
      formData.append("phone", phone.trim());
      formData.append("linkedinUrl", linkedinUrl.trim());
      formData.append("coverLetter", coverLetter.trim());
      if (resume) {
        formData.append("resume", resume);
      }

      const response = await fetch("/api/public/applications", {
        method: "POST",
        body: formData,
      });

      let payload: Record<string, unknown> = {};
      try {
        payload = (await response.json()) as Record<string, unknown>;
      } catch {
        payload = {};
      }

      if (!response.ok) {
        const serverError =
          typeof payload.error === "string" && payload.error.trim()
            ? payload.error
            : null;
        if (response.status === 409) {
          setSubmitError(
            serverError ??
              "An application for this role has already been submitted with this email address.",
          );
        } else if (response.status === 429) {
          setSubmitError(
            serverError ??
              "Too many submissions right now. Please wait a moment and try again.",
          );
        } else {
          setSubmitError(
            serverError ??
              "We could not submit your application. Please review your details and try again.",
          );
        }
        requestAnimationFrame(() => errorBannerRef.current?.focus());
        return;
      }

      const refId =
        typeof payload.referenceId === "string" && payload.referenceId.trim()
          ? payload.referenceId
          : "Pending";
      const confirmedJobTitle =
        typeof payload.jobTitle === "string" && payload.jobTitle.trim()
          ? payload.jobTitle
          : job.title;
      const confirmedCompany =
        typeof payload.companyName === "string" && payload.companyName.trim()
          ? payload.companyName
          : companyName;

      setReceipt({
        referenceId: refId,
        jobTitle: confirmedJobTitle,
        companyName: confirmedCompany,
      });
    } catch {
      setSubmitError(
        "We could not reach the server. Please check your connection and try again.",
      );
      requestAnimationFrame(() => errorBannerRef.current?.focus());
    } finally {
      setSubmitting(false);
    }
  }

  if (receipt) {
    return (
      <Card role="status" aria-live="polite" className="mx-auto max-w-2xl">
        <CardContent className="px-6 py-12 text-center sm:px-10">
          <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="size-7" aria-hidden="true" />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">
            Application received
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            Thank you for applying for{" "}
            <span className="font-medium text-foreground">
              {receipt.jobTitle}
            </span>{" "}
            at{" "}
            <span className="font-medium text-foreground">
              {receipt.companyName}
            </span>
            . Our team will review your application and be in touch with next
            steps.
          </p>

          <div className="mx-auto mt-7 max-w-sm rounded-xl border bg-muted/40 px-5 py-4">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Reference ID
            </p>
            <p
              data-testid="application-reference-id"
              className="mt-1.5 break-all font-mono text-sm font-semibold text-foreground tabular-nums"
            >
              {receipt.referenceId}
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button asChild>
              <Link href="/careers">
                <ArrowLeft aria-hidden="true" />
                Back to open roles
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/careers/${job.slug}`}>View role</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <CardTitle>Your application</CardTitle>
        <CardDescription>
          Fields marked with an asterisk (*) are required.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
          className="space-y-6"
        >
          {submitError && (
            <div
              ref={errorBannerRef}
              role="alert"
              tabIndex={-1}
              className="flex items-start gap-3 rounded-lg border border-destructive/25 bg-destructive/10 p-4 text-sm text-destructive outline-none"
            >
              <AlertCircle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <p className="min-w-0 break-words leading-relaxed">
                {submitError}
              </p>
            </div>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              id="apply-name"
              label="Full name *"
              error={fieldErrors.name}
            >
              <Input
                id="apply-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                aria-required="true"
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={
                  fieldErrors.name ? "apply-name-error" : undefined
                }
                placeholder="Jordan Taylor"
                value={name}
                disabled={submitting}
                onChange={(event) => {
                  setName(event.target.value);
                  if (fieldErrors.name) {
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
              />
            </FormField>

            <FormField
              id="apply-email"
              label="Email *"
              error={fieldErrors.email}
            >
              <Input
                id="apply-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                aria-required="true"
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={
                  fieldErrors.email ? "apply-email-error" : undefined
                }
                placeholder="jordan@example.com"
                value={email}
                disabled={submitting}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: undefined }));
                  }
                }}
              />
            </FormField>

            <FormField id="apply-phone" label="Phone" error={fieldErrors.phone}>
              <Input
                id="apply-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="Optional"
                maxLength={40}
                aria-invalid={Boolean(fieldErrors.phone)}
                aria-describedby={
                  fieldErrors.phone ? "apply-phone-error" : undefined
                }
                value={phone}
                disabled={submitting}
                onChange={(event) => {
                  setPhone(event.target.value);
                  if (fieldErrors.phone) {
                    setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                  }
                }}
              />
            </FormField>

            <FormField
              id="apply-linkedin"
              label="LinkedIn URL"
              error={fieldErrors.linkedinUrl}
            >
              <Input
                id="apply-linkedin"
                name="linkedinUrl"
                type="url"
                placeholder="https://linkedin.com/in/…"
                aria-invalid={Boolean(fieldErrors.linkedinUrl)}
                aria-describedby={
                  fieldErrors.linkedinUrl ? "apply-linkedin-error" : undefined
                }
                value={linkedinUrl}
                disabled={submitting}
                onChange={(event) => {
                  setLinkedinUrl(event.target.value);
                  if (fieldErrors.linkedinUrl) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      linkedinUrl: undefined,
                    }));
                  }
                }}
              />
            </FormField>
          </div>

          <FormField
            id="apply-resume"
            label="Resume"
            hint="PDF or DOCX up to 5 MB"
            error={fieldErrors.resume}
          >
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                id="apply-resume"
                name="resume"
                type="file"
                accept=".pdf,.docx"
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.resume)}
                aria-describedby={
                  fieldErrors.resume
                    ? "apply-resume-hint apply-resume-error"
                    : "apply-resume-hint"
                }
                onChange={handleFileChange}
                className="flex h-11 w-full cursor-pointer rounded-md border border-input bg-background px-2.5 py-2 text-sm text-muted-foreground shadow-sm transition-colors file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-1 file:text-xs file:font-medium file:text-primary hover:file:bg-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              />
              {resume && (
                <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <span className="truncate text-sm font-medium">
                      {resume.name}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {formatFileSize(resume.size)}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearResume}
                    disabled={submitting}
                    aria-label="Remove selected resume"
                    className="h-8 px-2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
            <span id="apply-resume-hint" className="sr-only">
              Accepted file types: PDF or DOCX up to 5 megabytes.
            </span>
          </FormField>

          <FormField
            id="apply-cover-letter"
            label="Cover letter"
            hint="Optional. Share what excites you about this role."
            error={fieldErrors.coverLetter}
          >
            <Textarea
              id="apply-cover-letter"
              name="coverLetter"
              rows={5}
              maxLength={5000}
              aria-invalid={Boolean(fieldErrors.coverLetter)}
              aria-describedby={
                fieldErrors.coverLetter ? "apply-cover-letter-error" : undefined
              }
              placeholder="Tell us a bit about your background and why you’re interested…"
              value={coverLetter}
              disabled={submitting}
              onChange={(event) => {
                setCoverLetter(event.target.value);
                if (fieldErrors.coverLetter) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    coverLetter: undefined,
                  }));
                }
              }}
            />
          </FormField>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button type="submit" size="lg" disabled={submitting}>
              <Send aria-hidden="true" />
              {submitting ? "Submitting…" : "Submit application"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              asChild
              disabled={submitting}
            >
              <Link href={`/careers/${job.slug}`}>Cancel</Link>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
