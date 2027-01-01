import { db } from "@/lib/db";
import { requirePageUser } from "@/lib/auth/session";
import { getWorkspaceSnapshot } from "@/features/dashboard/queries";
import { AppShell } from "@/components/layout/app-shell";
export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requirePageUser();
  const now = new Date();
  const [snapshot, notifications] = await Promise.all([
    getWorkspaceSnapshot(),
    // Show only due notifications and hide interview reminders for cancelled/completed interviews.
    db.notification.findMany({
      where: {
        userId: user.id,
        deliverAt: { lte: now },
        OR: [
          {
            type: { not: "INTERVIEW_REMINDER" },
            OR: [{ interviewId: null }, { interview: { status: "SCHEDULED" } }],
          },
          {
            type: "INTERVIEW_REMINDER",
            interview: { status: "SCHEDULED" },
          },
        ],
      },
      select: {
        id: true,
        title: true,
        message: true,
        href: true,
        readAt: true,
      },
      orderBy: [{ deliverAt: "desc" }, { createdAt: "desc" }],
      take: 8,
    }),
  ]);
  return (
    <AppShell
      user={user}
      company={snapshot.company}
      counts={snapshot.counts}
      notifications={notifications}
    >
      {children}
    </AppShell>
  );
}
