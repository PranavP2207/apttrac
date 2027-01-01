import Link from "next/link";
import { ExternalLink, Mail } from "lucide-react";
import { getPublicCompany } from "@/features/careers/queries";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { initials } from "@/lib/utils";

function safeWebsiteUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function safeLogoUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return safeWebsiteUrl(raw);
}

export default async function CareersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const company = await getPublicCompany();
  const websiteUrl = safeWebsiteUrl(company.website);
  const logoUrl = safeLogoUrl(company.logoUrl);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#careers-main"
        className="sr-only fixed left-4 top-4 z-[100] rounded-md bg-primary px-4 py-3 text-sm font-medium text-primary-foreground focus:not-sr-only"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:h-20 sm:px-6 lg:px-8">
          <Link
            href="/careers"
            className="flex min-w-0 items-center gap-3 rounded-lg outline-none"
          >
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoUrl}
                alt={`${company.name} logo`}
                className="size-9 shrink-0 rounded-lg border bg-background object-contain p-1 sm:size-10"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-sm font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200 sm:size-10"
              >
                {initials(company.name)}
              </div>
            )}
            <div className="min-w-0">
              <span className="block truncate text-base font-semibold tracking-tight sm:text-lg">
                {company.name}
              </span>
              <span className="hidden text-xs text-muted-foreground sm:block">
                Careers
              </span>
            </div>
          </Link>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {websiteUrl && (
              <Button variant="ghost" size="sm" asChild>
                <a
                  href={websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Visit ${company.name} website`}
                >
                  <span className="hidden sm:inline">Website</span>
                  <ExternalLink aria-hidden="true" />
                </a>
              </Button>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main
        id="careers-main"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 outline-none sm:px-6 sm:py-12 lg:px-8"
      >
        {children}
      </main>

      <footer className="border-t bg-card/60">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-muted-foreground sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-foreground">{company.name}</span>
            <span aria-hidden="true">·</span>
            <Link
              href="/careers"
              className="hover:text-primary hover:underline"
            >
              Open roles
            </Link>
          </div>

          {company.contactEmail && (
            <a
              href={`mailto:${company.contactEmail}`}
              className="inline-flex min-w-0 items-center gap-1.5 break-all hover:text-primary hover:underline"
            >
              <Mail className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{company.contactEmail}</span>
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}
