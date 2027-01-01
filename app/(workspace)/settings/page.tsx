import Link from "next/link";
import {
  ArrowRight,
  Building2,
  GitBranch,
  Mail,
  Tag,
  Users,
} from "lucide-react";
import { requirePageUser } from "@/lib/auth/session";
import { getSettingsOverviewCounts } from "@/features/settings/queries";
import { SettingsNav } from "@/features/settings/components/settings-nav";
import { AccessRestricted } from "@/components/shared/access-restricted";
import { PageHeader } from "@/components/shared/page-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function SettingsPage() {
  const user = await requirePageUser();
  if (user.role !== "ADMIN") return <AccessRestricted />;

  const counts = await getSettingsOverviewCounts();

  const sections = [
    {
      title: "Company profile",
      description:
        "Manage your name, website, contact email, timezone, currency, and careers page intro.",
      href: "/settings/company",
      icon: Building2,
      metric: counts.companyName,
      cta: "Edit company",
    },
    {
      title: "Default pipeline",
      description:
        "Configure the default stages copied into every newly created job.",
      href: "/settings/pipeline",
      icon: GitBranch,
      metric: `${counts.stageCount} stage${counts.stageCount === 1 ? "" : "s"}`,
      cta: "Edit pipeline",
    },
    {
      title: "Tags",
      description:
        "Organize candidates with shared color-coded labels across search and filters.",
      href: "/settings/tags",
      icon: Tag,
      metric: `${counts.tagCount} tag${counts.tagCount === 1 ? "" : "s"}`,
      cta: "Manage tags",
    },
    {
      title: "Team users",
      description:
        "Add workspace accounts, adjust roles, reset passwords, and manage access.",
      href: "/settings/users",
      icon: Users,
      metric: `${counts.activeUserCount} active · ${counts.totalUserCount} total`,
      cta: "Manage users",
    },
    {
      title: "Email templates",
      description:
        "Standardize candidate outreach with reusable dynamic placeholders.",
      href: "/settings/email-templates",
      icon: Mail,
      metric: `${counts.templateCount} template${counts.templateCount === 1 ? "" : "s"}`,
      cta: "Manage templates",
    },
  ];

  return (
    <>
      <PageHeader
        title="Settings"
        description="Manage your company profile, hiring defaults, tags, team access, and templates."
      />
      <SettingsNav role={user.role} />

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {sections.map((section) => {
          const Icon = section.icon;
          return (
            <Link
              key={section.href}
              href={section.href}
              className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Card className="flex h-full flex-col transition-colors group-hover:border-primary/40 group-hover:bg-accent/20">
                <CardHeader>
                  <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-accent text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base">{section.title}</CardTitle>
                  <CardDescription className="leading-relaxed">
                    {section.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="mt-auto flex items-center justify-between gap-2 border-t pt-4 text-sm">
                  <span className="truncate font-medium text-foreground">
                    {section.metric}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-primary">
                    {section.cta}
                    <ArrowRight
                      className="size-3.5 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </>
  );
}
