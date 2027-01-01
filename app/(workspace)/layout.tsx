import { requirePageUser } from "@/lib/auth/session";
import { getWorkspaceSnapshot } from "@/features/dashboard/queries";
import { getUserNotifications } from "@/features/notifications/queries";
import { AppShell } from "@/components/layout/app-shell";
export const dynamic = "force-dynamic";
export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requirePageUser();
  const [snapshot, notificationData] = await Promise.all([
    getWorkspaceSnapshot(),
    getUserNotifications(user.id),
  ]);
  return (
    <AppShell
      user={user}
      company={snapshot.company}
      counts={snapshot.counts}
      notifications={notificationData.notifications}
      unreadCount={notificationData.unreadCount}
    >
      {children}
    </AppShell>
  );
}
