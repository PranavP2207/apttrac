"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Building2, Globe2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/form-field";
import { initials } from "@/lib/utils";

const BASE_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Asia/Singapore",
] as const;

const COMMON_CURRENCIES = [
  "USD",
  "INR",
  "EUR",
  "GBP",
  "SGD",
  "CAD",
  "AUD",
  "JPY",
] as const;

export type CompanySettingsView = {
  id: string;
  name: string;
  website: string | null;
  logoUrl: string | null;
  contactEmail: string | null;
  careersHeadline: string | null;
  careersDescription: string | null;
  timezone: string;
  currency: string;
  updatedAt: string;
};

function safeLogoPreviewUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function extractApiError(payload: unknown): string {
  if (payload && typeof payload === "object" && "error" in payload) {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === "string" && error.trim()) return error;
  }
  return "Couldn’t save company settings. Please try again.";
}

export function CompanySettingsForm({
  initialCompany,
}: {
  initialCompany: CompanySettingsView;
}) {
  const router = useRouter();
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState(
    initialCompany.updatedAt,
  );
  const [name, setName] = useState(initialCompany.name);
  const [website, setWebsite] = useState(initialCompany.website ?? "");
  const [logoUrl, setLogoUrl] = useState(initialCompany.logoUrl ?? "");
  const [contactEmail, setContactEmail] = useState(
    initialCompany.contactEmail ?? "",
  );
  const [careersHeadline, setCareersHeadline] = useState(
    initialCompany.careersHeadline ?? "",
  );
  const [careersDescription, setCareersDescription] = useState(
    initialCompany.careersDescription ?? "",
  );
  const [timezone, setTimezone] = useState(initialCompany.timezone);
  const [currency, setCurrency] = useState(initialCompany.currency);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [logoBroken, setLogoBroken] = useState(false);

  const timezoneOptions = useMemo(() => {
    const list: string[] = [...BASE_TIMEZONES];
    if (initialCompany.timezone && !list.includes(initialCompany.timezone)) {
      list.unshift(initialCompany.timezone);
    }
    if (timezone && !list.includes(timezone)) {
      list.unshift(timezone);
    }
    return list;
  }, [initialCompany.timezone, timezone]);

  const previewLogo = useMemo(() => safeLogoPreviewUrl(logoUrl), [logoUrl]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError("Company name must be at least 2 characters.");
      return;
    }

    const normalizedCurrency = currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
      setError("Currency must be a 3-letter uppercase ISO code (e.g., USD).");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/settings/company", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedUpdatedAt,
          name: trimmedName,
          website: website.trim(),
          logoUrl: logoUrl.trim(),
          contactEmail: contactEmail.trim(),
          careersHeadline: careersHeadline.trim(),
          careersDescription: careersDescription.trim(),
          timezone,
          currency: normalizedCurrency,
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
        "company" in payload &&
        payload.company &&
        typeof payload.company === "object"
      ) {
        const updated = payload.company as Partial<CompanySettingsView>;
        if (typeof updated.updatedAt === "string") {
          setExpectedUpdatedAt(updated.updatedAt);
        }
        if (typeof updated.name === "string") setName(updated.name);
        if (updated.website !== undefined) setWebsite(updated.website ?? "");
        if (updated.logoUrl !== undefined) {
          setLogoUrl(updated.logoUrl ?? "");
          setLogoBroken(false);
        }
        if (updated.contactEmail !== undefined) {
          setContactEmail(updated.contactEmail ?? "");
        }
        if (updated.careersHeadline !== undefined) {
          setCareersHeadline(updated.careersHeadline ?? "");
        }
        if (updated.careersDescription !== undefined) {
          setCareersDescription(updated.careersDescription ?? "");
        }
        if (typeof updated.timezone === "string") setTimezone(updated.timezone);
        if (typeof updated.currency === "string") setCurrency(updated.currency);
      }

      toast.success("Company settings saved.");
      router.refresh();
    } catch {
      setError("Network error while saving company settings. Please retry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="size-4 text-primary" aria-hidden="true" />
            Company profile
          </CardTitle>
          <CardDescription>
            Displayed across your workspace, emails, and public careers portal.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
              >
                {error}
              </div>
            )}

            <FormField id="company-name" label="Company name">
              <Input
                id="company-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={120}
                autoComplete="organization"
              />
            </FormField>

            <div className="grid gap-5 sm:grid-cols-2">
              <FormField
                id="company-website"
                label="Website"
                hint="Include https:// or leave blank."
              >
                <Input
                  id="company-website"
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://example.com"
                />
              </FormField>

              <FormField
                id="company-contact-email"
                label="Contact email"
                hint="Shown to applicants on the careers page."
              >
                <Input
                  id="company-contact-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="careers@example.com"
                />
              </FormField>
            </div>

            <FormField
              id="company-logo-url"
              label="Logo URL"
              hint="Use an https:// URL or a relative path starting with /."
            >
              <Input
                id="company-logo-url"
                value={logoUrl}
                onChange={(e) => {
                  setLogoUrl(e.target.value);
                  setLogoBroken(false);
                }}
                placeholder="https://example.com/logo.png"
              />
            </FormField>

            <div className="grid gap-5 sm:grid-cols-2">
              <FormField id="company-timezone" label="Timezone">
                <Select
                  id="company-timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {timezoneOptions.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField
                id="company-currency"
                label="Default currency"
                hint="3-letter ISO 4217 code (e.g., USD, INR, EUR)."
              >
                <Input
                  id="company-currency"
                  list="company-currency-options"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  maxLength={3}
                  autoCapitalize="characters"
                  placeholder="USD"
                />
                <datalist id="company-currency-options">
                  {COMMON_CURRENCIES.map((code) => (
                    <option key={code} value={code} />
                  ))}
                </datalist>
              </FormField>
            </div>

            <div className="border-t pt-5">
              <h3 className="mb-4 text-sm font-semibold">
                Public careers page
              </h3>
              <div className="space-y-5">
                <FormField
                  id="company-careers-headline"
                  label="Careers headline"
                  hint="Short intro shown at the top of /careers."
                >
                  <Input
                    id="company-careers-headline"
                    value={careersHeadline}
                    onChange={(e) => setCareersHeadline(e.target.value)}
                    maxLength={160}
                    placeholder="Join us in building thoughtful software"
                  />
                </FormField>

                <FormField
                  id="company-careers-description"
                  label="Careers description"
                  hint="Up to 2,000 characters."
                >
                  <Textarea
                    id="company-careers-description"
                    value={careersDescription}
                    onChange={(e) => setCareersDescription(e.target.value)}
                    maxLength={2000}
                    rows={4}
                    placeholder="Tell prospective candidates what makes your team special."
                  />
                </FormField>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-5">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="xl:sticky xl:top-24">
        <CardHeader>
          <CardTitle className="text-base">Careers preview</CardTitle>
          <CardDescription>
            Live snapshot of how your brand appears to applicants.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center gap-3">
            {previewLogo && !logoBroken ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewLogo}
                alt={`${name.trim() || "Company"} logo preview`}
                className="size-12 rounded-xl border bg-background object-contain p-1"
                onError={() => setLogoBroken(true)}
              />
            ) : (
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent text-base font-bold text-primary">
                {initials(name.trim() || "Company")}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate font-semibold">
                {name.trim() || "Company name"}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {website.trim() || "No website configured"}
              </p>
            </div>
          </div>

          <div className="rounded-lg border bg-muted/40 p-4">
            <p className="text-sm font-semibold">
              {careersHeadline.trim() || "Open roles"}
            </p>
            <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
              {careersDescription.trim() ||
                "Add a short careers description to welcome candidates."}
            </p>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <Mail className="size-3.5" aria-hidden="true" />
                Contact
              </dt>
              <dd className="min-w-0 truncate text-right font-medium">
                {contactEmail.trim() || "Not set"}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-muted-foreground">
                <Globe2 className="size-3.5" aria-hidden="true" />
                Timezone
              </dt>
              <dd className="font-medium">{timezone}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Currency</dt>
              <dd className="font-medium">{currency || "—"}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
