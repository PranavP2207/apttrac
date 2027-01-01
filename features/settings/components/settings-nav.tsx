"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type NavRole = "ADMIN" | "RECRUITER" | "HIRING_MANAGER";

type NavItem = {
  href: string;
  label: string;
  match: (pathname: string) => boolean;
};

const ADMIN_ITEMS: NavItem[] = [
  {
    href: "/settings",
    label: "Overview",
    match: (pathname) => pathname === "/settings",
  },
  {
    href: "/settings/company",
    label: "Company",
    match: (pathname) => pathname.startsWith("/settings/company"),
  },
  {
    href: "/settings/pipeline",
    label: "Default pipeline",
    match: (pathname) => pathname.startsWith("/settings/pipeline"),
  },
  {
    href: "/settings/tags",
    label: "Tags",
    match: (pathname) => pathname.startsWith("/settings/tags"),
  },
  {
    href: "/settings/users",
    label: "Users",
    match: (pathname) => pathname.startsWith("/settings/users"),
  },
  {
    href: "/settings/email-templates",
    label: "Email templates",
    match: (pathname) => pathname.startsWith("/settings/email-templates"),
  },
];

const RECRUITER_ITEMS: NavItem[] = [
  {
    href: "/settings/tags",
    label: "Tags",
    match: (pathname) => pathname.startsWith("/settings/tags"),
  },
  {
    href: "/settings/email-templates",
    label: "Email templates",
    match: (pathname) => pathname.startsWith("/settings/email-templates"),
  },
];

export function SettingsNav({ role }: { role: NavRole }) {
  const pathname = usePathname();
  const items =
    role === "ADMIN"
      ? ADMIN_ITEMS
      : role === "RECRUITER"
        ? RECRUITER_ITEMS
        : [];

  if (items.length === 0) return null;

  return (
    <nav
      aria-label="Settings navigation"
      className="mb-6 -mx-1 overflow-x-auto px-1 pb-1"
    >
      <ul className="flex min-w-max items-center gap-1 border-b border-border pb-2">
        {items.map((item) => {
          const active = item.match(pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                  active
                    ? "bg-accent text-primary"
                    : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
